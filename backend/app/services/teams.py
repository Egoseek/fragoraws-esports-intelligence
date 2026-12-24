"""Team scouting: list, profile, comparison."""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.errors import NotFound
from app.scope import Scope
from app.services.common import PLAYER_AGG, PLAYER_FROM, TEAM_AGG, shape_player_stats, shape_team_stats
from app.services.matches import list_matches
from app.services.rounds import (
    baseline_metrics,
    breakdown,
    round_metrics,
    strengths_weaknesses,
    team_rounds_df,
)
from app.sql import one, ratio, rows

TEAM_FROM = """
    FROM game_team gt
    JOIN game g   ON g.id = gt.game_id
    JOIN series s ON s.id = g.series_id
"""


def list_teams(db: Session, scope: Scope, search: str | None = None, min_maps: int = 1) -> list[dict]:
    where, p = scope.where()
    if search:
        where += " AND (t.name ILIKE :q OR array_to_string(t.other_names, ' ') ILIKE :q)"
        p["q"] = f"%{search}%"
    res = rows(db, f"""
        SELECT gt.team_id, t.name, t.circuit, max(s.scheduled_start) AS last_played,
               count(DISTINCT s.id) AS series, {TEAM_AGG}
        {TEAM_FROM} JOIN team t ON t.id = gt.team_id
        WHERE {where}
        GROUP BY gt.team_id, t.name, t.circuit
        HAVING count(*) >= :min_maps
        ORDER BY count(*) DESC, t.name""", {**p, "min_maps": min_maps})
    return [{"team_id": r["team_id"], "name": r["name"], "circuit": r["circuit"], "series": r["series"],
             "last_played": r["last_played"], **shape_team_stats(r)} for r in res]


def _team_or_404(db: Session, team_id: str) -> dict:
    t = one(db, "SELECT * FROM team WHERE id = :id", {"id": team_id})
    if not t:
        raise NotFound("Team", team_id)
    return t


def team_profile(db: Session, team_id: str, scope: Scope) -> dict:
    team = _team_or_404(db, team_id)
    where, p = scope.where()
    p["team"] = team_id
    tw = f"{where} AND gt.team_id = :team"

    summary = one(db, f"SELECT {TEAM_AGG} {TEAM_FROM} WHERE {tw}", p) or {}
    series_rec = one(db, f"""
        SELECT count(*) FILTER (WHERE x.winner_team_id = :team) AS won,
               count(*) FILTER (WHERE x.winner_team_id IS NOT NULL AND x.winner_team_id <> :team) AS lost
        FROM (SELECT DISTINCT s.id, s.winner_team_id {TEAM_FROM} WHERE {tw} AND s.valid) x""", p)

    maps = [{"map": r["map"], **shape_team_stats(r)} for r in rows(db, f"""
        SELECT g.map, {TEAM_AGG} {TEAM_FROM} WHERE {tw} GROUP BY g.map ORDER BY count(*) DESC""", p)]

    df = team_rounds_df(db, scope, team_id)
    metrics = round_metrics(df)
    base = baseline_metrics(scope)

    comps = rows(db, f"""
        SELECT g.map, gt.composition, count(*) AS played, sum(CASE WHEN gt.won THEN 1 ELSE 0 END) AS won
        {TEAM_FROM} WHERE {tw} GROUP BY g.map, gt.composition ORDER BY g.map, count(*) DESC""", p)
    for c in comps:
        c["win_rate"] = ratio(c["won"], c["played"])

    roster = [{"player_id": r["player_id"], "name": r["name"], "agents": r["agents"], **shape_player_stats(r)}
              for r in rows(db, f"""
        SELECT gp.player_id, pl.name,
               array_agg(DISTINCT gp.agent_id) FILTER (WHERE gp.agent_id IS NOT NULL) AS agents, {PLAYER_AGG}
        {PLAYER_FROM} JOIN player pl ON pl.id = gp.player_id
        WHERE {where} AND gp.team_id = :team
        GROUP BY gp.player_id, pl.name ORDER BY count(*) DESC""", p)]

    agents = rows(db, f"""
        SELECT gp.agent_id, a.name, a.role, count(*) AS picks, sum(CASE WHEN gt.won THEN 1 ELSE 0 END) AS wins
        {PLAYER_FROM} JOIN agent a ON a.id = gp.agent_id
        WHERE {where} AND gp.team_id = :team GROUP BY gp.agent_id, a.name, a.role ORDER BY count(*) DESC""", p)

    form = rows(db, f"""
        SELECT g.id AS game_id, s.id AS series_id, s.scheduled_start, s.event, g.map, gt.won, gt.score,
               opp.score AS opp_score, gt.opponent_id, t2.name AS opponent_name
        {TEAM_FROM}
        JOIN game_team opp ON opp.game_id = gt.game_id AND opp.team_id = gt.opponent_id
        JOIN team t2 ON t2.id = gt.opponent_id
        WHERE {tw} ORDER BY s.scheduled_start DESC, g.game_number DESC LIMIT 15""", p)

    atk = df[df["side"] == "attacker"] if not df.empty else df
    dfn = df[df["side"] == "defender"] if not df.empty else df
    return {
        "team": {k: team[k] for k in ("id", "name", "other_names", "circuit", "first_seen", "last_seen")},
        "summary": {**shape_team_stats(summary), "series_won": series_rec["won"], "series_lost": series_rec["lost"]},
        "round_metrics": metrics,
        "baseline_metrics": base,
        "strengths_weaknesses": strengths_weaknesses(metrics, base),
        "maps": maps,
        "economy": breakdown(df, "buy"),
        "win_types": {
            "won": breakdown(df[df["won"].astype(bool)], "win_type") if not df.empty else [],
            "lost": breakdown(df[~df["won"].astype(bool)], "win_type") if not df.empty else [],
        },
        "sites": {
            "attack": _site_breakdown(atk[atk["planted"].astype(bool)]) if not atk.empty else [],
            "defense": _site_breakdown(dfn[dfn["planted"].astype(bool)]) if not dfn.empty else [],
        },
        "compositions": comps,
        "agents": agents,
        "roster": roster,
        "form": form,
        "recent_matches": list_matches(db, scope, team=team_id, limit=10)["items"],
    }


