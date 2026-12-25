"""Turn one GRID VALORANT series feed (+ optional ability supplement) into table rows.

Strategy (see docs/ARCHITECTURE.md §4):
  * Box scores and per-round stats come from each game's LAST full snapshot.
  * Event replay supplies what snapshots lack: kill timing/positions/weapons, first
    bloods, trades, economy at the end of freezetime, plants, ability casts.
  * A round is decided about 7 seconds before it ends (`team-won-round`). Players keep
    shooting, planting and casting in between; those plants and casts change nothing,
    so they are not counted.
  * Games rolled back with `series-!started-game` are discarded.

The function is pure (path in, rows out) so it can run in a worker process and be
unit-tested without a database.
"""
from __future__ import annotations

import statistics
from collections import Counter, defaultdict
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

from pipeline.feed import iso_duration_ms, iso_to_ms, ms_to_dt, stream_jsonl_zst
from pipeline.reference import SNIPERS, buy_type, primary_weapon

HIT_PARTS = ("head", "body", "leg")
# Finishing a KAY/O who is down during the ultimate is logged as 850 damage on top of the usual 150.
KAYO_DOWNED_HEALTH = 850
MAX_ROUND_DAMAGE = 900  # five full-health opponents with heavy shields are 750


@dataclass
class _RoundTimes:
    started: int | None = None
    live: int | None = None  # end of freezetime
    decided: int | None = None  # one team has won
    ended: int | None = None
    plant: tuple[int, float | None, float | None, str | None] | None = None  # (t, x, y, planter)
    defuser: str | None = None


@dataclass
class _GameAcc:
    id: str
    session: int
    snapshot: dict | None = None
    current_round: int = 0
    rounds: dict[int, _RoundTimes] = field(default_factory=lambda: defaultdict(_RoundTimes))
    # round -> player -> economy snapshot at end of freezetime
    econ: dict[int, dict[str, dict]] = field(default_factory=dict)
    kills: list[dict] = field(default_factory=list)
    casts: list[dict] = field(default_factory=list)
    # (round, player) -> hits per body part
    hits: dict[tuple[int, str], Counter] = field(default_factory=lambda: defaultdict(Counter))
    # (round, attacker, victim) -> (body part, damage source) of the latest hit
    last_hit: dict[tuple[int, str, str], tuple[str | None, str | None]] = field(default_factory=dict)
    # (round, victim) -> (attacker, damage) of every hit, in feed order
    taken: dict[tuple[int, str], list[tuple[str, int]]] = field(default_factory=lambda: defaultdict(list))


def _game_id_of(event: dict) -> str | None:
    games = (event.get("seriesStateDelta") or {}).get("games")
    if games:
        return games[0].get("id")
    return None


def _pos(state: dict | None) -> tuple[float | None, float | None]:
    p = ((state or {}).get("game") or {}).get("position") or {}
    return p.get("x"), p.get("y")


def _largest_part(entries: list[dict], key: str) -> str | None:
    best = max(entries, key=lambda x: x.get("damageAmount", 0), default=None)
    return None if best is None else (best.get(key) or {}).get("name")


