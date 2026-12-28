"""API contract tests over the real local database (skipped when it is not reachable).

They check status codes and response models, plus invariants that must hold for any data:
rates within [0, 1], successes never above the sample, significance flags only with n >= 20,
round and kill counts that agree across endpoints, and scope filters that partition the data.
No ids are hard-coded: each test discovers its subjects through the list endpoints.
"""
import json
import re

import pytest

pytest.importorskip("httpx")
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

API = "/api/v1"


@pytest.fixture(scope="module")
def client():
    from sqlalchemy import text

    from app.db import SessionLocal

    s = SessionLocal()
    try:
        if not s.execute(text("SELECT 1 FROM game LIMIT 1")).first():
            pytest.skip("database is empty: run the pipeline first")
    except Exception:
        pytest.skip("local database not reachable")
    finally:
        s.close()
    with TestClient(app) as c:
        yield c


def get(client, path, **params):
    r = client.get(API + path, params=params)
    assert r.status_code == 200, f"{path}: {r.status_code} {r.text[:300]}"
    return r.json()


def check_metric(m, name=""):
    assert 0 <= m["successes"] <= m["n"], name
    if m["n"]:
        assert m["rate"] == pytest.approx(m["successes"] / m["n"], abs=1e-4), name
    else:
        assert m["rate"] is None, name


@pytest.fixture(scope="module")
def teams(client):
    rows = get(client, "/teams", min_maps=10)
    assert len(rows) >= 2
    return sorted(rows, key=lambda t: -t["maps"])


@pytest.fixture(scope="module")
def series(client, teams):
    page = get(client, "/matches", team=teams[0]["team_id"], limit=5)
    assert page["items"]
    return page["items"][0]


# ───────────────────────── meta ─────────────────────────
def test_health_status_filters(client):
    assert client.get("/health").status_code == 200
    st = get(client, "/status")
    assert st["counts"]["series"] > 0 and st["counts"]["game"] > 0
    f = get(client, "/filters")
    assert f["teams"] and f["maps"] and f["players"]


def test_scope_circuits_partition_the_data(client):
    """Every series is VCT or Game Changers, so the two circuit scopes add up to 'all'."""
    k_all = get(client, "/overview")["kpis"]
    k_vct = get(client, "/overview", circuit="vct")["kpis"]
    k_gc = get(client, "/overview", circuit="gc")["kpis"]
    for key in ("series", "games", "rounds", "kills"):
        assert k_vct[key] + k_gc[key] == k_all[key], key


def test_status_tells_sample_from_real_data(client):
    st = get(client, "/status")
    first = get(client, "/matches", limit=1)["items"][0]
    assert st["sample_data"] == first["id"].startswith("sample-")
    # Every invalid map is counted once, and only maps that exist.
    assert sum(c["games"] for c in st["coverage"]) == st["counts"]["game"]
    assert sum(c["series"] for c in st["coverage"]) == st["counts"]["series"]
    assert all(0 <= c["low_rate_series"] <= c["series"] for c in st["coverage"])
    k_valid = get(client, "/overview")["kpis"]["games"]
    assert sum(c["invalid_games"] for c in st["coverage"]) == st["counts"]["game"] - k_valid


def test_map_favors_a_side_only_when_the_interval_is_clear(client):
    maps = get(client, "/maps")
    for m in maps:
        assert m["atk_low"] <= m["atk_round_win_rate"] <= m["atk_high"]
        clear = m["rounds"] >= 20 and (m["atk_low"] > 0.5 or m["atk_high"] < 0.5)
        assert (m["favors"] is not None) == clear, m["map"]
        if m["favors"]:
            assert (m["favors"] == "attack") == (m["atk_round_win_rate"] > 0.5)
    one = maps[0]
    assert get(client, f"/maps/{one['map']}")["summary"] == one


def test_overview_and_the_maps_page_favor_the_same_side(client):
    maps = {m["map"]: m for m in get(client, "/maps")}
    pool = get(client, "/overview")["map_frequency"]
    assert {m["map"] for m in pool} == set(maps)
    for m in pool:
        assert m.items() <= maps[m["map"]].items()


