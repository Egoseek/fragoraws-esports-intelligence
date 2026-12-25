"""The fictional sample: its matches follow the rules of the game, and it never mixes with real data.

Most tests play a few series and need no database. The last ones ask the app about a stored sample;
they are skipped on real data, because only the sample's true strengths are known.
"""
import math
from collections import Counter, defaultdict
from contextlib import nullcontext
from itertools import islice
from types import SimpleNamespace

import psycopg
import pytest

from app.config import get_settings
from app.services.meta import SAMPLE_PREFIX
from pipeline import callouts, cli, sample
from pipeline.load import FACT_COLUMNS
from pipeline.sample import (
    CELL,
    HALF,
    MAX_MONEY,
    PLANS,
    ROOMS,
    ROUND_SECONDS,
    SPIKE_SECONDS,
    TEAM_IDS,
    TEAMS,
    floor_plan,
    season,
)


@pytest.fixture(scope="module")
def played():
    """Enough series for maps with overtime and for one map that was broken off."""
    return list(islice(season(7), sample.BROKEN_OFF_EVERY))


@pytest.fixture(scope="module")
def games(played):
    """The rows of those series: game id -> table -> rows."""
    out = defaultdict(lambda: defaultdict(list))
    for series in played:
        rows = series.rows()
        for table in FACT_COLUMNS:
            for row in rows[table]:
                out[row["game_id"]][table].append(row)
        for match in series.matches:
            out[match.game.id]["map"] = match.map_name
    return out


def rounds_of(game):
    """(round, kills, ability uses, players) for every round of a game."""
    by_round = {table: defaultdict(list) for table in ("kill", "ability_cast", "round_player")}
    for table, found in by_round.items():
        for row in game[table]:
            found[row["round_number"]].append(row)
    for r in game["round"]:
        yield r, *(found[r["round_number"]] for found in by_round.values())


# ───────────────────────── the matches ─────────────────────────
def test_the_same_seed_gives_the_same_rows():
    first, again, other = (next(season(seed)).rows() for seed in (7, 7, 8))
    assert first == again
    assert first["kill"] != other["kill"]


def test_rows_have_every_column_and_marked_ids(games):
    for game in games.values():
        for table, columns in FACT_COLUMNS.items():
            assert game[table], table
            for row in game[table]:
                assert set(columns) <= set(row), table
                ids = [v for k, v in row.items() if (k == "id" or k.endswith("_id")) and k != "agent_id" and v is not None]
                assert all(v.startswith(SAMPLE_PREFIX) for v in ids), table


def test_scores_and_side_changes_follow_the_rules(games):
    overtimes = broken_off = 0
    for game in games.values():
        low, high = sorted(t["score"] for t in game["game_team"])
        overtimes += high > HALF + 1
        broken_off += high <= HALF
        assert high <= HALF or (high == HALF + 1 and low < HALF) or high - low == 2
        assert low + high == len(game["round"])
        first = game["round"][0]["attacker_team_id"]
        for r in game["round"]:
            n = r["round_number"]
            first_side = n <= HALF if n <= 2 * HALF else n % 2 == 1  # in overtime the sides change every round
            assert (r["attacker_team_id"] == first) == first_side, n
    assert overtimes and broken_off == 1


def test_a_broken_off_map_is_replayed_in_a_new_session(played):
    first, replay = sample._game_rows(played[-1])[:2]
    assert (first["session"], first["game_number"], first["session_valid"], first["winner_team_id"]) == (1, 1, False, "")
    assert (replay["session"], replay["game_number"], replay["session_valid"], replay["map"]) == (2, 1, True, first["map"])


def test_every_round_ends_the_way_the_spike_allows(games):
    endings = Counter()
    for game in games.values():
        for r, kills, _, players in rounds_of(game):
            attackers_won = r["winner_team_id"] == r["attacker_team_id"]
            deaths = Counter(k["victim_team_id"] for k in kills)
            endings[r["win_type"]] += 1
            if r["planted"]:
                assert 0 < r["plant_ms"] < r["decided_ms"] <= r["plant_ms"] + SPIKE_SECONDS * 1000
            assert r["decided_ms"] < r["duration_ms"] and all(k["t_ms"] <= r["decided_ms"] for k in kills)
            if r["win_type"] == "bombExploded":
                assert attackers_won and r["decided_ms"] == r["plant_ms"] + SPIKE_SECONDS * 1000
            elif r["win_type"] == "bombDefused":
                assert not attackers_won and r["planted"]
            elif r["win_type"] == "timeExpired":
                assert not attackers_won and not r["planted"] and r["decided_ms"] == ROUND_SECONDS * 1000
            else:
                loser = r["defender_team_id"] if attackers_won else r["attacker_team_id"]
                assert deaths[loser] == 5 and (attackers_won or not r["planted"])
            assert len(players) == 10
    assert set(endings) == {"opponentEliminated", "bombExploded", "bombDefused", "timeExpired"}


