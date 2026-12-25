from collections import Counter
from datetime import timedelta

import pytest

from pipeline.extract import _downed_damage, extract_series
from tests.synthetic_feed import GAME, T0, build


@pytest.fixture(scope="module")
def out(tmp_path_factory):
    path = build(tmp_path_factory.mktemp("feed") / "events_synthetic.jsonl.zst")
    return extract_series(path)


@pytest.fixture(scope="module")
def out_without_void(tmp_path_factory):
    path = build(tmp_path_factory.mktemp("feed") / "events_no_void.jsonl.zst", with_void_round=False)
    return extract_series(path)


def by_number(out):
    return {r["round_number"]: r for r in out["round"]}


def test_rolled_back_game_is_dropped(out):
    assert [g["id"] for g in out["game"]] == [GAME]
    assert out["series"]["rolled_back"] == ["g-abandoned"]


def test_rounds_and_sides(out):
    rounds = by_number(out)
    assert set(rounds) == {1, 2, 4}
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
    r1 = by_number(out)[1]
    assert r1["planted"] and r1["planter_id"] == "a5"
    assert r1["plant_ms"] == 30_000
    assert (r1["plant_x"], r1["plant_y"]) == (70, 80)


def test_plant_logged_on_the_team(out):
    """GRID names the team when it does not know the planter; the plant still counts."""
    r4 = by_number(out)[4]
    assert r4["planted"] and r4["plant_ms"] == 20_000
    assert r4["planter_id"] is None and r4["plant_x"] is None
    assert next(t for t in out["game_team"] if t["team_id"] == "tB")["plants"] == 1
    assert sum(p["plants"] for p in out["game_player"]) == 1  # only a5's plant has a player


def test_nothing_counts_after_the_round_is_won(out):
    r2 = by_number(out)[2]
    assert r2["decided_ms"] == 33_000  # won at +283 s, freezetime ended at +250 s
    assert not r2["planted"] and r2["plant_ms"] is None  # the spike went down 4 s after the win
    casts = {c["id"]: c["phase"] for c in out["ability_cast"]}
    assert casts["cast-late"] == "between"


def test_casts_per_player_start_after_the_buy_phase(out):
    a2 = next(p for p in out["game_player"] if p["player_id"] == "a2")
    assert a2["casts"] == 1  # paranoia after the plant; two buy-phase smokes and the late cast do not count


def test_second_pistol_is_the_first_round_after_the_side_change(out):
    rounds = by_number(out)
    assert [n for n, r in rounds.items() if r["atk_buy"] == "pistol"] == [1, 4]
    ta = next(t for t in out["game_team"] if t["team_id"] == "tA")
    assert ta["pistols_played"] == 2 and ta["pistols_won"] == 2


@pytest.mark.parametrize("feed", ["out", "out_without_void"])
def test_damage_on_a_downed_kayo_is_not_counted(feed, request):
    rows = request.getfixturevalue(feed)
    assert next(r for r in rows["round_player"] if r["round_number"] == 4 and r["player_id"] == "b1")["damage"] == 150
    assert next(p for p in rows["game_player"] if p["player_id"] == "b1")["damage"] == 150


def test_damage_on_a_downed_kayo_is_split_between_the_attackers():
    # 150 damage puts him down, the last 850 points finish him.
    taken = [("b2", 100), ("b1", 50), ("b1", 500), ("b2", 350)]
    assert _downed_damage(taken) == Counter(b1=500, b2=350)
    assert _downed_damage([("b1", 1000)]) == Counter(b1=850)
    assert _downed_damage([("b1", 150), ("b2", 60)]) == Counter()  # not downed


def test_economy_and_buy_types(out):
    rounds = by_number(out)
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
    assert {r["round_number"] for r in out["round"]} == {1, 2, 4}
    assert next(g for g in out["game"])["rounds_played"] == 3
    ta = next(t for t in out["game_team"] if t["team_id"] == "tA")
    assert ta["atk_rounds_played"] == 2
    # Game totals are rebuilt from kept rounds: a3's void-round kill must not count.
    a3 = next(p for p in out["game_player"] if p["player_id"] == "a3")
    assert a3["kills"] == 0 and a3["damage"] == 0 and a3["weapon_kills"] == {}
    assert sum(p["kills"] for p in out["game_player"]) == len(out["kill"])
    assert ta["kills"] == sum(p["kills"] for p in out["game_player"] if p["team_id"] == "tA")


def test_game_player_aggregates(out):
    a1 = next(p for p in out["game_player"] if p["player_id"] == "a1")
    assert a1["first_kills"] == 1 and a1["hs_kills"] == 1 and a1["rounds"] == 3
    b1 = next(p for p in out["game_player"] if p["player_id"] == "b1")
    assert b1["first_deaths"] == 1 and b1["traded_deaths"] == 1
    a4 = next(p for p in out["game_player"] if p["player_id"] == "a4")
    assert a4["operator_rounds"] == 3
    ta = next(t for t in out["game_team"] if t["team_id"] == "tA")
    assert ta["atk_rounds_won"] == 2 and ta["first_kills"] == 1 and ta["plants"] == 1