def test_overview_insights_need_something_to_compare(client):
    every_map = get(client, "/overview")["insights"]
    assert every_map
    name = get(client, "/maps")[0]["map"]
    one_map = get(client, "/overview", map=name)["insights"]
    for x in every_map + one_map:
        assert x["n"] > 0 and x["unit"]
    assert not [x for x in one_map if "map win rate" not in x["title"] and " map" in x["title"]], "only one map in scope"


def test_date_scope_narrows(client):
    k_all = get(client, "/overview")["kpis"]
    k_2025 = get(client, "/overview", date_from="2025-01-01", date_to="2025-12-31")["kpis"]
    assert 0 < k_2025["series"] < k_all["series"]


# ───────────────────────── teams ─────────────────────────
def test_team_profile_metrics_and_flags(client, teams):
    p = get(client, f"/teams/{teams[0]['team_id']}")
    for name, m in p["round_metrics"].items():
        check_metric(m, name)
    for flag in p["strengths_weaknesses"]:
        assert flag["n"] >= 20
        assert (flag["delta"] > 0) == (flag["verdict"] == "strength")


def test_team_compare(client, teams):
    a, b = teams[0]["team_id"], teams[1]["team_id"]
    d = get(client, "/teams/compare", a=a, b=b)
    assert [t["team_id"] for t in d["teams"]] == [a, b]
    for t in d["teams"]:
        for name, m in t["round_metrics"].items():
            check_metric(m, name)


def test_team_is_compared_with_its_own_circuit(client, teams):
    """Under "all circuits" a team's baseline is its own circuit's average, not the mixed one."""
    t = teams[0]
    p = get(client, f"/teams/{t['team_id']}")
    assert p["baseline_circuit"] == t["circuit"]
    assert p["baseline_metrics"] == get(client, f"/teams/{t['team_id']}", circuit=t["circuit"])["baseline_metrics"]


def test_rounds_behind_match_the_metric(client, teams):
    """The list behind a number has exactly the rounds that the number counts."""
    team = teams[0]["team_id"]
    metrics = get(client, f"/teams/{team}")["round_metrics"]
    for name, m in metrics.items():
        path = f"/teams/{team}/rounds"
        good = get(client, path, metric=name, outcome="success", limit=200)
        bad = get(client, path, metric=name, outcome="failure", limit=1)
        assert good["total"] == {k: m[k] for k in ("rate", "successes", "n")}, name
        assert (good["matching"], good["matching"] + bad["matching"]) == (m["successes"], m["n"]), name
        assert all(r["success"] for r in good["items"]) and not any(r["success"] for r in bad["items"]), name
    no_plant = get(client, f"/teams/{team}/rounds", metric="plant_rate", outcome="failure", limit=5)["items"]
    assert no_plant and all(r["site"] is None and not r["planted"] for r in no_plant)
    assert client.get(f"{API}/teams/{team}/rounds", params={"metric": "nope"}).status_code == 422


def test_rounds_behind_are_split_by_side(client, teams):
    """The two sides add up to the number, and each is compared with the same side of the team's own circuit."""
    team = teams[0]["team_id"]
    p = get(client, f"/teams/{team}")
    split = {name: get(client, f"/teams/{team}/rounds", metric=name, limit=1) for name in p["round_metrics"]}
    one_sided = {name for name, d in split.items() if not d["by_side"]}
    assert one_sided == {"atk_round_win", "def_round_win", "plant_rate", "post_plant_win", "retake_win"}
    for name in set(split) - one_sided:
        total, sides = split[name]["total"], split[name]["by_side"]
        assert [s["side"] for s in sides] == ["attacker", "defender"], name
        assert [sum(s[k] for s in sides) for k in ("successes", "n")] == [total["successes"], total["n"]], name
        assert all((s["verdict"] == "insufficient") == (s["n"] < 20) for s in sides), name
    # "Round win rate, attack" must read the same here and on the team profile.
    flags = {f["metric"]: {"strength": "above", "weakness": "below"}[f["verdict"]] for f in p["strengths_weaknesses"]}
    for s, name in zip(split["round_win"]["by_side"], ("atk_round_win", "def_round_win"), strict=True):
        assert {k: s[k] for k in ("rate", "successes", "n", "low", "high")} == p["round_metrics"][name]
        assert s["league"] == p["baseline_metrics"][name]["rate"]
        assert s["verdict"] == flags.get(name, "inconclusive")
    assert split["round_win"]["baseline_circuit"] == p["baseline_circuit"]


