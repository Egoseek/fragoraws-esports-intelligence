"""Map analytics: pool overview and per-map detail (sides, sites, teams, agents, positions)."""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.errors import NotFound
from app.scope import Scope
from app.services.common import TEAM_AGG, callouts_for, shape_team_stats, site_label_source
from app.sql import one, ratio, rows

ROUND_FROM = """
    FROM round r JOIN game g ON g.id = r.game_id JOIN series s ON s.id = g.series_id
"""


def list_maps(db: Session, scope: Scope) -> list[dict]:
    where, p = scope.where()
    res = rows(db, f"""
        SELECT g.map, count(DISTINCT g.id) AS games, count(*) AS rounds,
               sum((r.winner_team_id = r.attacker_team_id)::int) AS atk_won,
               sum(CASE WHEN r.round_number IN (1, 13) THEN 1 ELSE 0 END) AS pistols,
               sum(CASE WHEN r.round_number IN (1, 13) AND r.winner_team_id = r.attacker_team_id THEN 1 ELSE 0 END) AS pistol_atk_won,
               sum(r.planted::int) AS plants,
               sum((r.planted AND r.winner_team_id = r.attacker_team_id)::int) AS post_plant_won,
               sum((r.win_type = 'opponentEliminated')::int) AS wt_elim,
               sum((r.win_type = 'bombExploded')::int) AS wt_exploded,
               sum((r.win_type = 'bombDefused')::int) AS wt_defused,
               sum((r.win_type = 'timeExpired')::int) AS wt_time
        {ROUND_FROM} WHERE {where} GROUP BY g.map ORDER BY count(DISTINCT g.id) DESC""", p)
    return [{
        "map": r["map"], "games": r["games"], "rounds": r["rounds"],
        "avg_rounds_per_game": ratio(r["rounds"], r["games"], 1),
        "atk_round_win_rate": ratio(r["atk_won"], r["rounds"]),
        "pistol_atk_win_rate": ratio(r["pistol_atk_won"], r["pistols"]),
        "plant_rate": ratio(r["plants"], r["rounds"]),
        "post_plant_atk_win_rate": ratio(r["post_plant_won"], r["plants"]),
        "win_types": {"opponentEliminated": r["wt_elim"], "bombExploded": r["wt_exploded"],
                      "bombDefused": r["wt_defused"], "timeExpired": r["wt_time"]},
    } for r in res]