def extract_series(feed_path: Path, supplement_path: Path | None = None, trade_window_ms: int = 5000) -> dict:
    games: dict[str, _GameAcc] = {}
    rolled_back: set[str] = set()
    session = 0
    series_format: str | None = None
    n_events = 0
    n_reversed = 0
    # Undo stack for GRID reversals ('!' events, e.g. round rewinds). Reversals do not reuse the
    # original event id; they arrive in exact reverse order, so we pop the most recent entry
    # with the same (type, actor id, target id).
    undo: list[tuple[tuple[str, str | None, str | None], Callable[[], None]]] = []

    def acc_for(gid: str | None) -> _GameAcc | None:
        if gid is None:
            return None
        if gid not in games:
            games[gid] = _GameAcc(id=gid, session=max(session, 1))
        return games[gid]

    for env in stream_jsonl_zst(feed_path):
        t = iso_to_ms(env["occurredAt"])
        for e in env["events"]:
            n_events += 1
            et = e["type"]
            actor, target = e.get("actor") or {}, e.get("target") or {}
            key = (et, actor.get("id"), target.get("id"))

            if et == "grid-started-feed":
                session += 1
                continue
            if et == "series-!started-game":
                rolled_back.add(target.get("id"))
                continue
            if "-!" in et:
                wanted = (et.replace("-!", "-", 1), key[1], key[2])
                for i in range(len(undo) - 1, -1, -1):
                    if undo[i][0] == wanted:
                        undo.pop(i)[1]()
                        n_reversed += 1
                        break
                continue

            state = e.get("seriesState")
            if e.get("includesFullState") and state:
                series_format = state.get("format") or series_format
                for g in state.get("games") or []:
                    acc_for(g["id"]).snapshot = g

            if et == "game-started-round":
                g = acc_for(actor.get("id"))
                rn = (target.get("state") or {}).get("sequenceNumber") or int(target["id"].split("-")[-1])
                prev_round, prev_times = g.current_round, g.rounds.get(rn)
                g.current_round = rn
                g.rounds[rn] = _RoundTimes(started=t)

                def _undo_start(g=g, rn=rn, prev_round=prev_round, prev_times=prev_times):
                    g.current_round = prev_round
                    if prev_times is None:
                        g.rounds.pop(rn, None)
                    else:
                        g.rounds[rn] = prev_times
                undo.append((key, _undo_start))
                continue
            if et == "round-ended-freezetime":
                g = acc_for(_game_id_of(e))
                if g is None or g.current_round == 0:
                    continue
                rn = g.current_round
                prev_live, prev_econ = g.rounds[rn].live, g.econ.get(rn)
                g.rounds[rn].live = t
                snap = next((x for x in (state or {}).get("games") or [] if x["id"] == g.id), None)
                if snap:
                    g.econ[rn] = {
                        p["id"]: {
                            "team_id": team["id"],
                            "side": team.get("side"),
                            "agent": (p.get("character") or {}).get("id") or None,
                            "loadout": p.get("loadoutValue"),
                            "money": p.get("money"),
                            "items": [i["id"] for i in (p.get("inventory") or {}).get("items") or []],
                        }
                        for team in snap.get("teams") or []
                        for p in team.get("players") or []
                    }

                def _undo_freeze(g=g, rn=rn, prev_live=prev_live, prev_econ=prev_econ):
                    g.rounds[rn].live = prev_live
                    if prev_econ is None:
                        g.econ.pop(rn, None)
                    else:
                        g.econ[rn] = prev_econ
                undo.append((key, _undo_freeze))
                continue
            if et == "game-ended-round":
                g = acc_for(actor.get("id"))
                rn = (target.get("state") or {}).get("sequenceNumber") or g.current_round
                prev_end = g.rounds[rn].ended
                g.rounds[rn].ended = t
                undo.append((key, lambda g=g, rn=rn, prev_end=prev_end: setattr(g.rounds[rn], "ended", prev_end)))
                continue

            g = acc_for(_game_id_of(e))
            if g is None:
                continue
            rn = g.current_round

            if et in ("player-completed-plantBomb", "team-completed-plantBomb"):
                # GRID logs a plant on the team when it does not know the player: no planter and no position then.
                x, y = _pos(actor.get("state"))
                prev_plant = g.rounds[rn].plant
                planter = actor.get("id") if et.startswith("player") else None
                g.rounds[rn].plant = (t, x, y, planter)
                undo.append((key, lambda g=g, rn=rn, prev=prev_plant: setattr(g.rounds[rn], "plant", prev)))
            elif et == "team-won-round":
                prev_decided = g.rounds[rn].decided
                g.rounds[rn].decided = t
                undo.append((key, lambda g=g, rn=rn, prev=prev_decided: setattr(g.rounds[rn], "decided", prev)))
            elif et == "player-completed-defuseBomb":
                prev_def = g.rounds[rn].defuser
                g.rounds[rn].defuser = actor.get("id")
                undo.append((key, lambda g=g, rn=rn, prev=prev_def: setattr(g.rounds[rn], "defuser", prev)))
            elif et == "player-damaged-player":
                gd = (actor.get("stateDelta") or {}).get("game") or {}
                targets = gd.get("damageDealtTargets") or []
                added = Counter()
                for part in targets:
                    name = (part.get("target") or {}).get("name")
                    if name in HIT_PARTS:
                        added[name] += part.get("occurrenceCount", 0)
                g.hits[rn, actor["id"]].update(added)
                g.taken[rn, target["id"]].append((actor["id"], sum(x.get("damageAmount", 0) for x in targets)))
                hit_key = (rn, actor["id"], target["id"])
                prev_hit = g.last_hit.get(hit_key)
                g.last_hit[hit_key] = (
                    _largest_part(targets, "target"),
                    _largest_part(gd.get("damageDealtSources") or [], "source"),
                )

                def _undo_damage(g=g, pid=actor["id"], added=added, hit_key=hit_key, prev_hit=prev_hit):
                    g.hits[hit_key[0], pid].subtract(added)
                    g.taken[hit_key[0], hit_key[2]].pop()
                    if prev_hit is None:
                        g.last_hit.pop(hit_key, None)
                    else:
                        g.last_hit[hit_key] = prev_hit
                undo.append((key, _undo_damage))
            elif et == "player-killed-player":
                ad = (actor.get("stateDelta") or {}).get("round") or {}
                weapons = list((ad.get("weaponKills") or {}).keys())
                part, source = g.last_hit.get((rn, actor["id"], target["id"]), (None, None))
                kx, ky = _pos(actor.get("state"))
                vx, vy = _pos(target.get("state"))
                kill = {
                    "id": e["id"], "round": rn, "t": t,
                    "killer": actor["id"], "victim": target["id"],
                    "killer_team": (actor.get("state") or {}).get("teamId"),
                    "victim_team": (target.get("state") or {}).get("teamId"),
                    "killer_side": (actor.get("state") or {}).get("side"),
                    "weapon": weapons[0] if weapons else source,
                    "headshot": None if part is None else part == "head",
                    "assisters": [a["playerId"] for a in ad.get("killAssistsReceivedFromPlayer") or []],
                    "kx": kx, "ky": ky, "vx": vx, "vy": vy,
                }
                g.kills.append(kill)
                undo.append((key, lambda g=g, k=kill: g.kills.remove(k)))
            elif et == "player-used-ability":
                x, y = _pos(actor.get("state"))
                cast = {
                    "id": e["id"], "round": rn, "t": t, "player": actor["id"],
                    "team": (actor.get("state") or {}).get("teamId"),
                    "side": (actor.get("state") or {}).get("side"),
                    "ability": target.get("id"), "x": x, "y": y,
                }
                g.casts.append(cast)
                undo.append((key, lambda g=g, c=cast: g.casts.remove(c)))

    supplement = _read_supplement(supplement_path) if supplement_path else None
    out: dict = {
        "series": {"format": series_format, "sessions": max(session, 1), "events": n_events,
                   "reversed_events": n_reversed,
                   "rolled_back": sorted(x for x in rolled_back if x),
                   "low_rate_positions": supplement["low_rate"] if supplement else None},
        "game": [], "game_team": [], "game_player": [], "round": [], "round_player": [],
        "kill": [], "ability_cast": [],
    }
    for gid, g in games.items():
        if gid in rolled_back or g.snapshot is None:
            continue
        _emit_game(g, out, trade_window_ms, supplement)
    return out