# ───────────────────────── match preparation ─────────────────────────
MIRROR = {"our_attack": "our_defense", "pistols": "pistols", "first_blood": "first_blood",
          "after_our_first_blood": "after_their_first_blood", "after_we_plant": "after_they_plant",
          "their_low_buys": "our_low_buys"}
MIRROR |= {b: a for a, b in MIRROR.items()}
SWAP = {"us": "them", "them": "us"}


def test_prep_is_the_same_match_from_both_sides(client, teams):
    a, b = teams[0]["team_id"], teams[1]["team_id"]
    ours, theirs = get(client, "/prep", us=a, them=b), get(client, "/prep", us=b, them=a)
    assert ours["us"] == theirs["them"] and ours["them"] == theirs["us"]
    assert len(ours["matchups"]) == 10
    other = {m["key"]: m for m in theirs["matchups"]}
    for m in ours["matchups"]:
        o = other[MIRROR[m["key"]]]
        assert (m["us"], m["them"], m["signals"]) == (o["them"], o["us"], o["signals"]), m["key"]
        assert m["lean"] == SWAP.get(o["lean"], o["lean"]), m["key"]
        assert (m["read"] is None) == (m["lean"] in ("even", "unknown")), m["key"]
    # The same team metrics as on the team page.
    page = get(client, f"/teams/{a}")["round_metrics"]
    for m in ours["matchups"]:
        assert m["us"]["n"] == page[m["us"]["metric"]]["n"] and m["us"]["rate"] == page[m["us"]["metric"]]["rate"]
    for x in ours["maps"]:
        if x["edge"] in ("us", "them"):
            assert min(x["us"]["maps"], x["them"]["maps"]) >= ours["min_maps"]
            assert x["gap"]["low"] > 0 if x["edge"] == "us" else x["gap"]["high"] < 0
    assert all(m["team1_id"] in (a, b) and m["team2_id"] in (a, b) for m in ours["head_to_head"])
    names = {t["team_id"]: {p["name"] for p in t["lineup"]} for t in (ours["us"], ours["them"])}
    for m in ours["head_to_head"]:
        assert [x["team_id"] for x in m["lineups"]] == [a, b]
        for x in m["lineups"]:
            assert 0 <= x["same"] <= 5 <= x["same"] + len(x["others"])  # five played, more after a substitution
            assert not names[x["team_id"]] & set(x["others"])


def _latest_maps(client, team, n):
    """(series start, place in the series) of the team's latest maps, from the match list."""
    items = get(client, "/matches", team=team, limit=25)["items"]
    played = [(m["scheduled_start"], x["session"], x["game_number"], x["game_id"])
              for m in items for x in m["maps"] if x["valid"]]
    return [x[3] for x in sorted(played, reverse=True)[:n]]


def test_recent_figures_use_the_latest_maps(client, teams):
    """Maps of one series share a start time, so the order inside a series must come from the map number."""
    for t, other in ((teams[0], teams[1]), (teams[1], teams[0])):
        prep = get(client, "/prep", us=t["team_id"], them=other["team_id"])
        rounds = get(client, f"/teams/{t['team_id']}/rounds", metric="atk_round_win", limit=200)
        assert rounds["matching"] > 200 or rounds["items"]
        latest = _latest_maps(client, t["team_id"], prep["recent_maps"])
        in_window = [r for r in rounds["items"] if r["game_id"] in latest]
        recent = next(m for m in prep["matchups"] if m["key"] == "our_attack")["us"]["recent"]
        assert (recent["n"], recent["successes"]) == (len(in_window), sum(r["won"] for r in in_window))
        order = list(dict.fromkeys(r["game_id"] for r in rounds["items"]))
        assert order[:prep["recent_maps"]] == latest  # newest first


