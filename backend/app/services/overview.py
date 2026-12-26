"""Overview dashboard: KPIs, map frequency, recent matches, top players, team comparison, insights."""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.config import get_settings
from app.scope import Scope
from app.services.common import PLAYER_AGG, PLAYER_FROM, TEAM_AGG, latest_teams, shape_player_stats, shape_team_stats
from app.services.maps import favored_side
from app.services.matches import list_matches
from app.services.reliability import design_effects
from app.sql import one, ratio, rows
from app.stats import compare_to_baseline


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
    effects = design_effects(db)
    map_frequency = sorted(
        ({"map": m["map"], "games": m["games"], "rounds": m["rounds"],
          "atk_round_win_rate": ratio(m["atk_won"], m["rounds"]),
          **favored_side(m["atk_won"], m["rounds"], effects.get("atk_round_win", 1.0))} for m in maps),
        key=lambda m: -m["games"],
    )

    min_rounds = get_settings().min_rounds_leaderboard
    player_teams = latest_teams(db, scope)
    top_players = [
        {"player_id": r["player_id"], "name": r["name"], "team_id": player_teams[r["player_id"]]["team_id"],
         "team_name": player_teams[r["player_id"]]["team_name"], **shape_player_stats(r)}
        for r in rows(db, f"""
            SELECT gp.player_id, pl.name, {PLAYER_AGG}
            {PLAYER_FROM}
            JOIN player pl ON pl.id = gp.player_id
            WHERE {where}
            GROUP BY gp.player_id, pl.name
            HAVING sum(gp.rounds) >= :min_rounds
            ORDER BY sum(gp.damage)::float / nullif(sum(gp.rounds), 0) DESC
            LIMIT 10""", {**p, "min_rounds": min_rounds})
    ]

    teams = [
        {"team_id": r["team_id"], "name": r["name"], "circuit": r["circuit"], **shape_team_stats(r)}
        for r in rows(db, f"""
            SELECT gt.team_id, t.name, t.circuit, {TEAM_AGG}
            FROM game_team gt JOIN game g ON g.id = gt.game_id JOIN series s ON s.id = g.series_id
            JOIN team t ON t.id = gt.team_id
            WHERE {where} GROUP BY gt.team_id, t.name, t.circuit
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
        "insights": _insights(kpis, map_frequency, agent_meta, teams, team_maps, effects),
    }


MIN_SIDED_ROUNDS = 200
MIN_PICK_RATE = 0.10
MIN_CHOICES = 3  # "most" and "best" need something to be compared with


def _above_half(successes: int, n: int, design_effect: float = 1.0) -> bool:
    return compare_to_baseline(successes, n, 0.5, design_effect=design_effect) == "above"


def _insights(kpis: dict, maps: list[dict], agents: list[dict], teams: list[dict], team_maps: int,
              effects: dict[str, float]) -> list[dict]:
    """Deterministic, data-backed statements. Each carries its sample (`n` counted in `unit`).

    A line is left out when the filters leave nothing to compare or when the rate is not clearly above 50%.
    """
    out: list[dict] = []

    def add(title: str, detail: str, n: int, unit: str) -> None:
        out.append({"kind": "observation", "title": title, "detail": detail, "n": n, "unit": unit})

    if len(maps) >= MIN_CHOICES and maps[0]["games"] > maps[1]["games"]:
        top = maps[0]
        add(f"{top['map'].title()} is the most played map", f"{top['games']:,} of {kpis['games']:,} maps in the current filters.",
            kpis["games"], "maps")
    sided = [m for m in maps if m["rounds"] >= MIN_SIDED_ROUNDS and m["atk_round_win_rate"] is not None]
    if len(sided) >= MIN_CHOICES:
        extreme = max(sided, key=lambda m: abs(m["atk_round_win_rate"] - 0.5))
        side = "attack" if extreme["atk_round_win_rate"] > 0.5 else "defense"
        rate = extreme["atk_round_win_rate"] if side == "attack" else 1 - extreme["atk_round_win_rate"]
        if _above_half(round(rate * extreme["rounds"]), extreme["rounds"], effects.get("atk_round_win", 1.0)):
            add(f"{extreme['map'].title()} is the most {side}-sided map",
                f"{side.title()} wins {rate:.1%} of {extreme['rounds']:,} rounds (maps with {MIN_SIDED_ROUNDS}+ rounds).",
                extreme["rounds"], "rounds")
    if agents and (len(agents) == 1 or agents[0]["picks"] > agents[1]["picks"]):
        a = agents[0]
        add(f"{a['name']} is the most picked agent",
            f"Picked in {a['pick_rate']:.0%} of team-maps ({a['picks']:,} of {team_maps:,}).", team_maps, "team-maps")
    common = [x for x in agents if (x["pick_rate"] or 0) >= MIN_PICK_RATE and x["win_rate"] is not None]
    if len(common) >= MIN_CHOICES:
        b = max(common, key=lambda x: x["win_rate"])
        if _above_half(b["wins"], b["picks"]):
            add(f"{b['name']} has the best map win rate among common picks",
                f"{b['win_rate']:.1%} over {b['picks']:,} picks (agents in {MIN_PICK_RATE:.0%}+ of team-maps). "
                "Correlation only: stronger teams may simply favor this agent.", b["picks"], "picks")
    pistol = [t for t in teams if t["pistol_win_rate"] is not None]
    if len(pistol) >= MIN_CHOICES:
        t = max(pistol, key=lambda x: x["pistol_win_rate"])
        if _above_half(round(t["pistol_win_rate"] * t["pistols_played"]), t["pistols_played"], effects.get("pistol_win", 1.0)):
            add(f"{t['name']} leads pistol rounds among the most active teams",
                f"{t['pistol_win_rate']:.0%} over {t['pistols_played']:,} pistol rounds.", t["pistols_played"], "pistol rounds")
    return out
