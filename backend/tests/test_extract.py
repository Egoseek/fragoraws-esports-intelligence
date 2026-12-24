from datetime import timedelta

import pytest

from pipeline.extract import extract_series
from tests.synthetic_feed import GAME, T0, build


@pytest.fixture(scope="module")
def out(tmp_path_factory):
    path = build(tmp_path_factory.mktemp("feed") / "events_synthetic.jsonl.zst")
    return extract_series(path)


def test_rolled_back_game_is_dropped(out):
    assert [g["id"] for g in out["game"]] == [GAME]
    assert out["series"]["rolled_back"] == ["g-abandoned"]


def test_rounds_and_sides(out):
    rounds = {r["round_number"]: r for r in out["round"]}
    assert set(rounds) == {1, 2}
    assert rounds[1]["winner_team_id"] == "tA"
    assert rounds[1]["win_type"] == "bombExploded"
    assert rounds[1]["attacker_team_id"] == "tA" and rounds[1]["defender_team_id"] == "tB"


def test_first_kill_and_timing(out):
    r1 = next(r for r in out["round"] if r["round_number"] == 1)
    assert r1["first_kill_player_id"] == "a1"
    assert r1["first_death_player_id"] == "b1"
    assert r1["first_kill_ms"] == 10_000  # kill at +40 s, freezetime ended at +30 s


def test_trade_detection(out):
    kills = {k["id"]: k for k in out["kill"]}
    assert kills["kill-1"]["traded"] is True  # b1's death avenged by b2 within 5 s
    assert kills["kill-2"]["is_trade"] is True
    assert kills["kill-2"]["traded"] is False


def test_headshot_and_weapon(out):
    k1 = next(k for k in out["kill"] if k["id"] == "kill-1")
    assert k1["headshot"] is True
    assert k1["weapon"] == "vandal"
    assert (k1["killer_x"], k1["victim_x"]) == (30, 40)


def test_plant(out):
    r1 = next(r for r in out["round"] if r["round_number"] == 1)
    assert r1["planted"] and r1["planter_id"] == "a5"
    assert r1["plant_ms"] == 30_000
    assert (r1["plant_x"], r1["plant_y"]) == (70, 80)


def test_economy_and_buy_types(out):
    rounds = {r["round_number"]: r for r in out["round"]}
    assert rounds[1]["atk_buy"] == "pistol"
    assert rounds[2]["atk_loadout"] == 20_000 and rounds[2]["atk_buy"] == "full-buy"
    rp = {(r["round_number"], r["player_id"]): r for r in out["round_player"]}
    assert rp[(2, "a4")]["has_operator"] is True
    assert rp[(2, "a1")]["primary_weapon"] == "vandal"


def test_kast(out):
    rp = {(r["round_number"], r["player_id"]): r for r in out["round_player"]}
    assert rp[(1, "b1")]["traded"] and rp[(1, "b1")]["kast"]  # died but traded
    assert rp[(1, "a1")]["kast"]  # got a kill
    assert rp[(1, "a2")]["kast"]  # assist
    assert not rp[(1, "a1")]["survived"]


def test_inactive_and_empty_agents_excluded(out):
    players = {p["player_id"] for p in out["game_player"]}
    assert "b6" not in players  # inactive substitute
    b5 = next(p for p in out["game_player"] if p["player_id"] == "b5")
    assert b5["agent_id"] is None  # empty id normalised
    comp_b = next(t for t in out["game_team"] if t["team_id"] == "tB")["composition"]
    assert "" not in comp_b and len(comp_b) == 4


def test_cast_phases(out):
    phases = {c["id"]: c["phase"] for c in out["ability_cast"]}
    assert phases["cast-buy-1"] == "buy"
    assert phases["cast-live"] == "live"
    assert phases["cast-post"] == "post_plant"


def test_round_rewind_reverses_events(out):
    ids = {k["id"] for k in out["kill"]}
    assert "kill-rewound" not in ids
    assert "cast-rewound" not in {c["id"] for c in out["ability_cast"]}
    assert out["series"]["reversed_events"] == 3
    r2 = next(r for r in out["round"] if r["round_number"] == 2)
    assert r2["first_kill_player_id"] is None  # the only round-2 kill was rewound
    # replayed freezetime end (+250 s), not the reversed one (+230 s)
    assert r2["live_at"] == T0 + timedelta(seconds=250)


def test_void_round_excluded(out):
    assert {r["round_number"] for r in out["round"]} == {1, 2}
    assert next(g for g in out["game"])["rounds_played"] == 2
    ta = next(t for t in out["game_team"] if t["team_id"] == "tA")
    assert ta["atk_rounds_played"] == 2
    # Game totals are rebuilt from kept rounds: a3's void-round kill must not count.
    a3 = next(p for p in out["game_player"] if p["player_id"] == "a3")
    assert a3["kills"] == 0 and a3["damage"] == 0 and a3["weapon_kills"] == {}
    assert sum(p["kills"] for p in out["game_player"]) == len(out["kill"])
    assert ta["kills"] == sum(p["kills"] for p in out["game_player"] if p["team_id"] == "tA")


def test_game_player_aggregates(out):
    a1 = next(p for p in out["game_player"] if p["player_id"] == "a1")
    assert a1["first_kills"] == 1 and a1["hs_kills"] == 1 and a1["rounds"] == 2
    b1 = next(p for p in out["game_player"] if p["player_id"] == "b1")
    assert b1["first_deaths"] == 1 and b1["traded_deaths"] == 1
    a4 = next(p for p in out["game_player"] if p["player_id"] == "a4")
    assert a4["operator_rounds"] == 2
    ta = next(t for t in out["game_team"] if t["team_id"] == "tA")
    assert ta["pistols_played"] == 1 and ta["pistols_won"] == 1
    assert ta["atk_rounds_won"] == 2 and ta["first_kills"] == 1 and ta["plants"] == 1