def test_map_filter_does_not_move_the_latest_series(client, teams):
    """How often a map was played lately, and whether it is in rotation, are the same with a map filter."""
    a, b = teams[0]["team_id"], teams[1]["team_id"]
    every = {m["map"]: m for m in get(client, "/prep", us=a, them=b)["maps"]}
    for name in list(every)[-3:]:
        one_map = get(client, "/prep", us=a, them=b, map=name)
        row = next(m for m in one_map["maps"] if m["map"] == name)
        for key in ("in_rotation", "league_last_played"):
            assert row[key] == every[name][key], (name, key)
        for side in ("us", "them"):
            assert (row[side] or {}).get("recent_series") == (every[name][side] or {}).get("recent_series"), name


def test_line_up_does_not_depend_on_the_map_filter(client, teams):
    team = teams[0]["team_id"]
    profile = get(client, f"/teams/{team}")
    now = {r["player_id"]: (r["recent_maps"], r["last_played"]) for r in profile["roster"]}
    for m in profile["maps"][:3]:
        for r in get(client, f"/teams/{team}", map=m["map"])["roster"]:
            assert (r["recent_maps"], r["last_played"]) == now[r["player_id"]], (m["map"], r["name"])
    five = {p["player_id"] for p in get(client, "/prep", us=team, them=teams[1]["team_id"])["us"]["lineup"]}
    assert five == {p["player_id"] for p in get(client, "/prep", us=team, them=teams[1]["team_id"],
                                                map=profile["maps"][-1]["map"])["us"]["lineup"]}


def test_prep_rejects_bad_teams(client, teams):
    a = teams[0]["team_id"]
    assert client.get(API + "/prep", params={"us": a, "them": a}).status_code == 422
    assert client.get(API + "/prep", params={"us": a, "them": "no-such-team"}).status_code == 404


def test_prep_markdown_download(client, teams):
    us, them = teams[0]["team_id"], teams[1]["team_id"]
    plan = get(client, "/prep", us=us, them=them)
    response = client.get(API + "/prep/markdown", params={"us": us, "them": them})
    assert response.status_code == 200
    assert response.headers["content-type"] == "text/markdown; charset=utf-8"

    def slug(name):
        return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "team"

    filename = f"match-plan-{slug(plan['us']['name'])}-vs-{slug(plan['them']['name'])}.md"
    assert response.headers["content-disposition"] == f'attachment; filename="{filename}"'
    first_line = re.sub(r"\\([*_`])", r"\1", response.text.splitlines()[0])
    assert plan["us"]["name"] in first_line and plan["them"]["name"] in first_line
    assert "None" not in response.text and "nan" not in response.text
    assert client.get(API + "/prep/markdown", params={"us": us, "them": us}).status_code == 422
    assert client.get(API + "/prep/markdown", params={"us": us, "them": "no-such-team"}).status_code == 404


def test_reliability_is_measured(client):
    r = get(client, "/reliability")
    assert all(1 <= v < 5 for v in r["design_effects"].values())
    for part in (r["teams"], r["players"]):
        check, back = part["interval_check"], part["backtest"]
        assert check["target"] == 0.1
        if check["checks"]:
            assert 0 <= check["adjusted"] <= check["plain"] <= 1
        for x in (back["flagged"], back["not_flagged"]):
            assert 0 <= x["same_direction"] <= x["n"]


