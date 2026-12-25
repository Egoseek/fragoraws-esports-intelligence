"""Operator profiler.

"Operator round" = the player held an Operator at the end of freezetime (inventory snapshot),
bought that round or kept from the round before. Kills with the Operator come from kill events;
kills per Operator round leave out kills with a rifle picked up later in the round.
Deaths in Operator rounds are an upper bound for Operator losses: the feed has no per-death
inventory, so a player may have dropped or swapped the weapon before dying.
See docs/METHODOLOGY.md.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.errors import NotFound
from app.scope import Scope, peer_scope
from app.services.common import latest_teams
from app.sql import one, ratio, rows

RP_FROM = """
    FROM round_player rp
    JOIN round r  ON r.game_id = rp.game_id AND r.round_number = rp.round_number
    JOIN game g   ON g.id = rp.game_id
    JOIN series s ON s.id = g.series_id
"""
KILL_FROM = """
    FROM kill k JOIN game g ON g.id = k.game_id JOIN series s ON s.id = g.series_id
"""
# Adds the killer's round row, to tell kills with a carried Operator from kills with a picked-up one.
HELD_JOIN = """
    LEFT JOIN round_player held ON held.game_id = k.game_id AND held.round_number = k.round_number
         AND held.player_id = k.killer_id
"""


def _op_block(r: dict) -> dict:
    return {
        "rounds": r["rounds"], "op_rounds": r["op_rounds"],
        "op_round_share": ratio(r["op_rounds"], r["rounds"]),
        "op_kills": r["op_kills"], "op_first_kills": r["op_first_kills"],
        "op_kills_per_op_round": ratio(r["op_held_kills"], r["op_rounds"], 3),
        "op_round_kd": ratio(r["op_round_kills"], r["op_round_deaths"], 2),
        "op_round_win_rate": ratio(r["op_rounds_won"], r["op_rounds"]),
        "op_round_deaths": r["op_round_deaths"],
        "op_round_survival": ratio(r["op_rounds"] - r["op_round_deaths_rounds"], r["op_rounds"]),
    }


OP_AGG = """
    count(*) AS rounds,
    sum(rp.has_operator::int) AS op_rounds,
    sum(CASE WHEN rp.has_operator THEN rp.kills ELSE 0 END) AS op_round_kills,
    sum(CASE WHEN rp.has_operator THEN rp.deaths ELSE 0 END) AS op_round_deaths,
    sum(CASE WHEN rp.has_operator AND rp.deaths > 0 THEN 1 ELSE 0 END) AS op_round_deaths_rounds,
    sum(CASE WHEN rp.has_operator AND r.winner_team_id = rp.team_id THEN 1 ELSE 0 END) AS op_rounds_won
