"""Reusable SQL fragments and stat shaping shared by several services."""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy.orm import Session

from app.scope import Scope
from app.sql import ratio, rows

# Aggregate player columns over game_player rows (aliased gp), joined to game_team gt.
PLAYER_AGG = """
    count(*)                                   AS maps,
    sum(CASE WHEN gt.won THEN 1 ELSE 0 END)    AS maps_won,
    sum(gp.rounds)                             AS rounds,
    sum(gp.kills)                              AS kills,
    sum(gp.deaths)                             AS deaths,
    sum(gp.assists)                            AS assists,
    sum(gp.damage)                             AS damage,
    sum(gp.first_kills)                        AS first_kills,
    sum(gp.first_deaths)                       AS first_deaths,
    sum(gp.kast_rounds)                        AS kast_rounds,
    sum(gp.hs_kills)                           AS hs_kills,
    sum(gp.head_hits)                          AS head_hits,
    sum(gp.head_hits + gp.body_hits + gp.leg_hits) AS hits,
    sum(gp.trade_kills)                        AS trade_kills,
    sum(gp.traded_deaths)                      AS traded_deaths,
    sum(gp.multikills_3 + gp.multikills_4 + gp.multikills_5) AS multikills_3plus,
    sum(gp.operator_kills)                     AS operator_kills,
    sum(gp.operator_rounds)                    AS operator_rounds,
    sum(gp.casts)                              AS casts,
    sum(gp.plants)                             AS plants,
    sum(gp.defuses)                            AS defuses
"""

PLAYER_FROM = """
    FROM game_player gp
    JOIN game g        ON g.id = gp.game_id
    JOIN series s      ON s.id = g.series_id
    JOIN game_team gt  ON gt.game_id = gp.game_id AND gt.team_id = gp.team_id
"""


def shape_player_stats(r: dict) -> dict:
    """Raw sums → the standard stat block used across the API."""
    rounds = r.get("rounds") or 0
    kills, deaths = r.get("kills") or 0, r.get("deaths") or 0
    return {
        "maps": r.get("maps") or 0,
        "maps_won": r.get("maps_won") or 0,
        "rounds": rounds,
        "kills": kills,
        "deaths": deaths,
        "assists": r.get("assists") or 0,
        "kd": ratio(kills, deaths, 2),
        "adr": ratio(r.get("damage"), rounds, 1),
        "kast": ratio(r.get("kast_rounds"), rounds),
        "kpr": ratio(kills, rounds, 3),
        "fkpr": ratio(r.get("first_kills"), rounds, 3),
        "fdpr": ratio(r.get("first_deaths"), rounds, 3),
        "first_kills": r.get("first_kills") or 0,
        "first_deaths": r.get("first_deaths") or 0,
        "opening_win_rate": ratio(r.get("first_kills"), (r.get("first_kills") or 0) + (r.get("first_deaths") or 0)),
        "hs_kill_pct": ratio(r.get("hs_kills"), kills),
        "head_hit_pct": ratio(r.get("head_hits"), r.get("hits")),
        "trade_kills": r.get("trade_kills") or 0,
        "traded_death_pct": ratio(r.get("traded_deaths"), deaths),
        "multikill_rounds": r.get("multikills_3plus") or 0,
        "operator_kills": r.get("operator_kills") or 0,
        "operator_rounds": r.get("operator_rounds") or 0,
        "casts_per_round": ratio(r.get("casts"), rounds, 2),
        "plants": r.get("plants") or 0,
        "defuses": r.get("defuses") or 0,
    }


# Aggregate team columns over game_team rows (aliased gt).
TEAM_AGG = """
    count(*)                                 AS maps,
    sum(CASE WHEN gt.won THEN 1 ELSE 0 END)  AS maps_won,
    sum(gt.score)                            AS rounds_won,
    sum(g.rounds_played)                     AS rounds_played,
    sum(gt.atk_rounds_won)                   AS atk_won,
    sum(gt.atk_rounds_played)                AS atk_played,
    sum(gt.def_rounds_won)                   AS def_won,
    sum(gt.def_rounds_played)                AS def_played,
    sum(gt.pistols_won)                      AS pistols_won,
    sum(gt.pistols_played)                   AS pistols_played,
    sum(gt.first_kills)                      AS first_kills,
    sum((SELECT count(*) FROM round fr WHERE fr.game_id = gt.game_id
         AND fr.first_kill_team_id IS NOT NULL)) AS first_kill_rounds,
    sum(gt.plants)                           AS plants,
    sum(gt.kills)                            AS kills,
    sum(gt.deaths)                           AS deaths
"""