def test_unknown_ids_return_404(client):
    for path in ("/teams/no-such-team", "/teams/no-such-team/rounds?metric=round_win", "/players/no-such-player", "/games/no-such-game",
                 "/matches/no-such-series", "/operator/players/no-such-player", "/reports/999999999"):
        r = client.get(API + path)
        assert r.status_code == 404, path
        assert "detail" in r.json()


def test_invalid_parameters_return_422(client):
    for path, params in (("/overview", {"circuit": "nope"}), ("/players", {"sort": "nope"}),
                         ("/matches", {"limit": 0}), ("/utility", {"side": "middle"})):
        r = client.get(API + path, params=params)
        assert r.status_code == 422, (path, params)
        json.dumps(r.json())  # the error body is plain JSON


# ───────────────────────── players ─────────────────────────
def test_player_leaderboard_and_profile(client):
    board = get(client, "/players", sort="adr", min_rounds=200, limit=20)
    adrs = [p["adr"] for p in board]
    assert adrs == sorted(adrs, reverse=True)
    assert all(p["rounds"] >= 200 for p in board)
    prof = get(client, f"/players/{board[0]['player_id']}")
    t = prof["totals"]
    assert t["kills"] == sum(a["kills"] for a in prof["agents"])
    assert 0 <= t["kast"] <= 1 and 0 <= t["hs_kill_pct"] <= 1
    # Tendencies need 100 rounds, a gap of 15% and an interval that excludes the role average.
    for td in prof["tendencies"]:
        assert td["n_rounds"] >= 100
        assert (td["direction"] == "similar") == (abs(td["relative_diff"]) < 0.15) or abs(abs(td["relative_diff"]) - 0.15) < 1e-3
        if td["direction"] == "higher":
            assert td["low"] >= td["peer_value"] - 1e-2
        if td["direction"] == "lower":
            assert td["high"] <= td["peer_value"] + 1e-2


def test_player_teams_cover_all_rounds(client):
    """The page and the report name the teams that the figures were played for."""
    for p in get(client, "/players", sort="rounds", limit=5):
        prof = get(client, f"/players/{p['player_id']}")
        assert sum(t["rounds"] for t in prof["teams"]) == prof["totals"]["rounds"]
        days = [t["last_played"] for t in prof["teams"]]
        assert days == sorted(days, reverse=True)


def test_every_player_can_be_listed(client):
    """The table asks for all players at once, so a short list never hides part of a ranking."""
    board = get(client, "/players", min_rounds=0, limit=2000)
    assert len(board) == get(client, "/overview")["kpis"]["players"]


def test_player_clutch_metrics_and_scope_partition(client):
    board = get(client, "/players", min_rounds=20, limit=1)
    player_id = board[0]["player_id"]
    profiles = {
        circuit: get(client, f"/players/{player_id}", **({} if circuit == "all" else {"circuit": circuit}))
        for circuit in ("all", "vct", "gc")
    }

    for profile in profiles.values():
        clutch = profile["clutch"]
        assert len(clutch) == 5
        assert [row["opponents"] for row in clutch] == [1, 2, 3, 4, 5]
        assert sum(row["player"]["n"] for row in clutch) <= profile["totals"]["rounds"]
        for row in clutch:
            check_metric(row["player"], f"player 1v{row['opponents']}")
            check_metric(row["league"], f"league 1v{row['opponents']}")
            assert row["player"]["n"] <= row["league"]["n"]
            assert row["player"]["successes"] <= row["league"]["successes"]
            if row["player"]["n"] < 20:
                assert row["verdict"] == "insufficient"

        # One lucky win in a 1v4 or 1v5 must never look like a strength.
        assert all(row["verdict"] == "insufficient" for row in clutch if row["opponents"] >= 4)

    everything = profiles["all"]
    own = profiles[everything["baseline_circuit"]]
    for all_row, own_row, vct_row, gc_row in zip(
        everything["clutch"], own["clutch"], profiles["vct"]["clutch"], profiles["gc"]["clutch"], strict=True,
    ):
        assert vct_row["player"]["n"] + gc_row["player"]["n"] == all_row["player"]["n"]
        assert vct_row["player"]["successes"] + gc_row["player"]["successes"] == all_row["player"]["successes"]
        # The comparison is always with the player's own circuit.
        assert all_row["league"] == own_row["league"]