def _site_breakdown(df) -> list[dict]:
    """Plants per (map, inferred site) with round win rate."""
    if df.empty:
        return []
    out = []
    for (m, site), grp in df.groupby(["map", "site"], dropna=True):
        n = len(grp)
        k = int(grp["won"].astype(bool).sum())
        out.append({"map": m, "site": site, "n": n, "won": k, "rate": round(k / n, 4)})
    return sorted(out, key=lambda x: (x["map"], -x["n"]))


def compare_teams(db: Session, a: str, b: str, scope: Scope) -> dict:
    ta, tb = _team_or_404(db, a), _team_or_404(db, b)
    where, p = scope.where()
    result = {"teams": [], "head_to_head": list_matches(db, scope, team=a, opponent=b, limit=20)["items"]}
    base = baseline_metrics(scope)
    for t in (ta, tb):
        q = {**p, "team": t["id"]}
        summary = one(db, f"SELECT {TEAM_AGG} {TEAM_FROM} WHERE {where} AND gt.team_id = :team", q) or {}
        maps = {r["map"]: shape_team_stats(r) for r in rows(db, f"""
            SELECT g.map, {TEAM_AGG} {TEAM_FROM} WHERE {where} AND gt.team_id = :team GROUP BY g.map""", q)}
        metrics = round_metrics(team_rounds_df(db, scope, t["id"]))
        result["teams"].append({
            "team_id": t["id"], "name": t["name"], "summary": shape_team_stats(summary),
            "round_metrics": metrics, "maps": maps,
            "strengths_weaknesses": strengths_weaknesses(metrics, base),
        })
    all_maps = sorted(set(result["teams"][0]["maps"]) | set(result["teams"][1]["maps"]))
    result["map_matrix"] = [
        {"map": m, "a": result["teams"][0]["maps"].get(m), "b": result["teams"][1]["maps"].get(m)} for m in all_maps
    ]
    result["baseline_metrics"] = base
    return result
