"""Player intelligence: leaderboard and profile with role-relative tendencies."""
from __future__ import annotations

import json
from functools import lru_cache
from typing import Literal

from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.errors import NotFound
from app.scope import Scope
from app.services.clutch import player_result as clutch_result
from app.services.common import PLAYER_AGG, PLAYER_FROM, shape_player_stats
from app.sql import one, ratio, rows

SortKey = Literal["adr", "kd", "kast", "fkpr", "rounds", "kills", "hs_kill_pct", "operator_kills"]


def list_players(db: Session, scope: Scope, team: str | None = None, agent: str | None = None,
                 role: str | None = None, min_rounds: int = 100, search: str | None = None,
                 sort: SortKey = "adr", limit: int = 100) -> list[dict]:
    where, p = scope.where()
    joins = "JOIN player pl ON pl.id = gp.player_id LEFT JOIN team t ON t.id = pl.latest_team_id " \
            "LEFT JOIN agent a ON a.id = gp.agent_id"
    if team:
        where += " AND gp.team_id = :team"
        p["team"] = team
    if agent:
        where += " AND gp.agent_id = :agent"
        p["agent"] = agent
    if role:
        where += " AND a.role = :role"
        p["role"] = role
    if search:
        where += " AND (pl.name ILIKE :q OR array_to_string(pl.other_names, ' ') ILIKE :q)"
        p["q"] = f"%{search}%"
    res = rows(db, f"""
        SELECT gp.player_id, pl.name, pl.latest_team_id AS team_id, t.name AS team_name,
               (array_agg(gp.agent_id ORDER BY gp.agent_id) FILTER (WHERE gp.agent_id IS NOT NULL)) AS agent_list,
               {PLAYER_AGG}
        {PLAYER_FROM} {joins}
        WHERE {where}
        GROUP BY gp.player_id, pl.name, pl.latest_team_id, t.name
        HAVING sum(gp.rounds) >= :min_rounds""", {**p, "min_rounds": min_rounds})
    out = []
    for r in res:
        agents = r.pop("agent_list") or []
        top = sorted({a: agents.count(a) for a in set(agents)}.items(), key=lambda x: -x[1])[:3]
        out.append({"player_id": r["player_id"], "name": r["name"], "team_id": r["team_id"],
                    "team_name": r["team_name"], "top_agents": [a for a, _ in top], **shape_player_stats(r)})
    out.sort(key=lambda x: (x.get(sort) is None, -(x.get(sort) or 0)))
    return out[:limit]


@lru_cache(maxsize=32)
def _role_baselines_cached(scope_json: str) -> dict:
    scope = Scope(**json.loads(scope_json))
    where, p = scope.where()
    db = SessionLocal()
    try:
        res = rows(db, f"""
            SELECT a.role, {PLAYER_AGG} {PLAYER_FROM} JOIN agent a ON a.id = gp.agent_id
            WHERE {where} AND a.role IS NOT NULL GROUP BY a.role""", p)
        return {r["role"]: shape_player_stats(r) for r in res}
    finally:
        db.close()


TENDENCY_METRICS = {
    "fkpr": "First kills per round",
    "fdpr": "First deaths per round",
    "opening_win_rate": "Opening duel win rate",
    "kast": "KAST",
    "adr": "Average damage per round",
    "traded_death_pct": "Share of deaths that were traded",
    "casts_per_round": "Ability casts per round",
    "hs_kill_pct": "Final-blow headshot share",
}


def _tendencies(stats: dict, role: str | None, baselines: dict) -> list[dict]:
    peer = baselines.get(role or "")
    if not peer or stats["rounds"] < 100:
        return []
    out = []
    for key, label in TENDENCY_METRICS.items():
        v, b = stats.get(key), peer.get(key)
        if v is None or not b:
            continue
        rel = (v - b) / b
        direction = "higher" if rel >= 0.15 else "lower" if rel <= -0.15 else "similar"
        out.append({"metric": key, "label": label, "value": v, "peer_value": b, "peer_group": f"{role}s",
                    "relative_diff": round(rel, 3), "direction": direction, "n_rounds": stats["rounds"]})
    return sorted(out, key=lambda x: -abs(x["relative_diff"]))