def test_player_clutch_empty_scope(client):
    board = get(client, "/players", min_rounds=20, limit=1)
    profile = get(client, f"/players/{board[0]['player_id']}", map="__no_such_map__")
    assert len(profile["clutch"]) == 5
    for row in profile["clutch"]:
        assert row["player"]["n"] == 0
        assert row["player"]["rate"] is None


# ───────────────────────── matches ─────────────────────────
def test_series_and_game_detail_agree(client, series):
    s = get(client, f"/matches/{series['id']}")
    game_id = next(m["game_id"] for m in s["maps"] if m["valid"])
    g = get(client, f"/games/{game_id}")
    assert len(g["rounds"]) == g["rounds_played"] == sum(t["score"] for t in g["teams"])
    # The teams stay on their sides from the match to its maps.
    assert [t["team_id"] for t in g["teams"]] == [s["team1_id"], s["team2_id"]]
    # Each team's kills in the box score match the kill feed.
    for team in g["teams"]:
        feed = sum(1 for k in g["kills"] if k["killer_team_id"] == team["team_id"])
        box = sum(p["kills"] for p in g["players"] if p["team_id"] == team["team_id"])
        assert feed == box == team["kills"]
    # At most one first kill per round.
    firsts = [k["round_number"] for k in g["kills"] if k["is_first_kill"]]
    assert len(firsts) == len(set(firsts))
    # The open series is part of its own head-to-head list.
    assert series["id"] in [h["id"] for h in s["head_to_head"]]


def test_no_series_is_missing_from_the_pages(client):
    total, seen = None, []
    while total is None or len(seen) < total:
        page = get(client, "/matches", limit=100, offset=len(seen))
        total = page["total"]
        assert page["items"], "a page ran out before the total"
        seen += [m["id"] for m in page["items"]]
    assert len(seen) == len(set(seen)) == total


def test_match_paging(client, teams):
    first = get(client, "/matches", team=teams[0]["team_id"], limit=2, offset=0)
    second = get(client, "/matches", team=teams[0]["team_id"], limit=2, offset=2)
    assert first["total"] == second["total"] >= len(first["items"])
    assert not {m["id"] for m in first["items"]} & {m["id"] for m in second["items"]}


# ───────────────────────── maps, utility, operator ─────────────────────────
def test_maps(client):
    pool = get(client, "/maps")
    assert pool
    name = pool[0]["map"]
    d = get(client, f"/maps/{name}")
    assert d["summary"]["games"] == pool[0]["games"]
    geo = get(client, f"/maps/{name}/geometry")
    assert geo["map"] == name


def test_map_outlines_fit_the_positions(client):
    outlines = {o["map"]: o for o in get(client, "/maps/outlines")}
    assert outlines and set(outlines) <= {m["map"] for m in get(client, "/maps", include_invalid=True)}
    for name, o in outlines.items():
        assert max(o["width"], o["height"]) == 1000 and o["path"].startswith("M") and o["path"].endswith("Z")
        assert all(0 <= s["x"] <= o["width"] and 0 <= s["y"] <= o["height"] for s in o["sites"]), name
    name, o = next(iter(outlines.items()))
    assert get(client, f"/maps/{name}/geometry")["outline"] == o
    places = [((k["victim_x"] - o["min_x"]) / o["unit"], (o["max_y"] - k["victim_y"]) / o["unit"]) for k in get(client, f"/maps/{name}")["kills"]]
    inside = sum(0 <= x <= o["width"] and 0 <= y <= o["height"] for x, y in places)
    assert places and inside > 0.97 * len(places)