# ───────────────────────── supplement ─────────────────────────
def _read_supplement(path: Path) -> dict:
    by_event: dict[str, dict] = {}
    extra: list[dict] = []
    gaps: list[int] = []
    for c in stream_jsonl_zst(path):
        fb, fa = c.get("frame_before"), c.get("frame_after")
        if fb and fa:
            gaps.append(fa["offset_ms"] - fb["offset_ms"])
        if c.get("in_grid") and c.get("grid_event_id"):
            by_event[c["grid_event_id"]] = c
        else:
            extra.append(c)
    return {"by_event": by_event, "extra": extra,
            "low_rate": (statistics.median(gaps) > 600) if gaps else None}


def _supplement_position(c: dict) -> tuple[tuple | None, tuple | None]:
    """Best (position, view) for a supplement cast, following its quality rules."""
    q = c.get("quality")
    if q == "gap_exceeded":
        frames = [f for f in (c.get("frame_before"), c.get("frame_after")) if f]
        f = min(frames, key=lambda fr: abs(fr["offset_ms"]), default=None)
        if not f:
            return None, None
        p, v = f.get("position") or {}, f.get("view") or {}
    else:
        ip = c.get("interpolated")
        if not ip:
            return None, None
        p, v = ip.get("position") or {}, ip.get("view") or {}
    pos = (p.get("x"), p.get("y"), p.get("z")) if p else None
    view = (v.get("x"), v.get("y"), v.get("z")) if v else None
    return pos, view