def player_profile(db: Session, player_id: str, scope: Scope) -> dict:
    pl = one(db, """SELECT pl.*, t.name AS latest_team_name FROM player pl
                    LEFT JOIN team t ON t.id = pl.latest_team_id WHERE pl.id = :id""", {"id": player_id})
    if not pl:
        raise NotFound("Player", player_id)
    where, p = scope.where()
    p["pid"] = player_id
    pw = f"{where} AND gp.player_id = :pid"

    totals = shape_player_stats(one(db, f"SELECT {PLAYER_AGG} {PLAYER_FROM} WHERE {pw}", p) or {})

    agents = [{"agent_id": r["agent_id"], "agent_name": r["agent_name"], "role": r["role"],
               "win_rate": ratio(r["maps_won"], r["maps"]), **shape_player_stats(r)}
              for r in rows(db, f"""
        SELECT gp.agent_id, a.name AS agent_name, a.role, {PLAYER_AGG}
        {PLAYER_FROM} LEFT JOIN agent a ON a.id = gp.agent_id
        WHERE {pw} GROUP BY gp.agent_id, a.name, a.role ORDER BY count(*) DESC""", p)]
    main_role = max(((a["role"], a["rounds"]) for a in agents if a["role"]), key=lambda x: x[1],
                    default=(None, 0))[0]

    maps = [{"map": r["map"], "win_rate": ratio(r["maps_won"], r["maps"]), **shape_player_stats(r)}
            for r in rows(db, f"""
        SELECT g.map, {PLAYER_AGG} {PLAYER_FROM} WHERE {pw} GROUP BY g.map ORDER BY count(*) DESC""", p)]

    sides = rows(db, f"""
        SELECT rp.side, count(*) AS rounds, sum(rp.kills) AS kills, sum(rp.deaths) AS deaths,
               sum(rp.damage) AS damage, sum(rp.kast::int) AS kast_rounds, sum(rp.has_operator::int) AS op_rounds,
               sum(CASE WHEN r.winner_team_id = rp.team_id THEN 1 ELSE 0 END) AS rounds_won
        FROM round_player rp JOIN round r ON r.game_id = rp.game_id AND r.round_number = rp.round_number
        JOIN game g ON g.id = rp.game_id JOIN series s ON s.id = g.series_id
        WHERE {where} AND rp.player_id = :pid GROUP BY rp.side""", p)
    side_split = [{"side": s["side"], "rounds": s["rounds"], "kd": ratio(s["kills"], s["deaths"], 2),
                   "adr": ratio(s["damage"], s["rounds"], 1), "kast": ratio(s["kast_rounds"], s["rounds"]),
                   "round_win_rate": ratio(s["rounds_won"], s["rounds"]),
                   "operator_round_share": ratio(s["op_rounds"], s["rounds"])} for s in sides]

    trend = [{"series_id": r["series_id"], "date": r["scheduled_start"], "event": r["event"],
              "opponent": r["opponent"], **shape_player_stats(r)}
             for r in rows(db, f"""
        SELECT s.id AS series_id, s.scheduled_start, s.event, min(opp.name) AS opponent, {PLAYER_AGG}
        {PLAYER_FROM} JOIN team opp ON opp.id = gt.opponent_id
        WHERE {pw} GROUP BY s.id, s.scheduled_start, s.event ORDER BY s.scheduled_start""", p)]

    weapons = rows(db, f"""
        SELECT coalesce(k.weapon, 'unknown') AS weapon, count(*) AS kills,
               sum(CASE WHEN k.headshot THEN 1 ELSE 0 END) AS headshots,
               sum(CASE WHEN k.is_first_kill THEN 1 ELSE 0 END) AS first_kills
        FROM kill k JOIN game g ON g.id = k.game_id JOIN series s ON s.id = g.series_id
        WHERE {where} AND k.killer_id = :pid GROUP BY 1 ORDER BY count(*) DESC""", p)

    abilities = rows(db, f"""
        SELECT c.ability, c.agent_id, max(c.slot) AS slot, count(*) AS casts
        FROM ability_cast c JOIN game g ON g.id = c.game_id JOIN series s ON s.id = g.series_id
        WHERE {where} AND c.player_id = :pid GROUP BY c.ability, c.agent_id ORDER BY count(*) DESC LIMIT 20""", p)
    for a in abilities:
        agent_rounds = next((x["rounds"] for x in agents if x["agent_id"] == a["agent_id"]), None)
        a["per_round"] = ratio(a["casts"], agent_rounds, 2)

    return {
        "player": {k: pl[k] for k in ("id", "name", "other_names", "latest_team_id", "latest_team_name",
                                      "first_seen", "last_seen")},
        "main_role": main_role,
        "totals": totals,
        "agents": agents,
        "maps": maps,
        "sides": side_split,
        "trend": trend,
        "weapons": weapons,
        "abilities": abilities,
        "tendencies": _tendencies(totals, main_role, _role_baselines_cached(scope.model_dump_json())),
        "clutch": clutch_result(db, player_id, scope),
    }
