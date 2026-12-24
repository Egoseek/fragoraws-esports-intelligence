"""Utility (ability) analytics: usage rates, timing, won-vs-lost, opening sequences, positions."""
from __future__ import annotations

from typing import Literal

from sqlalchemy.orm import Session

from app.scope import Scope
from app.sql import ratio, rows

Side = Literal["attacker", "defender"]
CAST_FROM = """
    FROM ability_cast c JOIN game g ON g.id = c.game_id JOIN series s ON s.id = g.series_id
"""
RP_FROM = """
    FROM round_player rp JOIN game g ON g.id = rp.game_id JOIN series s ON s.id = g.series_id
"""


def _filters(scope: Scope, alias: str, team: str | None, player: str | None, agent: str | None,
             side: str | None) -> tuple[str, dict]:
    where, p = scope.where()
    if team:
        where += f" AND {alias}.team_id = :team"
        p["team"] = team
    if player:
        where += f" AND {alias}.player_id = :pid"
        p["pid"] = player
    if agent:
        where += f" AND {alias}.agent_id = :agent"
        p["agent"] = agent
    if side:
        where += f" AND {alias}.side = :side"
        p["side"] = side
    return where, p


def utility_summary(db: Session, scope: Scope, team: str | None = None, player: str | None = None,
                    agent: str | None = None, side: Side | None = None) -> dict:
    cw, p = _filters(scope, "c", team, player, agent, side)
    rw, _ = _filters(scope, "rp", team, player, agent, side)

    agent_rounds = {r["agent_id"]: r for r in rows(db, f"""
        SELECT rp.agent_id, count(*) AS rounds,
               sum(CASE WHEN r.winner_team_id = rp.team_id THEN 1 ELSE 0 END) AS rounds_won
        {RP_FROM} JOIN round r ON r.game_id = rp.game_id AND r.round_number = rp.round_number
        WHERE {rw} AND rp.agent_id IS NOT NULL GROUP BY rp.agent_id""", p)}

    abilities = rows(db, f"""
        SELECT c.agent_id, a.name AS agent_name, c.ability, max(c.slot) AS slot, count(*) AS casts,
               sum((c.phase = 'buy')::int) AS buy, sum((c.phase = 'live')::int) AS live,
               sum((c.phase = 'post_plant')::int) AS post_plant, sum((c.phase = 'between')::int) AS between,
               sum((c.side = 'attacker')::int) AS attack, sum((c.side = 'defender')::int) AS defense,
               percentile_cont(0.5) WITHIN GROUP (ORDER BY c.t_ms) FILTER (WHERE c.phase IN ('live', 'post_plant'))
                   AS median_t_ms,
               sum(CASE WHEN r.winner_team_id = c.team_id THEN 1 ELSE 0 END) AS casts_in_won_rounds
        {CAST_FROM}
        LEFT JOIN round r ON r.game_id = c.game_id AND r.round_number = c.round_number
        LEFT JOIN agent a ON a.id = c.agent_id
        WHERE {cw} AND c.agent_id IS NOT NULL
        GROUP BY c.agent_id, a.name, c.ability ORDER BY count(*) DESC""", p)
    for a in abilities:
        ar = agent_rounds.get(a["agent_id"], {})
        rounds, won = ar.get("rounds", 0), ar.get("rounds_won", 0)
        a["agent_rounds"] = rounds
        a["per_round"] = ratio(a["casts"], rounds, 3)
        a["per_round_won"] = ratio(a["casts_in_won_rounds"], won, 3)
        a["per_round_lost"] = ratio(a["casts"] - a["casts_in_won_rounds"], rounds - won, 3)
        a["median_t_s"] = round(a.pop("median_t_ms") / 1000, 1) if a.get("median_t_ms") is not None else None

    top = [a["ability"] for a in abilities[:8]]
    timing = rows(db, f"""
        SELECT c.ability, (c.t_ms / 5000) * 5 AS bucket_s, count(*) AS casts
        {CAST_FROM} WHERE {cw} AND c.phase IN ('live', 'post_plant') AND c.t_ms BETWEEN 0 AND 120000
          AND c.ability = ANY(:top)
        GROUP BY c.ability, 2 ORDER BY c.ability, 2""", {**p, "top": top})

    per_series = []
    if team or player:
        per_series = rows(db, f"""
            WITH casts AS (
                SELECT g.series_id, count(*) AS casts {CAST_FROM} WHERE {cw} GROUP BY g.series_id),
            rnds AS (
                SELECT g.series_id, count(*) AS player_rounds {RP_FROM} WHERE {rw} GROUP BY g.series_id)
            SELECT s.id AS series_id, s.scheduled_start, s.event, rn.player_rounds, coalesce(ca.casts, 0) AS casts,
                   round(coalesce(ca.casts, 0)::numeric / nullif(rn.player_rounds, 0), 3) AS casts_per_player_round
            FROM rnds rn JOIN series s ON s.id = rn.series_id LEFT JOIN casts ca ON ca.series_id = rn.series_id
            ORDER BY s.scheduled_start""", p)

    patterns = opening_patterns(db, scope, team) if team else []
    return {"abilities": abilities, "timing": timing, "per_series": per_series, "opening_patterns": patterns,
            "filters": {"team": team, "player": player, "agent": agent, "side": side}}