"""


def _op_kills(db: Session, where: str, p: dict, group: str) -> dict:
    res = rows(db, f"""
        SELECT {group} AS key, count(*) AS op_kills, sum(k.is_first_kill::int) AS op_first_kills,
               count(*) FILTER (WHERE held.has_operator) AS op_held_kills
        {KILL_FROM} {HELD_JOIN} WHERE {where} AND k.weapon = 'operator' GROUP BY {group}""", p)
    return {r["key"]: r for r in res}


NO_KILLS = {"op_kills": 0, "op_first_kills": 0, "op_held_kills": 0}


def _group(rs: list[dict], key: str) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {}
    for r in rs:
        out.setdefault(r[key], []).append(r)
    return out


def leaderboard(db: Session, scope: Scope, team: str | None = None, min_op_rounds: int = 20) -> dict:
    where, p = scope.where()
    tf = ""
    if team:
        tf = " AND rp.team_id = :team"
        p["team"] = team
    base = rows(db, f"""
        SELECT rp.player_id, pl.name, {OP_AGG}
        {RP_FROM} JOIN player pl ON pl.id = rp.player_id
        WHERE {where}{tf} GROUP BY rp.player_id, pl.name
        HAVING sum(rp.has_operator::int) >= :min_op""", {**p, "min_op": min_op_rounds})
    kills = _op_kills(db, where + (" AND k.killer_team_id = :team" if team else ""), p, "k.killer_id")
    player_teams = latest_teams(db, scope, team)
    players = []
    for r in base:
        players.append({"player_id": r["player_id"], "name": r["name"],
                        "team_name": player_teams.get(r["player_id"], {}).get("team_name"),
                        **_op_block({**r, **kills.get(r["player_id"], NO_KILLS)})})
    players.sort(key=lambda x: -(x["op_rounds"] or 0))

    # One pass over team-rounds, then summed per team and per map (a game is played on one map).
    counts = rows(db, f"""
        SELECT x.team_id, t.name, x.map, count(DISTINCT x.game_id) AS games, count(*) AS team_rounds,
               sum(x.op::int) AS with_op
        FROM (SELECT rp.team_id, g.map, rp.game_id, bool_or(rp.has_operator) AS op {RP_FROM}
              WHERE {where}{tf} GROUP BY rp.team_id, g.map, rp.game_id, rp.round_number) x
        JOIN team t ON t.id = x.team_id GROUP BY x.team_id, t.name, x.map""", p)

    def total(rs: list[dict], key: str) -> int:
        return sum(r[key] for r in rs)

    teams, maps = [], []
    for team_id, rs in _group(counts, "team_id").items():
        if total(rs, "games") >= 5:
            n, op = total(rs, "team_rounds"), total(rs, "with_op")
            teams.append({"team_id": team_id, "name": rs[0]["name"], "team_rounds": n, "rounds_with_op": op,
                          "op_round_share": ratio(op, n)})
    for map_name, rs in sorted(_group(counts, "map").items()):
        n, op = total(rs, "team_rounds"), total(rs, "with_op")
        maps.append({"map": map_name, "team_rounds": n, "with_op": op, "op_round_share": ratio(op, n)})
    teams.sort(key=lambda x: -(x["op_round_share"] or 0))

    # One team is compared with its own circuit, the full board with every team in scope.
    circuit = (one(db, "SELECT circuit FROM team WHERE id = :id", {"id": team}) or {}).get("circuit") if team else None
    peers = peer_scope(scope, circuit)
    return {"players": players, "teams": teams, "maps": maps,
            "league": {**presence(db, peers), "circuit": peers.circuit},
            "total_op_kills": sum(k["op_kills"] for k in kills.values()), "min_op_rounds": min_op_rounds}


def presence(db: Session, scope: Scope, team: str | None = None) -> dict:
    """Team-rounds with at least one Operator, for one team or for every team in scope."""
    where, p = scope.where()
    if team:
        where += " AND rp.team_id = :team"
        p["team"] = team
    r = one(db, f"""
        SELECT count(*) AS team_rounds, coalesce(sum(op::int), 0) AS with_op
        FROM (SELECT bool_or(rp.has_operator) AS op {RP_FROM} WHERE {where}
              GROUP BY rp.game_id, rp.round_number, rp.team_id) x""", p) or {"team_rounds": 0, "with_op": 0}
    return {**r, "op_round_share": ratio(r["with_op"], r["team_rounds"])}


def player_operator(db: Session, player_id: str, scope: Scope) -> dict:
    pl = one(db, "SELECT id, name, latest_team_id FROM player WHERE id = :id", {"id": player_id})
    if not pl:
        raise NotFound("Player", player_id)
    where, p = scope.where()
    p["pid"] = player_id
    total = one(db, f"SELECT {OP_AGG} {RP_FROM} WHERE {where} AND rp.player_id = :pid", p) or {}
    total = {key: value or 0 for key, value in total.items()}  # a sum over no rounds is NULL
    k = one(db, f"""SELECT count(*) AS op_kills, coalesce(sum(k.is_first_kill::int), 0) AS op_first_kills,
                           count(*) FILTER (WHERE held.has_operator) AS op_held_kills
                    {KILL_FROM} {HELD_JOIN} WHERE {where} AND k.killer_id = :pid AND k.weapon = 'operator'""", p)
    by_map_rounds = rows(db, f"SELECT g.map AS key, {OP_AGG} {RP_FROM} WHERE {where} AND rp.player_id = :pid "
                             f"GROUP BY g.map", p)
    by_map_kills = _op_kills(db, where + " AND k.killer_id = :pid", p, "g.map")
    by_side_rounds = rows(db, f"SELECT rp.side AS key, {OP_AGG} {RP_FROM} WHERE {where} AND rp.player_id = :pid "
                              f"GROUP BY rp.side", p)
    by_side_kills = _op_kills(db, where + " AND k.killer_id = :pid", p, "k.killer_side")

    def merge(rr, kk):
        # A map without an Operator round can still have kills with an Operator picked up during a round.
        return [{"key": r["key"], **_op_block({**r, **kk.get(r["key"], NO_KILLS)})} for r in rr
                if r["op_rounds"] or r["key"] in kk]

    timing = rows(db, f"""
        SELECT (k.t_ms / 10000) * 10 AS bucket_start_s, count(*) AS kills
        {KILL_FROM} WHERE {where} AND k.killer_id = :pid AND k.weapon = 'operator' AND k.t_ms >= 0
        GROUP BY 1 ORDER BY 1""", p)
    if timing:  # windows without a kill belong on the time axis too
        found = {t["bucket_start_s"]: t["kills"] for t in timing}
        timing = [{"bucket_start_s": s, "kills": found.get(s, 0)} for s in range(min(found), max(found) + 10, 10)]
    kills = rows(db, f"""
        SELECT g.map, k.killer_x, k.killer_y, k.victim_x, k.victim_y, k.killer_side, k.is_first_kill, k.t_ms,
               k.killer_zone, k.victim_zone
        {KILL_FROM} WHERE {where} AND k.killer_id = :pid AND k.weapon = 'operator' AND k.killer_x IS NOT NULL
        ORDER BY s.scheduled_start DESC LIMIT 2000""", p)
    zones = rows(db, f"""
        SELECT g.map, k.killer_side AS side, k.killer_zone AS zone, count(*) AS kills,
               sum(k.is_first_kill::int) AS first_kills
        {KILL_FROM} WHERE {where} AND k.killer_id = :pid AND k.weapon = 'operator' AND k.killer_zone IS NOT NULL
        GROUP BY g.map, k.killer_side, k.killer_zone ORDER BY g.map, k.killer_side, count(*) DESC""", p)
    per_map_side: dict[tuple, int] = {}
    for z in zones:
        per_map_side[(z["map"], z["side"])] = per_map_side.get((z["map"], z["side"]), 0) + z["kills"]
    for z in zones:
        z["share"] = ratio(z["kills"], per_map_side[(z["map"], z["side"])])
    other_snipers = rows(db, f"""
        SELECT k.weapon, count(*) AS kills {KILL_FROM}
        WHERE {where} AND k.killer_id = :pid AND k.weapon IN ('outlaw', 'marshal') GROUP BY k.weapon""", p)
    return {
        "player": pl,
        "summary": _op_block({**total, **k}),
        "maps": merge(by_map_rounds, by_map_kills),
        "sides": merge(by_side_rounds, by_side_kills),
        "kill_timing": timing,
        "kills": kills,
        "zones": zones,
        "other_snipers": other_snipers,
        "notes": ["Operator rounds are detected from the inventory at the end of the buy phase, so they include "
                  "rifles kept from the round before.",
                  "Kills per Operator round leave out kills with an Operator picked up later in the round.",
                  "Deaths in Operator rounds are an upper bound for Operator losses (no per-death inventory).",
                  "Zones are the nearest public map callout to the shooter's position: approximate near "
                  "callout boundaries."],
    }


def operator_kills(db: Session, scope: Scope, map_name: str, team: str | None = None,
                   player: str | None = None, limit: int = 3000) -> list[dict]:
    where, p = scope.model_copy(update={"map": map_name}).where()
    if team:
        where += " AND k.killer_team_id = :team"
        p["team"] = team
    if player:
        where += " AND k.killer_id = :pid"
        p["pid"] = player
    return rows(db, f"""
        SELECT k.killer_id, k.killer_x, k.killer_y, k.victim_x, k.victim_y, k.killer_side, k.is_first_kill, k.t_ms,
               k.killer_zone, k.victim_zone
        {KILL_FROM} WHERE {where} AND k.weapon = 'operator' AND k.killer_x IS NOT NULL
        ORDER BY md5(k.id) LIMIT :n""", {**p, "n": limit})