def test_the_dead_do_nothing_and_only_attackers_plant(games):
    for game in games.values():
        for r, kills, casts, players in rounds_of(game):
            died = {k["victim_id"]: k["t_ms"] for k in kills}
            side = {p["player_id"]: p["side"] for p in players}
            assert len(died) == len(kills), "nobody dies twice"
            assert all(k["t_ms"] < died.get(k["killer_id"], math.inf) for k in kills)
            assert all(side[k["killer_id"]] != side[k["victim_id"]] for k in kills)
            assert all(c["t_ms"] < died.get(c["player_id"], math.inf) for c in casts)
            if r["planted"]:
                assert side[r["planter_id"]] == "attacker" and r["plant_ms"] < died.get(r["planter_id"], math.inf)


def test_box_scores_add_up(games):
    for game in games.values():
        for _, kills, _, players in rounds_of(game):
            assert Counter(k["killer_id"] for k in kills) == +Counter({p["player_id"]: p["kills"] for p in players})
            assert {k["victim_id"] for k in kills} == {p["player_id"] for p in players if p["deaths"]}
            assert max(p["kills"] for p in players) <= 5 and all(p["damage"] < 900 for p in players)
        totals = Counter()
        for p in game["game_player"]:
            totals.update(kills=p["kills"], deaths=p["deaths"], dealt=p["damage"], taken=p["damage_taken"])
        assert totals["kills"] == totals["deaths"] == len(game["kill"])
        assert totals["dealt"] == totals["taken"]


def test_money_and_agents_are_possible(games):
    for game in games.values():
        for p in game["round_player"]:
            assert 0 <= p["money"] <= MAX_MONEY and 0 <= p["loadout"] <= 6_600  # an Operator, heavy shields, abilities
            if p["round_number"] in sample.PISTOL_ROUNDS:
                assert p["loadout"] <= 800 and not p["has_operator"]
        for team in game["game_team"]:
            agents = {p["agent_id"] for p in game["game_player"] if p["team_id"] == team["team_id"]}
            assert len(agents) == 5


# ───────────────────────── the maps ─────────────────────────
@pytest.mark.parametrize("name", PLANS)
def test_every_room_can_be_reached(name):
    plan = floor_plan(name)
    assert set(plan.room) == set(ROOMS)
    assert min(min(steps) for steps in plan.steps) == 0, "a part of the map has no way in"


def test_everything_happens_on_the_floor(games):
    for game in games.values():
        floor = floor_plan(game["map"]).center
        points = [(k[f"{who}_x"], k[f"{who}_y"]) for k in game["kill"] for who in ("killer", "victim")]
        points += [(c["x"], c["y"]) for c in game["ability_cast"]]
        points += [(r["plant_x"], r["plant_y"]) for r in game["round"] if r["planted"]]
        # Rounded to its cell, every point is the center of a floor cell.
        cells = {(round((x - floor[0][0]) / CELL), round((y - floor[0][1]) / CELL)) for x, y in points}
        assert cells <= {(round((x - floor[0][0]) / CELL), round((y - floor[0][1]) / CELL)) for x, y in floor}


# ───────────────────────── never mixed with real data ─────────────────────────
def _never(*_args, **_kwargs):
    raise AssertionError("the command must stop before this")