def shape_team_stats(r: dict) -> dict:
    return {
        "maps": r.get("maps") or 0,
        "maps_won": r.get("maps_won") or 0,
        "map_win_rate": ratio(r.get("maps_won"), r.get("maps")),
        "rounds_played": r.get("rounds_played") or 0,
        "round_win_rate": ratio(r.get("rounds_won"), r.get("rounds_played")),
        "atk_round_win_rate": ratio(r.get("atk_won"), r.get("atk_played")),
        "def_round_win_rate": ratio(r.get("def_won"), r.get("def_played")),
        "atk_rounds": r.get("atk_played") or 0,
        "def_rounds": r.get("def_played") or 0,
        "pistol_win_rate": ratio(r.get("pistols_won"), r.get("pistols_played")),
        "pistols_played": r.get("pistols_played") or 0,
        "first_kill_rate": ratio(r.get("first_kills"), r.get("first_kill_rounds")),
        "first_kill_rounds": r.get("first_kill_rounds") or 0,
        "plant_rate": ratio(r.get("plants"), r.get("atk_played")),
        "kd": ratio(r.get("kills"), r.get("deaths"), 2),
    }


ROTATION_DAYS = 45


def map_rotation(db: Session, scope: Scope) -> dict[str, dict]:
    """map -> when the league last played it, and whether that was in the last 45 days of the data.

    A map filter does not change which maps are in rotation, so it is ignored here.
    """
    where, p = scope.model_copy(update={"map": None}).where()
    last = {r["map"]: r["last"] for r in rows(db, f"""
        SELECT g.map, max(s.scheduled_start) AS last FROM game g JOIN series s ON s.id = g.series_id
        WHERE {where} GROUP BY g.map""", p)}
    newest = max(last.values(), default=None)
    return {m: {"last_played": day, "in_rotation": newest - day <= timedelta(days=ROTATION_DAYS)}
            for m, day in last.items()}


def latest_teams(db: Session, scope: Scope, team: str | None = None) -> dict[str, dict]:
    """player id -> {team_id, team_name} of their latest map in scope: players change teams between seasons."""
    where, p = scope.where()
    if team:
        where += " AND gp.team_id = :team"
        p["team"] = team
    return {r["player_id"]: r for r in rows(db, f"""
        SELECT DISTINCT ON (gp.player_id) gp.player_id, gp.team_id, t.name AS team_name
        FROM game_player gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
        JOIN team t ON t.id = gp.team_id
        WHERE {where} ORDER BY gp.player_id, s.scheduled_start DESC, g.id DESC""", p)}


def team_names(db: Session, ids: list[str]) -> dict[str, str]:
    if not ids:
        return {}
    return {r["id"]: r["name"] for r in rows(db, "SELECT id, name FROM team WHERE id = ANY(:ids)", {"ids": ids})}


def scoped(scope: Scope) -> tuple[str, dict]:
    return scope.where()


def callouts_for(db: Session, map_name: str) -> list[dict]:
    """Public callout labels for a map (world coordinates, same frame as GRID positions).

    `zone` is the label used in kill/cast zone columns ("A Main"). Empty if callouts were not loaded.
    """
    return rows(db, """
        SELECT super_region, region, trim(super_region || ' ' || region) AS zone, x, y
        FROM map_callout WHERE map = :m ORDER BY super_region, region""", {"m": map_name})


def site_label_source(db: Session, map_name: str) -> str | None:
    """'callout' when site letters come from public callouts, 'positional' for S1..Sk, None if no sites."""
    r = rows(db, "SELECT DISTINCT label_source FROM map_site WHERE map = :m", {"m": map_name})
    if not r:
        return None
    return "callout" if all(x["label_source"] == "callout" for x in r) else "positional"
