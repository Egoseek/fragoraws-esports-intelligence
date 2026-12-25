"""Builds a tiny SYNTHETIC feed in the GRID envelope format for tests.

No licensed GRID data is used or reproduced: every id, name and number below is
invented. Only the field layout mirrors the format documented in docs/DATA_SCHEMA.md.
"""
from __future__ import annotations

import json
from compression import zstd
from datetime import UTC, datetime, timedelta
from pathlib import Path

GAME = "g-synthetic-1"
T0 = datetime(2030, 1, 1, 12, 0, 0, tzinfo=UTC)
TEAM_A, TEAM_B = "tA", "tB"
A = ["a1", "a2", "a3", "a4", "a5"]
B = ["b1", "b2", "b3", "b4", "b5"]
AGENTS = {"a1": "jett", "a2": "omen", "a3": "sova", "a4": "killjoy", "a5": "kay/o",
          "b1": "raze", "b2": "viper", "b3": "fade", "b4": "cypher", "b5": ""}  # b5: empty agent id


def ts(sec: float) -> str:
    return (T0 + timedelta(seconds=sec)).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def player_state(pid: str, team_items: dict[str, list[str]], loadout: int) -> dict:
    return {"id": pid, "name": pid.upper(), "participationStatus": "active",
            "character": {"id": AGENTS[pid], "name": AGENTS[pid]},
            "loadoutValue": loadout, "money": 1000,
            "inventory": {"items": [{"id": i} for i in team_items.get(pid, ["classic"])]}}


def game_snapshot(round_segments: list[dict], items: dict[str, list[str]], loadout: int, final: bool = False) -> dict:
    def team(tid, side, pids, won, score, kills):
        return {"id": tid, "name": tid, "side": side, "won": won, "score": score, "kills": kills, "deaths": 0,
                "players": [
                    {**player_state(p, items, loadout),
                     "kills": 1 if p in ("a1", "b1", "b2") else 0, "deaths": 1 if p in ("b1", "a1", "a5") else 0,
                     "killAssistsGiven": 0, "damageDealt": {"a1": 150, "b1": 1000, "b2": 150}.get(p, 0), "damageTaken": 0,
                     "weaponKills": {"vandal": 1} if p in ("a1", "b1", "b2") else {}}
                    for p in pids
                ] + ([{"id": "b6", "name": "SUB", "participationStatus": "inactive", "character": {"id": ""}}]
                     if tid == TEAM_B else [])}

    return {"id": GAME, "map": {"name": "ascent", "bounds": {"min": {"x": 0, "y": 0}, "max": {"x": 100, "y": 100}}},
            "duration": "PT20M0.5S" if final else None,
            "teams": [team(TEAM_A, "attacker", A, final, 2 if final else 0, 1),
                      team(TEAM_B, "defender", B, False, 0, 1)],
            "segments": round_segments}


def second_half_segment() -> dict:
    """Round 4: the teams have changed sides, B plants, A defuses, and b1 finishes the downed KAY/O (a5)."""
    def seg_players(pids):
        return [{"id": p, "participationStatus": "active", "kills": int(p == "b1"), "deaths": int(p == "a5"),
                 "killAssistsGiven": 0, "damageDealt": 1000 if p == "b1" else 0, "alive": p != "a5"} for p in pids]

    return {"id": "round-4", "type": "round", "sequenceNumber": 4, "startedAt": ts(400), "duration": "PT1M30S",
            "teams": [{"id": TEAM_A, "side": "defender", "won": True, "winType": "bombDefused", "players": seg_players(A)},
                      {"id": TEAM_B, "side": "attacker", "won": False, "winType": "", "players": seg_players(B)}]}


def round_segment(n: int) -> dict:
    def seg_players(pids):
        rows = []
        for p in pids:
            kills = 1 if (n == 1 and p in ("a1", "b2")) else 0
            deaths = 1 if (n == 1 and p in ("b1", "a1")) else 0
            assists = 1 if (n == 1 and p == "a2") else 0
            rows.append({"id": p, "participationStatus": "active", "kills": kills, "deaths": deaths,
                         "killAssistsGiven": assists, "damageDealt": 150 * kills, "alive": deaths == 0})
        return rows

    return {"id": f"round-{n}", "type": "round", "sequenceNumber": n, "startedAt": ts(100 * n),
            "duration": "PT1M40S",
            "teams": [{"id": TEAM_A, "side": "attacker", "won": True, "winType": "bombExploded" if n == 1 else "opponentEliminated",
                       "players": seg_players(A)},
                      {"id": TEAM_B, "side": "defender", "won": False, "winType": "", "players": seg_players(B)}]}