def opening_patterns(db: Session, scope: Scope, team: str, min_rounds: int = 5) -> list[dict]:
    """First two abilities a team uses after the buy phase, per side, with round win rate."""
    where, p = scope.where()
    p["team"] = team
    res = rows(db, f"""
        WITH ordered AS (
            SELECT c.game_id, c.round_number, c.side, c.agent_id || ':' || c.ability AS step,
                   row_number() OVER (PARTITION BY c.game_id, c.round_number ORDER BY c.occurred_at, c.id) AS rn
            {CAST_FROM}
            WHERE {where} AND c.team_id = :team AND c.phase = 'live'),
        seqs AS (
            SELECT game_id, round_number, min(side) AS side, string_agg(step, ' > ' ORDER BY rn) AS sequence
            FROM ordered WHERE rn <= 2 GROUP BY game_id, round_number HAVING count(*) = 2)
        SELECT q.side, q.sequence, count(*) AS rounds,
               sum((r.winner_team_id = :team)::int) AS won,
               percentile_cont(0.5) WITHIN GROUP (ORDER BY r.first_kill_ms) AS median_first_kill_ms
        FROM seqs q JOIN round r ON r.game_id = q.game_id AND r.round_number = q.round_number
        GROUP BY q.side, q.sequence HAVING count(*) >= :min_rounds
        ORDER BY count(*) DESC LIMIT 20""", {**p, "min_rounds": min_rounds})
    side_totals: dict[str, int] = {}
    for r in rows(db, f"""
        SELECT CASE WHEN r.attacker_team_id = :team THEN 'attacker' ELSE 'defender' END AS side, count(*) AS n
        FROM round r JOIN game g ON g.id = r.game_id JOIN series s ON s.id = g.series_id
        WHERE {where} AND :team IN (r.attacker_team_id, r.defender_team_id) GROUP BY 1""", p):
        side_totals[r["side"]] = r["n"]
    for r in res:
        r["share_of_side_rounds"] = ratio(r["rounds"], side_totals.get(r["side"]))
        r["win_rate"] = ratio(r["won"], r["rounds"])
    return res


def utility_positions(db: Session, scope: Scope, map_name: str, ability: str | None = None,
                      team: str | None = None, player: str | None = None, side: Side | None = None,
                      phase: str | None = None, precise_only: bool = False, limit: int = 3000,
                      agent: str | None = None) -> dict:
    """Caster positions (not where the utility landed: GRID does not report that) plus zone counts."""
    cw, p = _filters(scope.model_copy(update={"map": map_name}), "c", team, player, agent, side)
    if ability:
        cw += " AND c.ability = :ability"
        p["ability"] = ability
    if phase:
        cw += " AND c.phase = :phase"
        p["phase"] = phase
    if precise_only:
        cw += " AND c.pos_quality = 'ok' AND NOT coalesce(s.low_rate_positions, false)"
    points = rows(db, f"""
        SELECT c.x, c.y, c.view_x, c.view_y, c.ability, c.agent_id, c.side, c.phase, c.t_ms, c.pos_source,
               c.zone, coalesce(s.low_rate_positions, false) AS low_rate
        {CAST_FROM} WHERE {cw} AND c.x IS NOT NULL ORDER BY md5(c.id) LIMIT :n""", {**p, "n": limit})
    # Zone counts use every matching cast, not just the plotted sample.
    zones = rows(db, f"""
        SELECT c.zone, count(*) AS casts, sum((c.side = 'attacker')::int) AS attack,
               sum((c.side = 'defender')::int) AS defense
        {CAST_FROM} WHERE {cw} AND c.zone IS NOT NULL GROUP BY c.zone ORDER BY count(*) DESC LIMIT 25""", p)
    total = rows(db, f"SELECT count(*) AS n {CAST_FROM} WHERE {cw} AND c.x IS NOT NULL", p)[0]["n"]
    for z in zones:
        z["share"] = ratio(z["casts"], total)
    return {"map": map_name, "points": points, "count": len(points), "total": total, "zones": zones,
            "low_rate_share": ratio(sum(1 for x in points if x["low_rate"]), len(points))}