def test_utility(client, teams):
    u = get(client, "/utility", team=teams[0]["team_id"])
    assert u["abilities"]
    for a in u["abilities"]:
        assert a["buy"] + a["live"] + a["post_plant"] + a["between"] == a["casts"]
        # Uses after the round was decided are left out of the rates.
        assert a["per_round"] == pytest.approx((a["casts"] - a["between"]) / a["agent_rounds"], abs=1e-3)
    ult = u["ultimates"]
    assert not {a["agent_id"] for a in u["abilities"]} & set(ult["agents_not_logged"]) or ult["player_rounds"] > 0
    assert ult["casts"] <= sum(a["casts"] for a in u["abilities"] if a["slot"] == "ULTIMATE")
    name = get(client, "/maps")[0]["map"]
    pos = get(client, "/utility/positions", map_name=name, team=teams[0]["team_id"])
    assert pos["count"] <= pos["total"]


def test_operator(client):
    board = get(client, "/operator")
    assert all(p["op_rounds"] >= board["min_op_rounds"] for p in board["players"])
    # The total covers every player, listed or not, and does not move with the minimum.
    assert board["total_op_kills"] >= sum(p["op_kills"] for p in board["players"])
    assert board["total_op_kills"] == get(client, "/operator", min_op_rounds=100)["total_op_kills"]
    if board["players"]:
        prof = get(client, f"/operator/players/{board['players'][0]['player_id']}")
        s = prof["summary"]
        assert s["op_rounds"] <= s["rounds"]
        for part in ("maps", "sides"):
            assert sum(x["op_kills"] for x in prof[part]) == s["op_kills"], part
        # A player without rounds in the filters gets an empty profile, not an error.
        nothing = get(client, f"/operator/players/{board['players'][0]['player_id']}", date_from="2031-01-01")
        assert nothing["summary"]["rounds"] == nothing["summary"]["op_kills"] == 0
        assert nothing["summary"]["op_round_share"] is None
    name = get(client, "/maps")[0]["map"]
    assert isinstance(get(client, "/operator/kills", map_name=name), list)


# ───────────────────────── assistant + reports (template mode, no network) ─────────────────────────
def _sse_events(response) -> list[tuple[str, dict | None]]:
    events, name = [], None
    for line in response.iter_lines():
        if line.startswith("event:"):
            name = line.split(":", 1)[1].strip()
        elif line.startswith("data:") and name:
            raw = line.split(":", 1)[1].strip()
            events.append((name, json.loads(raw) if raw else None))
            name = None
    return events


def test_assistant_template_report_round_trip(client, teams):
    assert get(client, "/assistant/status")["model"]
    body = {"kind": "team", "team_id": teams[0]["team_id"], "mode": "template"}
    with client.stream("POST", API + "/assistant/run", json=body) as r:
        assert r.status_code == 200
        events = _sse_events(r)
    names = [e for e, _ in events]
    assert "report" in names and names[-1] == "done", names
    result = next(d for e, d in events if e == "report")
    g = result["grounding"]
    assert result["source"] == "template"
    assert g["figures_checked"] > 0 and g["figures_matched"] == g["figures_checked"]

    created = client.post(API + "/reports", json={
        "title": result["report"]["title"], "kind": result["kind"], "subject_id": result["subject_id"],
        "params": result["params"], "report": result["report"], "grounding": g,
        "source": result["source"], "model": result["model"], "scope_text": result["scope_text"]})
    assert created.status_code == 201, created.text[:300]
    rid = created.json()["id"]
    try:
        assert any(x["id"] == rid for x in get(client, "/reports"))
        md = client.get(f"{API}/reports/{rid}/markdown")
        assert md.status_code == 200 and "attachment" in md.headers["content-disposition"]
        assert "_Figure check:" in md.text
    finally:
        assert client.delete(f"{API}/reports/{rid}").status_code == 204
    assert client.get(f"{API}/reports/{rid}").status_code == 404


