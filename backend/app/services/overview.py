"""Overview dashboard: KPIs, map frequency, recent matches, top players, team comparison, insights."""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.config import get_settings
from app.scope import Scope
from app.services.common import PLAYER_AGG, PLAYER_FROM, TEAM_AGG, shape_player_stats, shape_team_stats
from app.services.matches import list_matches
from app.sql import one, ratio, rows


def overview(db: Session, scope: Scope) -> dict:
    where, p = scope.where()
    kpis = one(db, f"""
        SELECT count(DISTINCT s.id) AS series, count(DISTINCT g.id) AS games,
               coalesce(sum(g.rounds_played), 0) AS rounds,
               (SELECT count(DISTINCT gt.team_id) FROM game_team gt JOIN game g ON g.id = gt.game_id
                  JOIN series s ON s.id = g.series_id WHERE {where}) AS teams,
               (SELECT count(DISTINCT gp.player_id) FROM game_player gp JOIN game g ON g.id = gp.game_id
                  JOIN series s ON s.id = g.series_id WHERE {where}) AS players,
               (SELECT count(*) FROM kill k JOIN game g ON g.id = k.game_id
                  JOIN series s ON s.id = g.series_id WHERE {where}) AS kills,
               min(s.scheduled_start)::date AS first, max(s.scheduled_start)::date AS last
        FROM game g JOIN series s ON s.id = g.series_id WHERE {where}""", p)

    maps = rows(db, f"""
        SELECT g.map, count(DISTINCT g.id) AS games,
               sum(CASE WHEN r.winner_team_id = r.attacker_team_id THEN 1 ELSE 0 END) AS atk_won,
               count(r.round_number) AS rounds
        FROM game g JOIN series s ON s.id = g.series_id
        LEFT JOIN round r ON r.game_id = g.id
        WHERE {where} GROUP BY g.map""", p)
    map_frequency = sorted(
        ({"map": m["map"], "games": m["games"], "rounds": m["rounds"],
          "atk_round_win_rate": ratio(m["atk_won"], m["rounds"])} for m in maps),
        key=lambda m: -m["games"],
    )

    min_rounds = get_settings().min_rounds_leaderboard
    top_players = [
        {"player_id": r["player_id"], "name": r["name"], "team_name": r["team_name"], **shape_player_stats(r)}
        for r in rows(db, f"""
            SELECT gp.player_id, pl.name, t.name AS team_name, {PLAYER_AGG}
            {PLAYER_FROM}
            JOIN player pl ON pl.id = gp.player_id
            LEFT JOIN team t ON t.id = pl.latest_team_id
            WHERE {where}
            GROUP BY gp.player_id, pl.name, t.name
            HAVING sum(gp.rounds) >= :min_rounds
            ORDER BY sum(gp.damage)::float / nullif(sum(gp.rounds), 0) DESC
            LIMIT 10""", {**p, "min_rounds": min_rounds})
    ]

    teams = [
        {"team_id": r["team_id"], "name": r["name"], **shape_team_stats(r)}
        for r in rows(db, f"""
            SELECT gt.team_id, t.name, {TEAM_AGG}
            FROM game_team gt JOIN game g ON g.id = gt.game_id JOIN series s ON s.id = g.series_id
            JOIN team t ON t.id = gt.team_id
            WHERE {where} GROUP BY gt.team_id, t.name
            ORDER BY count(*) DESC LIMIT 8""", p)
    ]

    agents = rows(db, f"""
        SELECT gp.agent_id AS agent, a.name, a.role, count(*) AS picks,
               sum(CASE WHEN gt.won THEN 1 ELSE 0 END) AS wins
        {PLAYER_FROM} JOIN agent a ON a.id = gp.agent_id
        WHERE {where} GROUP BY gp.agent_id, a.name, a.role ORDER BY count(*) DESC""", p)
    team_maps = 2 * (kpis["games"] or 0)
    agent_meta = [{**a, "pick_rate": ratio(a["picks"], team_maps), "win_rate": ratio(a["wins"], a["picks"])}
                  for a in agents]

    return {
        "kpis": kpis,
        "map_frequency": map_frequency,
        "recent_matches": list_matches(db, scope, limit=8, offset=0)["items"],
        "top_players": top_players,
        "top_players_min_rounds": min_rounds,
        "team_comparison": teams,
        "agent_meta": agent_meta,
        "insights": _insights(kpis, map_frequency, agent_meta, teams),
    }


def _insights(kpis: dict, maps: list[dict], agents: list[dict], teams: list[dict]) -> list[dict]:
    """Deterministic, data-backed observations. Each carries its evidence and sample size."""
    out: list[dict] = []
    if maps:
        top = maps[0]
        out.append({"kind": "observation", "title": f"{top['map'].title()} is the most played map",
                    "detail": f"{top['games']} of {kpis['games']} maps in scope.", "n": kpis["games"]})
        sided = [m for m in maps if m["atk_round_win_rate"] is not None and m["rounds"] >= 200]
        if sided:
            extreme = max(sided, key=lambda m: abs(m["atk_round_win_rate"] - 0.5))
            side = "attack" if extreme["atk_round_win_rate"] > 0.5 else "defense"
            rate = extreme["atk_round_win_rate"] if side == "attack" else 1 - extreme["atk_round_win_rate"]
            out.append({"kind": "observation", "title": f"{extreme['map'].title()} is the most {side}-sided map",
                        "detail": f"{side.title()} wins {rate:.1%} of rounds ({extreme['rounds']} rounds).",
                        "n": extreme["rounds"]})
    if agents:
        a = agents[0]
        out.append({"kind": "observation", "title": f"{a['name']} is the most picked agent",
                    "detail": f"Picked in {a['pick_rate']:.0%} of team-maps ({a['picks']} picks).", "n": a["picks"]})
        strong = [x for x in agents if x["picks"] >= 50 and x["win_rate"] is not None]
        if strong:
            b = max(strong, key=lambda x: x["win_rate"])
            out.append({"kind": "hypothesis", "title": f"{b['name']} has the best map win rate among common picks",
                        "detail": f"{b['win_rate']:.1%} over {b['picks']} picks. Correlation only: "
                                  "stronger teams may simply favour this agent.", "n": b["picks"]})
    pistol = [t for t in teams if t["pistols_played"] >= 20 and t["pistol_win_rate"] is not None]
    if pistol:
        t = max(pistol, key=lambda x: x["pistol_win_rate"])
        out.append({"kind": "observation", "title": f"{t['name']} leads pistol rounds among the most active teams",
                    "detail": f"{t['pistol_win_rate']:.0%} over {t['pistols_played']} pistol rounds.",
                    "n": t["pistols_played"]})
    return out
