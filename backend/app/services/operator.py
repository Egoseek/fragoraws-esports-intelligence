"""Operator profiler.

"Operator round" = the player held an Operator at the end of freezetime (inventory snapshot).
Kills with the Operator come from kill events. Deaths in Operator rounds are an upper
bound for Operator losses: the feed has no per-death inventory, so a player may have
dropped or swapped the weapon before dying. See docs/METHODOLOGY.md.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.errors import NotFound
from app.scope import Scope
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


def _op_block(r: dict) -> dict:
    return {
        "rounds": r["rounds"], "op_rounds": r["op_rounds"],
        "op_round_share": ratio(r["op_rounds"], r["rounds"]),
        "op_kills": r["op_kills"], "op_first_kills": r["op_first_kills"],
        "op_kills_per_op_round": ratio(r["op_kills"], r["op_rounds"], 3),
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
        SELECT {group} AS key, count(*) AS op_kills, sum(k.is_first_kill::int) AS op_first_kills
        {KILL_FROM} WHERE {where} AND k.weapon = 'operator' GROUP BY {group}""", p)
    return {r["key"]: r for r in res}


def leaderboard(db: Session, scope: Scope, team: str | None = None, min_op_rounds: int = 20) -> dict:
    where, p = scope.where()
    tf = ""
    if team:
        tf = " AND rp.team_id = :team"
        p["team"] = team
    base = rows(db, f"""
        SELECT rp.player_id, pl.name, t.name AS team_name, {OP_AGG}
        {RP_FROM} JOIN player pl ON pl.id = rp.player_id LEFT JOIN team t ON t.id = pl.latest_team_id
        WHERE {where}{tf} GROUP BY rp.player_id, pl.name, t.name
        HAVING sum(rp.has_operator::int) >= :min_op""", {**p, "min_op": min_op_rounds})
    kills = _op_kills(db, where + (" AND k.killer_team_id = :team" if team else ""), p, "k.killer_id")
    players = []
    for r in base:
        k = kills.get(r["player_id"], {})
        players.append({"player_id": r["player_id"], "name": r["name"], "team_name": r["team_name"],
                        **_op_block({**r, "op_kills": k.get("op_kills", 0),
                                     "op_first_kills": k.get("op_first_kills", 0)})})
    players.sort(key=lambda x: -(x["op_rounds"] or 0))

    teams = rows(db, f"""
        SELECT rp.team_id, t.name, count(DISTINCT (rp.game_id, rp.round_number)) AS team_rounds,
               count(DISTINCT (rp.game_id, rp.round_number)) FILTER (WHERE rp.has_operator) AS rounds_with_op
        {RP_FROM} JOIN team t ON t.id = rp.team_id
        WHERE {where}{tf} GROUP BY rp.team_id, t.name HAVING count(DISTINCT rp.game_id) >= 5""", p)
    for t in teams:
        t["op_round_share"] = ratio(t["rounds_with_op"], t["team_rounds"])
    teams.sort(key=lambda x: -(x["op_round_share"] or 0))

    maps = rows(db, f"""
        SELECT g.map, count(DISTINCT (rp.game_id, rp.round_number, rp.team_id)) AS team_rounds,
               count(DISTINCT (rp.game_id, rp.round_number, rp.team_id)) FILTER (WHERE rp.has_operator) AS with_op
        {RP_FROM} WHERE {where}{tf} GROUP BY g.map ORDER BY g.map""", p)
    for m in maps:
        m["op_round_share"] = ratio(m["with_op"], m["team_rounds"])
    return {"players": players, "teams": teams, "maps": maps, "min_op_rounds": min_op_rounds}


def player_operator(db: Session, player_id: str, scope: Scope) -> dict:
    pl = one(db, "SELECT id, name, latest_team_id FROM player WHERE id = :id", {"id": player_id})
    if not pl:
        raise NotFound("Player", player_id)
    where, p = scope.where()
    p["pid"] = player_id
    total = one(db, f"SELECT {OP_AGG} {RP_FROM} WHERE {where} AND rp.player_id = :pid", p)
    k = one(db, f"""SELECT count(*) AS op_kills, coalesce(sum(k.is_first_kill::int), 0) AS op_first_kills
                    {KILL_FROM} WHERE {where} AND k.killer_id = :pid AND k.weapon = 'operator'""", p)
    by_map_rounds = rows(db, f"SELECT g.map AS key, {OP_AGG} {RP_FROM} WHERE {where} AND rp.player_id = :pid "
                             f"GROUP BY g.map", p)
    by_map_kills = _op_kills(db, where + " AND k.killer_id = :pid", p, "g.map")
    by_side_rounds = rows(db, f"SELECT rp.side AS key, {OP_AGG} {RP_FROM} WHERE {where} AND rp.player_id = :pid "
                              f"GROUP BY rp.side", p)
    by_side_kills = _op_kills(db, where + " AND k.killer_id = :pid", p, "k.killer_side")

    def merge(rr, kk):
        return [{"key": r["key"], **_op_block({**r, "op_kills": kk.get(r["key"], {}).get("op_kills", 0),
                                                "op_first_kills": kk.get(r["key"], {}).get("op_first_kills", 0)})}
                for r in rr if r["op_rounds"]]

    timing = rows(db, f"""
        SELECT (k.t_ms / 10000) * 10 AS bucket_start_s, count(*) AS kills
        {KILL_FROM} WHERE {where} AND k.killer_id = :pid AND k.weapon = 'operator' AND k.t_ms >= 0
        GROUP BY 1 ORDER BY 1""", p)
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
        "notes": ["Operator rounds are detected from the inventory at the end of the buy phase.",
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