def test_assistant_rejects_bad_requests(client, teams):
    t = teams[0]["team_id"]
    for body in ({"kind": "compare", "team_id": t, "mode": "template"},           # missing team_b_id
                 {"kind": "compare", "team_id": t, "team_b_id": t, "mode": "template"},  # same team twice
                 {"kind": "team", "mode": "template"},                              # missing team_id
                 {"kind": "team", "team_id": t, "mode": "template", "extra": 1}):   # unknown field
        assert client.post(API + "/assistant/run", json=body).status_code == 422, body


# ───────────────────────── every round, and simulated matches ─────────────────────────
@pytest.fixture(scope="module")
def rivals(client, teams):
    """The two teams of one circuit with the most maps."""
    first = teams[0]
    second = next((t for t in teams[1:] if t["circuit"] == first["circuit"]), None)
    if not second:
        pytest.skip("only one team per circuit")
    return first["team_id"], second["team_id"]


def test_the_log_of_a_team_has_every_round_once(client, teams):
    team = teams[0]
    log = get(client, f"/teams/{team['team_id']}/log")
    letters = "".join(m["rounds"] for m in log["maps"])
    assert len(log["maps"]) == team["maps"] and len(letters) == team["rounds_played"]
    assert set(letters) <= set("AaDd")
    assert sum(letters.count(x) for x in "Aa") == team["atk_rounds"]
    assert [m["scheduled_start"] for m in log["maps"]] == sorted(m["scheduled_start"] for m in log["maps"])
    for m in log["maps"]:
        assert sum(x.isupper() for x in m["rounds"]) == m["own"] and len(m["rounds"]) == m["own"] + m["other"], m["game_id"]
    assert client.get(f"{API}/teams/nobody/log").status_code == 404


def test_simulated_matches_add_up_and_agree_from_both_sides(client, rivals):
    us, them = rivals
    s = get(client, "/simulation", us=us, them=them)
    assert s["available"] and s["matches"] == len(s["outcomes"]) == len(s["margins"]) == sum(r["matches"] for r in s["results"])
    for k, r in enumerate(s["results"]):
        assert s["outcomes"].count(str(k)) == r["matches"]
        assert max(r["us"], r["them"]) == s["best_of"] // 2 + 1
    assert sum(m["played"] for m in s["maps"]) == sum((r["us"] + r["them"]) * r["matches"] for r in s["results"])
    assert sum(m["won"] for m in s["maps"]) == sum(r["us"] * r["matches"] for r in s["results"])
    assert sum(s["margins"]) == sum(m["rounds_us"] - m["rounds_them"] for m in s["maps"])
    for match, code in zip(s["samples"], s["outcomes"], strict=False):
        assert sum(m["us"] > m["them"] for m in match) == s["results"][int(code)]["us"]
    for team in (s["us"], s["them"]):
        assert 0 < team["rating"]["low"] < team["rating"]["rate"] < team["rating"]["high"] < 1
    other = get(client, "/simulation", us=them, them=us)
    assert [r["matches"] for r in other["results"]] == [r["matches"] for r in s["results"]][::-1]
    assert other["margins"] == [-m for m in s["margins"]]


def test_a_simulation_follows_the_map_filter_and_says_why_it_is_missing(client, teams, rivals):
    us, them = rivals
    name = get(client, f"/teams/{us}/log")["maps"][-1]["map"]
    one = get(client, "/simulation", us=us, them=them, map=name)
    assert one["best_of"] == 1 and [m["map"] for m in one["maps"]] == [name]
    assert client.get(f"{API}/simulation", params={"us": us, "them": us}).status_code == 422
    other = next((t for t in teams if t["circuit"] != teams[0]["circuit"]), None)
    if other:
        apart = get(client, "/simulation", us=us, them=other["team_id"])
        assert not apart["available"] and "never play each other" in apart["reason"] and apart["matches"] == 0


def test_the_check_of_the_simulation_adds_up(client):
    c = get(client, "/simulation/check")
    assert sum(b["matches"] for b in c["bins"]) == c["matches"]
    for b in c["bins"]:
        assert b["low"] <= b["said"] <= b["high"] and 0 <= b["right"] <= 1