# ───────────────────────── per-game emission ─────────────────────────
def _downed_damage(taken: list[tuple[str, int]]) -> Counter:
    """Attacker -> damage dealt to a KAY/O who was already down: the last 850 points taken in the round."""
    extra: Counter = Counter()
    left = KAYO_DOWNED_HEALTH if sum(d for _, d in taken) >= MAX_ROUND_DAMAGE else 0
    for attacker, damage in reversed(taken):
        extra[attacker] += min(left, damage)
        left -= min(left, damage)
    return extra


def _pistol_rounds(round_segs: list[dict]) -> set[int]:
    """The first round played and the first one after the teams change sides.

    Counting to 13 would be wrong when a replayed round is in the feed twice.
    """
    attackers = [next((t["id"] for t in s.get("teams") or [] if t.get("side") == "attacker"), None) for s in round_segs]
    first = [s["sequenceNumber"] for s in round_segs[:1]]
    second = [s["sequenceNumber"] for s, a in zip(round_segs, attackers, strict=True) if a != attackers[0]][:1]
    return {*first, *second}


def _emit_game(g: _GameAcc, out: dict, trade_window_ms: int, supplement: dict | None) -> None:
    snap = g.snapshot
    bounds = (snap.get("map") or {}).get("bounds") or {}
    all_round_segs = sorted(
        (s for s in snap.get("segments") or [] if s.get("type") == "round"),
        key=lambda s: s["sequenceNumber"],
    )
    # Void rounds (no winner: remade after a technical stop) are excluded from every table.
    round_segs = [s for s in all_round_segs if any(t.get("won") for t in s.get("teams") or [])]
    void_rounds = {s["sequenceNumber"] for s in all_round_segs} - {s["sequenceNumber"] for s in round_segs}
    pistol_rounds = _pistol_rounds(round_segs)
    for rt in g.rounds.values():
        if rt.plant and rt.decided is not None and rt.plant[0] > rt.decided:
            rt.plant = None
    g.kills = [k for k in g.kills if k["round"] not in void_rounds]
    g.casts = [c for c in g.casts if c["round"] not in void_rounds]
    teams = snap.get("teams") or []
    # Some snapshots carry an empty character id (e.g. inactive/substitute slots): normalise to None.
    player_agent = {p["id"]: (p.get("character") or {}).get("id") or None
                    for t in teams for p in t.get("players") or []}
    player_team = {p["id"]: t["id"] for t in teams for p in t.get("players") or []}

    # ---- kills: first bloods and trades ----
    kills_by_round: dict[int, list[dict]] = defaultdict(list)
    for k in sorted(g.kills, key=lambda k: k["t"]):
        kills_by_round[k["round"]].append(k)
    for rn, ks in kills_by_round.items():
        decided = g.rounds[rn].decided if rn in g.rounds else None
        for i, k in enumerate(ks):
            k["first"] = i == 0 and (decided is None or k["t"] <= decided)
            k["traded"] = False
            k["is_trade"] = False
        for i, k in enumerate(ks):
            # k's victim is traded if a teammate of the victim kills k's killer within the window.
            for later in ks[i + 1:]:
                if later["t"] - k["t"] > trade_window_ms:
                    break
                if later["victim"] == k["killer"] and later["killer_team"] == k["victim_team"]:
                    k["traded"] = True
                    later["is_trade"] = True
                    break

    # ---- rounds ----
    pistols_won: Counter = Counter()
    pistols_played: Counter = Counter()
    side_rounds: dict[str, Counter] = defaultdict(Counter)
    starting_side: dict[str, str] = {}
    first_kills_team: Counter = Counter()
    plants_team: Counter = Counter()
    rp_rows: dict[str, list[dict]] = defaultdict(list)  # player -> round rows
    extra_damage: Counter = Counter()  # player -> damage on downed KAY/Os, not counted

    for i, seg in enumerate(round_segs):
        rn = seg["sequenceNumber"]
        rt = g.rounds.get(rn) or _RoundTimes()
        seg_teams = seg.get("teams") or []
        winner = next((t for t in seg_teams if t.get("won")), None)
        atk = next((t for t in seg_teams if t.get("side") == "attacker"), None)
        dfn = next((t for t in seg_teams if t.get("side") == "defender"), None)
        econ = g.econ.get(rn, {})

        def team_loadout(team: dict | None, econ: dict = econ) -> int | None:
            if not team:
                return None
            vals = [v["loadout"] for v in econ.values() if v["team_id"] == team["id"] and v["loadout"] is not None]
            return sum(vals) if vals else None

        rks = kills_by_round.get(rn, [])
        fk = rks[0] if rks and rks[0]["first"] else None
        plant = rt.plant
        is_pistol = rn in pistol_rounds
        for t in seg_teams:
            if i == 0:
                starting_side[t["id"]] = t.get("side")
            side_rounds[t["id"]][f'{t.get("side")}_played'] += 1
            if t.get("won"):
                side_rounds[t["id"]][f'{t.get("side")}_won'] += 1
            if is_pistol:
                pistols_played[t["id"]] += 1
                pistols_won[t["id"]] += int(bool(t.get("won")))
        if fk:
            first_kills_team[fk["killer_team"]] += 1
        if plant and atk:
            plants_team[atk["id"]] += 1

        atk_lo, def_lo = team_loadout(atk), team_loadout(dfn)
        out["round"].append({
            "game_id": g.id, "round_number": rn,
            "winner_team_id": winner["id"] if winner else None,
            "win_type": (winner or {}).get("winType") or None,
            "attacker_team_id": atk["id"] if atk else None,
            "defender_team_id": dfn["id"] if dfn else None,
            "started_at": ms_to_dt(rt.started) or (ms_to_dt(iso_to_ms(seg["startedAt"])) if seg.get("startedAt") else None),
            "live_at": ms_to_dt(rt.live),
            "duration_ms": iso_duration_ms(seg.get("duration")),
            "atk_loadout": atk_lo, "def_loadout": def_lo,
            "decided_ms": (rt.decided - rt.live) if rt.decided and rt.live else None,
            "atk_buy": buy_type(atk_lo, is_pistol), "def_buy": buy_type(def_lo, is_pistol),
            "first_kill_player_id": fk["killer"] if fk else None,
            "first_death_player_id": fk["victim"] if fk else None,
            "first_kill_team_id": fk["killer_team"] if fk else None,
            "first_kill_ms": (fk["t"] - rt.live) if fk and rt.live else None,
            "planted": plant is not None,
            "plant_ms": (plant[0] - rt.live) if plant and rt.live else None,
            "plant_x": plant[1] if plant else None, "plant_y": plant[2] if plant else None,
            "planter_id": plant[3] if plant else None,
            "site": None,
        })

        # ---- round players ----
        deaths_traded = {k["victim"] for k in rks if k["traded"]}
        for t in seg_teams:
            downed: Counter = Counter()
            for p, tid in player_team.items():
                if tid != t["id"] and player_agent.get(p) == "kay/o":
                    downed += _downed_damage(g.taken.get((rn, p), []))
            for p in t.get("players") or []:
                if p.get("participationStatus", "active") != "active":
                    continue  # substitutes listed on the roster but not playing this round
                pid = p["id"]
                e = econ.get(pid, {})
                items = e.get("items") or []
                kills, deaths = p.get("kills", 0), p.get("deaths", 0)
                assists = p.get("killAssistsGiven", 0)
                survived = deaths == 0
                traded = pid in deaths_traded
                damage = p.get("damageDealt", 0) - downed[pid]
                extra_damage[pid] += downed[pid]
                row = {
                    "game_id": g.id, "round_number": rn, "player_id": pid, "team_id": t["id"],
                    "side": t.get("side"), "agent_id": e.get("agent") or player_agent.get(pid),
                    "loadout": e.get("loadout"), "money": e.get("money"),
                    "primary_weapon": primary_weapon(items), "has_operator": "operator" in items,
                    "kills": kills, "deaths": deaths, "assists": assists,
                    "damage": damage, "survived": survived, "traded": traded,
                    "kast": kills > 0 or assists > 0 or survived or traded,
                }
                out["round_player"].append(row)
                rp_rows[pid].append(row)

    # ---- kills rows ----
    for k in g.kills:
        rt = g.rounds.get(k["round"]) or _RoundTimes()
        out["kill"].append({
            "id": k["id"], "game_id": g.id, "round_number": k["round"], "occurred_at": ms_to_dt(k["t"]),
            "t_ms": (k["t"] - rt.live) if rt.live else None,
            "killer_id": k["killer"], "victim_id": k["victim"],
            "killer_team_id": k["killer_team"], "victim_team_id": k["victim_team"],
            "killer_side": k["killer_side"], "weapon": k["weapon"], "is_first_kill": k.get("first", False),
            "headshot": k["headshot"], "traded": k.get("traded", False), "is_trade": k.get("is_trade", False),
            "after_plant": bool(rt.plant and k["t"] > rt.plant[0]),
            "killer_x": k["kx"], "killer_y": k["ky"], "victim_x": k["vx"], "victim_y": k["vy"],
        })

    # ---- ability casts (GRID + supplement-only casts) ----
    def phase_of(rn: int, t: int) -> tuple[str, int | None]:
        rt = g.rounds.get(rn)
        if rt is None:
            return "between", None
        t_ms = (t - rt.live) if rt.live else None
        over = rt.decided or rt.ended
        if over is not None and t > over:
            return "between", t_ms
        if rt.live is None or t < rt.live:
            return "buy", t_ms
        if rt.plant and t >= rt.plant[0]:
            return "post_plant", t_ms
        return "live", t_ms

    sup_by_event = supplement["by_event"] if supplement else {}
    casts_per_player: Counter = Counter()
    for c in g.casts:
        sup = sup_by_event.get(c["id"])
        pos, view = _supplement_position(sup) if sup else (None, None)
        phase, t_ms = phase_of(c["round"], c["t"])
        # Traps moved around and Neon's sprint in the buy phase are not utility use, so a player's
        # cast count starts when the barriers drop and stops when the round is decided.
        casts_per_player[c["player"]] += phase in ("live", "post_plant")
        out["ability_cast"].append({
            "id": c["id"], "game_id": g.id, "round_number": c["round"] or None, "occurred_at": ms_to_dt(c["t"]),
            "t_ms": t_ms, "phase": phase, "player_id": c["player"], "team_id": c["team"], "side": c["side"],
            "agent_id": player_agent.get(c["player"]), "ability": c["ability"],
            "slot": sup.get("slot") if sup else None, "in_grid": True,
            "x": pos[0] if pos else c["x"], "y": pos[1] if pos else c["y"], "z": pos[2] if pos else None,
            "view_x": view[0] if view else None, "view_y": view[1] if view else None,
            "view_z": view[2] if view else None,
            "pos_source": "supplement" if pos else ("grid" if c["x"] is not None else None),
            "pos_quality": sup.get("quality") if sup else None,
        })
    if supplement:
        starts = sorted((rn, rt.started) for rn, rt in g.rounds.items() if rt.started is not None)
        for i, c in enumerate(x for x in supplement["extra"] if x.get("game_id") == g.id):
            t = iso_to_ms(c["occurred_at"])
            rn = max((r for r, s in starts if s <= t), default=None)
            if rn is None or rn in void_rounds:
                continue
            econ = g.econ.get(rn, {}).get(c["player_id"], {})
            pos, view = _supplement_position(c)
            phase, t_ms = phase_of(rn, t)
            out["ability_cast"].append({
                "id": f"supp:{g.id}:{i}", "game_id": g.id, "round_number": rn, "occurred_at": ms_to_dt(t),
                "t_ms": t_ms, "phase": phase, "player_id": c["player_id"],
                "team_id": econ.get("team_id") or player_team.get(c["player_id"]),
                "side": econ.get("side"), "agent_id": player_agent.get(c["player_id"]),
                "ability": c.get("ability") or "unknown", "slot": c.get("slot"), "in_grid": False,
                "x": pos[0] if pos else None, "y": pos[1] if pos else None, "z": pos[2] if pos else None,
                "view_x": view[0] if view else None, "view_y": view[1] if view else None,
                "view_z": view[2] if view else None,
                "pos_source": "supplement" if pos else None, "pos_quality": c.get("quality"),
            })

    # ---- game players ----
    kill_stats: dict[str, Counter] = defaultdict(Counter)
    for k in g.kills:
        ks = kill_stats[k["killer"]]
        vs = kill_stats[k["victim"]]
        if k.get("first"):
            ks["fk"] += 1
            vs["fd"] += 1
        if k["headshot"]:
            ks["hs"] += 1
        if k.get("is_trade"):
            ks["trade_kills"] += 1
        if k.get("traded"):
            vs["traded_deaths"] += 1
        if k["weapon"] in SNIPERS:
            ks[f'{k["weapon"]}_kills'] += 1
    kept = [rt for rn, rt in g.rounds.items() if rn not in void_rounds]
    plants_by = Counter(rt.plant[3] for rt in kept if rt.plant and rt.plant[3])
    defuses_by = Counter(rt.defuser for rt in kept if rt.defuser)
    hits_by: dict[str, Counter] = defaultdict(Counter)
    for (rn, pid), hits in g.hits.items():
        if rn not in void_rounds:
            hits_by[pid].update(hits)

    def played(p: dict) -> bool:
        return p["id"] in rp_rows or p.get("participationStatus", "active") == "active"

    # GRID's game-level counters still include void rounds when the feed sent no reversal
    # events for them, so in those games totals are rebuilt from the kept round segments.
    void_weapon_kills: dict[str, Counter] = defaultdict(Counter)
    if void_rounds:
        for k in g.kills:
            void_weapon_kills[k["killer"]][k["weapon"]] += 1

    def totals(p: dict) -> dict:
        if not void_rounds:
            return {"kills": p.get("kills", 0), "deaths": p.get("deaths", 0),
                    "assists": p.get("killAssistsGiven", 0),
                    "damage": p.get("damageDealt", 0) - extra_damage[p["id"]],
                    "weapon_kills": p.get("weaponKills") or {}}
        rows = rp_rows.get(p["id"], [])
        return {"kills": sum(r["kills"] for r in rows), "deaths": sum(r["deaths"] for r in rows),
                "assists": sum(r["assists"] for r in rows), "damage": sum(r["damage"] or 0 for r in rows),
                "weapon_kills": dict(void_weapon_kills[p["id"]])}

    for team in teams:
        team_players = [p for p in team.get("players") or [] if played(p)]
        comp = sorted(a for a in (player_agent.get(p["id"]) for p in team_players) if a)
        opp = next((t["id"] for t in teams if t["id"] != team["id"]), None)
        sr = side_rounds[team["id"]]
        p_totals = {p["id"]: totals(p) for p in team_players}
        team_kills = sum(t["kills"] for t in p_totals.values()) if void_rounds else team.get("kills", 0)
        team_deaths = sum(t["deaths"] for t in p_totals.values()) if void_rounds else team.get("deaths", 0)
        out["game_team"].append({
            "game_id": g.id, "team_id": team["id"], "opponent_id": opp, "won": bool(team.get("won")),
            "score": team.get("score", 0), "starting_side": starting_side.get(team["id"]),
            "atk_rounds_won": sr["attacker_won"], "atk_rounds_played": sr["attacker_played"],
            "def_rounds_won": sr["defender_won"], "def_rounds_played": sr["defender_played"],
            "pistols_won": pistols_won[team["id"]], "pistols_played": pistols_played[team["id"]],
            "kills": team_kills, "deaths": team_deaths,
            "first_kills": first_kills_team[team["id"]], "plants": plants_team[team["id"]],
            "composition": comp,
        })
        for p in team_players:
            pid = p["id"]
            rows = rp_rows.get(pid, [])
            ks = kill_stats[pid]
            per_round_kills = Counter(r["kills"] for r in rows)
            hits = hits_by[pid]
            tot = p_totals[pid]
            out["game_player"].append({
                "game_id": g.id, "player_id": pid, "team_id": team["id"], "agent_id": player_agent.get(pid),
                "rounds": len(rows), "kills": tot["kills"], "deaths": tot["deaths"],
                "assists": tot["assists"], "damage": tot["damage"],
                # No per-round field exists for damage taken; in void-round games it includes the void round.
                "damage_taken": p.get("damageTaken", 0),
                "first_kills": ks["fk"], "first_deaths": ks["fd"],
                "kast_rounds": sum(1 for r in rows if r["kast"]),
                "traded_deaths": ks["traded_deaths"], "trade_kills": ks["trade_kills"],
                "hs_kills": ks["hs"], "head_hits": hits["head"], "body_hits": hits["body"], "leg_hits": hits["leg"],
                "multikills_2": per_round_kills[2], "multikills_3": per_round_kills[3],
                "multikills_4": per_round_kills[4], "multikills_5": sum(v for k, v in per_round_kills.items() if k >= 5),
                "operator_kills": ks["operator_kills"],
                "operator_rounds": sum(1 for r in rows if r["has_operator"]),
                "plants": plants_by[pid], "defuses": defuses_by[pid], "casts": casts_per_player[pid],
                "weapon_kills": tot["weapon_kills"],
            })

    out["game"].append({
        "id": g.id, "session": g.session,
        "duration_s": (iso_duration_ms(snap.get("duration")) or 0) // 1000 or None,
        "rounds_played": len(round_segs),
        "map_min_x": (bounds.get("min") or {}).get("x"), "map_min_y": (bounds.get("min") or {}).get("y"),
        "map_max_x": (bounds.get("max") or {}).get("x"), "map_max_y": (bounds.get("max") or {}).get("y"),
    })