def ev(etype: str, actor: dict, target: dict, sstate=None, full=False, game_in_delta=True, eid=None) -> dict:
    a_type, action, t_type = etype.split("-")
    return {"id": eid or f"e-{etype}-{actor.get('id')}-{target.get('id')}", "type": etype,
            "actor": {"type": a_type, **actor}, "action": action, "target": {"type": t_type, **target},
            "seriesState": sstate, "seriesStateDelta": {"id": "s1", "games": [{"id": GAME}]} if game_in_delta else {},
            "includesFullState": full}


def pstate(pid: str, team: str, side: str, x: float, y: float) -> dict:
    return {"id": pid, "state": {"id": pid, "teamId": team, "side": side, "game": {"position": {"x": x, "y": y}}}}


def build(path: Path, with_void_round: bool = True) -> Path:
    op_items = {"a4": ["classic", "operator"], "a1": ["classic", "vandal"]}
    events: list[tuple[float, dict]] = []
    events.append((0, ev("grid-started-feed", {"id": "GRID"}, {"id": "feed1"}, full=True, game_in_delta=False)))
    events.append((1, ev("series-started-game", {"id": "s1"}, {"id": GAME},
                         sstate={"format": "best-of-1", "games": [game_snapshot([], op_items, 0)]}, full=True)))
    for n in (1, 2):
        base = 100 * n
        events.append((base, ev("game-started-round", {"id": GAME}, {"id": f"round-{n}", "state": {"sequenceNumber": n}},
                                eid=f"start-{n}")))
        events.append((base + 1, ev("player-used-ability", pstate("a2", TEAM_A, "attacker", 10, 10),
                                    {"id": "dark-cover"}, eid=f"cast-buy-{n}")))
        events.append((base + 30, ev("round-ended-freezetime", {"id": f"round-{n}"}, {"id": f"freezetime-{n}"},
                                     sstate={"games": [game_snapshot([], op_items, 4000 if n == 2 else 800)]},
                                     full=True, eid=f"freeze-{n}")))
        if n == 1:
            events.append((base + 35, ev("player-used-ability", pstate("a3", TEAM_A, "attacker", 20, 20),
                                         {"id": "recon-bolt"}, eid="cast-live")))
            dmg = ev("player-damaged-player", pstate("a1", TEAM_A, "attacker", 30, 30), {"id": "b1"}, eid="dmg-1")
            dmg["actor"]["stateDelta"] = {"game": {
                "damageDealtTargets": [{"target": {"name": "head"}, "damageAmount": 150, "occurrenceCount": 1}],
                "damageDealtSources": [{"source": {"name": "vandal"}, "damageAmount": 150, "occurrenceCount": 1}]}}
            events.append((base + 40, dmg))
            k1 = ev("player-killed-player", pstate("a1", TEAM_A, "attacker", 30, 30),
                    pstate("b1", TEAM_B, "defender", 40, 40), eid="kill-1")
            k1["actor"]["stateDelta"] = {"round": {"weaponKills": {"vandal": 1},
                                                   "killAssistsReceivedFromPlayer": [{"playerId": "a2"}]}}
            events.append((base + 40, k1))
            k2 = ev("player-killed-player", pstate("b2", TEAM_B, "defender", 45, 45),
                    pstate("a1", TEAM_A, "attacker", 31, 31), eid="kill-2")
            k2["actor"]["stateDelta"] = {"round": {"weaponKills": {"vandal": 1}}}
            events.append((base + 42, k2))  # 2 s later: trades b1's death
            events.append((base + 60, ev("player-completed-plantBomb", pstate("a5", TEAM_A, "attacker", 70, 80),
                                         {"id": "plantBomb"}, eid="plant-1")))
            events.append((base + 65, ev("player-used-ability", pstate("a2", TEAM_A, "attacker", 70, 70),
                                         {"id": "paranoia"}, eid="cast-post")))
        if n == 2:
            # Round rewind: a kill and the end of freezetime are reversed, then the round replays.
            k = ev("player-killed-player", pstate("b3", TEAM_B, "defender", 50, 50),
                   pstate("a3", TEAM_A, "attacker", 55, 55), eid="kill-rewound")
            k["actor"]["stateDelta"] = {"round": {"weaponKills": {"phantom": 1}}}
            events.append((base + 40, k))
            events.append((base + 41, ev("player-used-ability", pstate("b2", TEAM_B, "defender", 5, 5),
                                         {"id": "toxic-screen"}, eid="cast-rewound")))
            events.append((base + 45, ev("player-!used-ability", pstate("b2", TEAM_B, "defender", 5, 5),
                                         {"id": "toxic-screen"}, eid="rev-cast")))
            events.append((base + 45, ev("player-!killed-player", pstate("b3", TEAM_B, "defender", 50, 50),
                                         pstate("a3", TEAM_A, "attacker", 55, 55), eid="rev-kill")))
            events.append((base + 45, ev("round-!ended-freezetime", {"id": f"round-{n}"},
                                         {"id": f"freezetime-{n}"}, eid="rev-freeze")))
            events.append((base + 50, ev("round-ended-freezetime", {"id": f"round-{n}"}, {"id": f"freezetime-{n}"},
                                         sstate={"games": [game_snapshot([], op_items, 4000)]},
                                         full=True, eid="freeze-2-replay")))
        events.append((base + 83, ev("team-won-round", {"id": TEAM_A}, {"id": f"round-{n}"}, eid=f"won-{n}")))
        if n == 2:  # the round is already won: neither counts
            events.append((base + 87, ev("player-completed-plantBomb", pstate("a5", TEAM_A, "attacker", 70, 80),
                                         {"id": "plantBomb"}, eid="plant-late")))
            events.append((base + 88, ev("player-used-ability", pstate("a2", TEAM_A, "attacker", 70, 70),
                                         {"id": "paranoia"}, eid="cast-late")))
        events.append((base + 90, ev("game-ended-round", {"id": GAME}, {"id": f"round-{n}", "state": {"sequenceNumber": n}},
                                     eid=f"end-{n}")))
    # Round 4, after the teams changed sides. GRID logs this plant on the team, without a player.
    events.append((400, ev("game-started-round", {"id": GAME}, {"id": "round-4", "state": {"sequenceNumber": 4}}, eid="start-4")))
    events.append((430, ev("round-ended-freezetime", {"id": "round-4"}, {"id": "freezetime-4"},
                           sstate={"games": [game_snapshot([], op_items, 800)]}, full=True, eid="freeze-4")))
    for sec, amount in ((440, 150), (444, 850)):  # b1 downs the KAY/O, then finishes him
        hit = ev("player-damaged-player", pstate("b1", TEAM_B, "attacker", 60, 60), {"id": "a5"}, eid=f"dmg-{sec}")
        hit["actor"]["stateDelta"] = {"game": {
            "damageDealtTargets": [{"target": {"name": "body"}, "damageAmount": amount, "occurrenceCount": 1}],
            "damageDealtSources": [{"source": {"name": "vandal"}, "damageAmount": amount, "occurrenceCount": 1}]}}
        events.append((sec, hit))
    k4 = ev("player-killed-player", pstate("b1", TEAM_B, "attacker", 60, 60), pstate("a5", TEAM_A, "defender", 61, 61), eid="kill-4")
    k4["actor"]["stateDelta"] = {"round": {"weaponKills": {"vandal": 1}}}
    events.append((445, k4))
    events.append((450, ev("team-completed-plantBomb", {"id": TEAM_B, "state": {"id": TEAM_B, "side": "attacker"}},
                           {"id": "plantBomb"}, eid="plant-team")))
    events.append((475, ev("player-completed-defuseBomb", pstate("a4", TEAM_A, "defender", 70, 80), {"id": "defuseBomb"}, eid="defuse-4")))
    events.append((475, ev("team-won-round", {"id": TEAM_A}, {"id": "round-4"}, eid="won-4")))
    events.append((482, ev("game-ended-round", {"id": GAME}, {"id": "round-4", "state": {"sequenceNumber": 4}}, eid="end-4")))

    void = round_segment(3)
    for t in void["teams"]:
        t["won"] = False  # remade round: no winner
    # The void round had a kill by a3 that the game-level counters still include
    # (as in remade rounds where no reversal events were sent).
    next(p for p in void["teams"][0]["players"] if p["id"] == "a3")["kills"] = 1
    segments = [round_segment(1), round_segment(2), *([void] if with_void_round else []), second_half_segment()]
    final = game_snapshot(segments, op_items, 4000, final=True)
    if with_void_round:
        a3 = next(p for p in final["teams"][0]["players"] if p["id"] == "a3")
        a3.update(kills=1, damageDealt=140, weaponKills={"phantom": 1})
    events.append((500, ev("series-ended-game", {"id": "s1"}, {"id": GAME},
                           sstate={"format": "best-of-1", "games": [final]}, full=True, eid="end-game")))
    # A rolled-back game must be dropped entirely
    events.append((501, ev("series-started-game", {"id": "s1"}, {"id": "g-abandoned"},
                           sstate={"games": [{**final, "id": "g-abandoned"}]}, full=True, eid="abandon-start")))
    events.append((502, ev("series-!started-game", {"id": "s1"}, {"id": "g-abandoned"}, eid="abandon-undo")))

    with zstd.open(path, "wt", encoding="utf-8") as f:
        for i, (sec, e) in enumerate(events, 1):
            f.write(json.dumps({"id": f"env-{i}", "occurredAt": ts(sec), "seriesId": "s1",
                                "sequenceNumber": i, "events": [e]}) + "\n")
    return path