@pytest.fixture
def database_with(monkeypatch, tmp_path):
    """Lets the commands believe that the database holds this kind of data. No database is opened."""
    def pretend(kind):
        settings = SimpleNamespace(psycopg_dsn="", database_url="", stl_data_dir=tmp_path, trade_window_ms=5_000)
        monkeypatch.setattr(cli, "get_settings", lambda: settings)
        monkeypatch.setattr(psycopg, "connect", lambda *_args, **_kwargs: nullcontext())
        monkeypatch.setattr(sample, "stored_kinds", lambda _conn: {kind})
        monkeypatch.setattr(sample, "write_sample", _never)
        monkeypatch.setattr(callouts, "fetch", _never)
        monkeypatch.setattr(callouts, "load", _never)
        monkeypatch.setattr("pipeline.meta.load_meta", _never)
        monkeypatch.setattr("sqlalchemy.create_engine", _never)
    return pretend


def test_sample_refuses_real_matches(database_with, capsys):
    database_with("real")
    assert cli.main(["sample"]) == 2
    assert "holds real matches" in capsys.readouterr().err


@pytest.mark.parametrize("command", ["ingest", "callouts"])
def test_real_data_is_not_added_to_the_sample(command, database_with, tmp_path, capsys):
    (tmp_path / "val").mkdir()
    (tmp_path / "val" / "series.csv").write_text("series_id\n", encoding="utf-8")
    database_with("sample")
    assert cli.main([command]) == 2
    assert "holds the fictional sample" in capsys.readouterr().err


def test_a_database_without_tables_gets_a_clear_message(database_with, monkeypatch, capsys):
    def no_tables(_conn):
        raise psycopg.errors.UndefinedTable("relation does not exist")

    database_with("nothing")
    monkeypatch.setattr(sample, "stored_kinds", no_tables)
    assert cli.main(["sample"]) == 2
    assert "alembic upgrade head" in capsys.readouterr().err


# ───────────────────────── with a database ─────────────────────────
@pytest.fixture
def connection():
    try:
        conn = psycopg.connect(get_settings().psycopg_dsn, connect_timeout=5)
    except psycopg.OperationalError:
        pytest.skip("local database not reachable")
    yield conn
    conn.rollback()
    conn.close()


def test_stored_kinds_tell_real_from_sample(connection):
    """Temporary tables hide the real ones, and the transaction is rolled back: stored rows are not touched."""
    for table in ("series", "game", "team", "player"):
        connection.execute(f"CREATE TEMP TABLE {table} (id text)")
    assert sample.stored_kinds(connection) == set()
    connection.execute("INSERT INTO pg_temp.team VALUES ('sample-t01')")
    assert sample.stored_kinds(connection) == {"sample"}
    connection.execute("INSERT INTO pg_temp.player VALUES ('12345')")
    assert sample.stored_kinds(connection) == {"real", "sample"}


@pytest.fixture
def client(connection):
    try:
        kinds = sample.stored_kinds(connection)
    except psycopg.errors.UndefinedTable:
        pytest.skip("the database has no tables")
    if kinds != {"sample"}:
        pytest.skip("only for a database with the fictional sample")
    from fastapi.testclient import TestClient

    from app.main import app
    with TestClient(app) as c:
        yield c


METRIC_OF = {"attack": "atk_round_win", "defense": "def_round_win", "opening": "first_kill_rate",
             "hold": "post_plant_win", "retake": "retake_win", "pistol": "pistol_win"}


def test_the_app_finds_the_strengths_of_the_sample(client):
    """Here the truth is known: no flag may contradict it, and the clear strengths must be found."""
    found = 0
    for team in TEAMS:
        page = client.get(f"/api/v1/teams/{TEAM_IDS[team.name]}").json()
        flags = {f["metric"]: f["verdict"] for f in page["strengths_weaknesses"]}
        for strength, metric in METRIC_OF.items():
            value = getattr(team, strength)
            if value and metric in flags:
                assert flags[metric] == ("strength" if value > 0 else "weakness"), (team.name, metric)
                found += 1
    assert found >= 8


def test_line_up_changes_show(client):
    swapped = client.get(f"/api/v1/players/{sample.PLAYER_IDS['tinlark']}").json()["player"]
    assert swapped["latest_team_name"] == "Birch Signal"
    roster = client.get(f"/api/v1/teams/{TEAM_IDS['Amber Relay']}").json()["roster"]
    recent = {p["name"]: p["recent_maps"] for p in roster}
    assert recent["saltcrumb"] > 0 and recent["tinlark"] == 0


def test_validation_passes_on_the_sample(client, capsys):
    from pipeline import validate
    assert validate.main() == 0
    assert "fictional sample" in capsys.readouterr().out