def map_detail(db: Session, map_name: str, scope: Scope, sample: int = 4000) -> dict:
    scope = scope.model_copy(update={"map": map_name})
    where, p = scope.where()
    summary = next(iter(list_maps(db, scope)), None)
    if summary is None:
        if not one(db, "SELECT 1 AS x FROM game WHERE map = :m LIMIT 1", {"m": map_name}):
            raise NotFound("Map", map_name)
        return {"map": map_name, "summary": None, "sites": [], "teams": [], "agents": [], "compositions": [],
                "kills": [], "plants": [], "bounds": None, "site_label_source": None, "zones": [],
                "callouts": callouts_for(db, map_name)}

    sites = rows(db, f"""
        SELECT r.site, count(*) AS plants,
               sum((r.winner_team_id = r.attacker_team_id)::int) AS atk_won,
               avg(r.plant_ms)::int AS avg_plant_ms
        {ROUND_FROM} WHERE {where} AND r.planted AND r.site IS NOT NULL GROUP BY r.site ORDER BY r.site""", p)
    centroids = {c["site"]: c for c in rows(db, "SELECT * FROM map_site WHERE map = :m", {"m": map_name})}
    for s in sites:
        s["post_plant_atk_win_rate"] = ratio(s["atk_won"], s["plants"])
        c = centroids.get(s["site"])
        s["centroid"] = {"x": c["centroid_x"], "y": c["centroid_y"]} if c else None

    teams = [{"team_id": r["team_id"], "name": r["name"], **shape_team_stats(r)} for r in rows(db, f"""
        SELECT gt.team_id, t.name, {TEAM_AGG}
        FROM game_team gt JOIN game g ON g.id = gt.game_id JOIN series s ON s.id = g.series_id
        JOIN team t ON t.id = gt.team_id
        WHERE {where} GROUP BY gt.team_id, t.name HAVING count(*) >= 3
        ORDER BY sum(gt.won::int)::float / count(*) DESC, count(*) DESC""", p)]

    agents = rows(db, f"""
        SELECT gp.agent_id, a.name, a.role, count(*) AS picks, sum(gt.won::int) AS wins
        FROM game_player gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
        JOIN game_team gt ON gt.game_id = gp.game_id AND gt.team_id = gp.team_id
        JOIN agent a ON a.id = gp.agent_id
        WHERE {where} GROUP BY gp.agent_id, a.name, a.role ORDER BY count(*) DESC""", p)
    team_maps = 2 * summary["games"]
    for a in agents:
        a["pick_rate"] = ratio(a["picks"], team_maps)
        a["win_rate"] = ratio(a["wins"], a["picks"])

    comps = rows(db, f"""
        SELECT gt.composition, count(*) AS played, sum(gt.won::int) AS won
        FROM game_team gt JOIN game g ON g.id = gt.game_id JOIN series s ON s.id = g.series_id
        WHERE {where} AND cardinality(gt.composition) = 5
        GROUP BY gt.composition ORDER BY count(*) DESC LIMIT 10""", p)
    for c in comps:
        c["win_rate"] = ratio(c["won"], c["played"])

    kills = rows(db, f"""
        SELECT k.killer_x, k.killer_y, k.victim_x, k.victim_y, k.killer_side, k.weapon, k.is_first_kill,
               k.killer_zone, k.victim_zone
        FROM kill k JOIN game g ON g.id = k.game_id JOIN series s ON s.id = g.series_id
        WHERE {where} AND k.victim_x IS NOT NULL
        ORDER BY md5(k.id) LIMIT :n""", {**p, "n": sample})
    plants = rows(db, f"""
        SELECT r.plant_x AS x, r.plant_y AS y, r.site, (r.winner_team_id = r.attacker_team_id) AS atk_won
        {ROUND_FROM} WHERE {where} AND r.planted AND r.plant_x IS NOT NULL
        ORDER BY md5(r.game_id || r.round_number) LIMIT 1500""", p)
    bounds = one(db, f"""
        SELECT min(g.map_min_x) AS min_x, min(g.map_min_y) AS min_y, max(g.map_max_x) AS max_x, max(g.map_max_y) AS max_y
        FROM game g JOIN series s ON s.id = g.series_id WHERE {where}""", p)
    return {"map": map_name, "summary": summary, "sites": sites, "teams": teams, "agents": agents,
            "compositions": comps, "kills": kills, "plants": plants, "bounds": bounds,
            "sites_inferred": True, "site_label_source": site_label_source(db, map_name),
            "zones": kill_zones(db, where, p), "callouts": callouts_for(db, map_name)}


def map_geometry(db: Session, map_name: str) -> dict:
    """Scope-independent drawing aids for a map: callouts, site centroids and the full position extent."""
    bounds = one(db, """SELECT min(map_min_x) AS min_x, min(map_min_y) AS min_y, max(map_max_x) AS max_x,
                               max(map_max_y) AS max_y FROM game WHERE map = :m""", {"m": map_name})
    callouts = callouts_for(db, map_name)
    if not callouts and (not bounds or bounds["min_x"] is None):
        raise NotFound("Map", map_name)
    sites = rows(db, """SELECT site, centroid_x, centroid_y, n_plants, label_source
                        FROM map_site WHERE map = :m ORDER BY site""", {"m": map_name})
    return {"map": map_name, "callouts": callouts, "sites": sites, "bounds": bounds,
            "site_label_source": site_label_source(db, map_name)}


def kill_zones(db: Session, where: str, p: dict, min_events: int = 30) -> list[dict]:
    """Where fights happen: kills and deaths by nearest public callout, split by side.

    Zone = nearest callout to the victim's position (Voronoi cell of the callout points), so it
    is approximate near boundaries. `atk_share` is the share of kills in the zone made by attackers.
    """
    res = rows(db, f"""
        SELECT k.victim_zone AS zone, count(*) AS kills,
               sum((k.killer_side = 'attacker')::int) AS atk_kills,
               sum(k.is_first_kill::int) AS first_kills,
               sum((k.is_first_kill AND k.killer_side = 'attacker')::int) AS atk_first_kills,
               sum(k.after_plant::int) AS post_plant_kills
        FROM kill k JOIN game g ON g.id = k.game_id JOIN series s ON s.id = g.series_id
        WHERE {where} AND k.victim_zone IS NOT NULL
        GROUP BY k.victim_zone HAVING count(*) >= :min_n ORDER BY count(*) DESC""", {**p, "min_n": min_events})
    total = sum(r["kills"] for r in res) or None
    for r in res:
        r["share"] = ratio(r["kills"], total)
        r["atk_share"] = ratio(r["atk_kills"], r["kills"])
        r["atk_first_kill_share"] = ratio(r["atk_first_kills"], r["first_kills"])
    return res
