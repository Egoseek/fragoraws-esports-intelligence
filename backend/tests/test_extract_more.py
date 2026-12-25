import json
from compression import zstd

from pipeline.extract import _pistol_rounds, extract_series
from tests.synthetic_feed import GAME, build, ev, pstate, ts


def _with(tmp_path, *events):
    """The invented feed plus some events, given as (second, event)."""
    path = build(tmp_path / "more.jsonl.zst")
    with zstd.open(path, "rt", encoding="utf-8") as f:
        rows = [json.loads(line) for line in f]
    rows += [{"id": "x", "occurredAt": ts(sec), "seriesId": "s1", "sequenceNumber": 0, "events": [e]}
             for sec, e in events]
    with zstd.open(path, "wt", encoding="utf-8") as f:
        f.writelines(json.dumps(r) + "\n" for r in sorted(rows, key=lambda r: r["occurredAt"]))
    return extract_series(path)


def _kill(eid, killer, victim):
    side = {"a": ("tA", "defender"), "b": ("tB", "attacker")}
    return ev("player-killed-player", pstate(killer, *side[killer[0]], 1, 1), pstate(victim, *side[victim[0]], 2, 2),
              eid=eid)


def test_overtime_has_no_pistol():
    attackers = ["A" if n <= 12 or (n > 24 and n % 2) else "B" for n in range(1, 31)]
    rounds = [{"sequenceNumber": n, "teams": [{"id": a, "side": "attacker"}]} for n, a in enumerate(attackers, 1)]
    assert _pistol_rounds(rounds) == {1, 13}


def test_kill_after_the_decision_is_no_first_kill(tmp_path):
    out = _with(tmp_path, (286, _kill("late", "b3", "a3")))  # round 2 was won at 283
    assert next(r for r in out["round"] if r["round_number"] == 2)["first_kill_player_id"] is None
    assert not next(k for k in out["kill"] if k["id"] == "late")["is_first_kill"]


def test_plant_that_is_taken_back(tmp_path):
    # Round 1: a5 plants at 160. A second plant is logged and reversed: the first one stays.
    plant = {"id": "tA"}, {"id": "plantBomb"}
    out = _with(tmp_path, (170, ev("team-completed-plantBomb", *plant)), (172, ev("team-!completed-plantBomb", *plant)))
    assert next(r for r in out["round"] if r["round_number"] == 1)["planter_id"] == "a5"


def test_trade_window_and_kills_after_the_plant(tmp_path):
    # Round 4: b1 kills a5 at 445, the spike is planted at 450.
    kills = {k["id"]: k for k in _with(tmp_path, (451, _kill("answer", "a4", "b1")))["kill"]}
    assert not kills["kill-4"]["traded"] and not kills["answer"]["is_trade"]  # 6 seconds later
    assert kills["answer"]["after_plant"] and not kills["kill-4"]["after_plant"]
    assert {k["id"]: k for k in _with(tmp_path, (449, _kill("answer", "a4", "b1")))["kill"]}["kill-4"]["traded"]


def test_surviving_is_enough_for_kast(tmp_path):
    a3 = next(r for r in _with(tmp_path)["round_player"] if r["round_number"] == 1 and r["player_id"] == "a3")
    assert a3["kast"] and a3["kills"] == a3["assists"] == 0


def test_void_round_leaves_no_hits_plants_or_defuses(tmp_path):
    # Round 3 is remade, and the feed never takes back what happened in it.
    hit = ev("player-damaged-player", pstate("a3", "tA", "defender", 1, 1), {"id": "b2"}, eid="void-hit")
    hit["actor"]["stateDelta"] = {"game": {
        "damageDealtTargets": [{"target": {"name": "head"}, "damageAmount": 150, "occurrenceCount": 5}],
        "damageDealtSources": [{"source": {"name": "vandal"}, "damageAmount": 150, "occurrenceCount": 5}]}}
    out = _with(
        tmp_path,
        (300, ev("game-started-round", {"id": GAME}, {"id": "round-3", "state": {"sequenceNumber": 3}}, eid="start-3")),
        (330, hit),
        (340, ev("player-completed-plantBomb", pstate("a5", "tA", "attacker", 1, 1), {"id": "plantBomb"}, eid="void-plant")),
        (350, ev("player-completed-defuseBomb", pstate("b4", "tB", "defender", 1, 1), {"id": "defuseBomb"}, eid="void-defuse")))
    players = {p["player_id"]: p for p in out["game_player"]}
    assert players["a3"]["head_hits"] == 0
    assert players["a5"]["plants"] == 1  # only the one of round 1
    assert players["b4"]["defuses"] == 0
