"""Match history, series detail and per-map (game) detail."""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.errors import NotFound
from app.scope import Scope
from app.services.common import callouts_for, shape_player_stats
from app.sql import one, ratio, rows


def counts_a_replay(a: int | None, b: int | None, valid: bool) -> bool:
    """GRID counts a round that was replayed twice, which gives scores a match cannot have, such as 14-3."""
    if not valid or a is None or b is None:
        return False
    high, low = max(a, b), min(a, b)
    return not ((high == 13 and low <= 11) or (high > 13 and high - low == 2))


def list_matches(db: Session, scope: Scope, team: str | None = None, opponent: str | None = None,
                 limit: int = 25, offset: int = 0) -> dict:
    where, p = scope.where()
    extra = ""
    if team:
        extra += " AND (s.team1_id = :team OR s.team2_id = :team)"
        p["team"] = team
    if opponent:
        extra += " AND (s.team1_id = :opp OR s.team2_id = :opp)"
        p["opp"] = opponent
    sel = f"SELECT DISTINCT s.id FROM series s JOIN game g ON g.series_id = s.id WHERE {where}{extra}"
    total = one(db, f"SELECT count(*) AS n FROM ({sel}) x", p)["n"]
    items = rows(db, f"""
        SELECT s.id, s.scheduled_start, s.event, s.stage, s.circuit, s.format, s.valid,
               s.team1_id, t1.name AS team1_name, s.team1_score,
               s.team2_id, t2.name AS team2_name, s.team2_score, s.winner_team_id
        FROM series s JOIN ({sel}) sel ON sel.id = s.id
        LEFT JOIN team t1 ON t1.id = s.team1_id LEFT JOIN team t2 ON t2.id = s.team2_id
        ORDER BY s.scheduled_start DESC, s.id DESC LIMIT :limit OFFSET :offset""", {**p, "limit": limit, "offset": offset})
    if items:
        games = rows(db, """
            SELECT g.series_id, g.id AS game_id, g.game_number, g.session, g.map, g.valid, g.winner_team_id,
                   g.rounds_played,
                   max(CASE WHEN gt.team_id = s.team1_id THEN gt.score END) AS team1_score,
                   max(CASE WHEN gt.team_id = s.team2_id THEN gt.score END) AS team2_score
            FROM game g JOIN series s ON s.id = g.series_id
            LEFT JOIN game_team gt ON gt.game_id = g.id
            WHERE g.series_id = ANY(:ids)
            GROUP BY g.series_id, g.id, g.game_number, g.session, g.map, g.valid, g.winner_team_id, g.rounds_played
            ORDER BY g.session, g.game_number""", {"ids": [i["id"] for i in items]})
        by_series: dict[str, list] = {}
        for g in games:
            g["replay_counted"] = counts_a_replay(g["team1_score"], g["team2_score"], g["valid"])
            by_series.setdefault(g.pop("series_id"), []).append(g)
        for i in items:
            i["maps"] = by_series.get(i["id"], [])
    return {"total": total, "limit": limit, "offset": offset, "items": items}


def series_detail(db: Session, series_id: str) -> dict:
    s = one(db, """
        SELECT s.*, t1.name AS team1_name, t2.name AS team2_name
        FROM series s LEFT JOIN team t1 ON t1.id = s.team1_id LEFT JOIN team t2 ON t2.id = s.team2_id
        WHERE s.id = :id""", {"id": series_id})
    if not s:
        raise NotFound("Series", series_id)
    s["maps"] = rows(db, """
        SELECT g.id AS game_id, g.game_number, g.session, g.map, g.patch, g.valid, g.started_at,
               g.duration_s, g.rounds_played, g.winner_team_id,
               max(CASE WHEN gt.team_id = s.team1_id THEN gt.score END) AS team1_score,
               max(CASE WHEN gt.team_id = s.team2_id THEN gt.score END) AS team2_score
        FROM game g JOIN series s ON s.id = g.series_id LEFT JOIN game_team gt ON gt.game_id = g.id
        WHERE g.series_id = :id
        GROUP BY g.id ORDER BY g.session, g.game_number""", {"id": series_id})
    for m in s["maps"]:
        m["replay_counted"] = counts_a_replay(m["team1_score"], m["team2_score"], m["valid"])
    s["head_to_head"] = rows(db, """
        SELECT id, scheduled_start, event, team1_id, team1_score, team2_id, team2_score, winner_team_id
        FROM series WHERE (valid OR id = :id)
          AND ((team1_id = :a AND team2_id = :b) OR (team1_id = :b AND team2_id = :a))
        ORDER BY scheduled_start DESC, id DESC LIMIT 10""", {"id": series_id, "a": s["team1_id"], "b": s["team2_id"]})
    return s


def game_detail(db: Session, game_id: str) -> dict:
    g = one(db, """
        SELECT g.*, s.event, s.stage, s.scheduled_start, s.circuit, s.low_rate_positions
        FROM game g JOIN series s ON s.id = g.series_id WHERE g.id = :id""", {"id": game_id})
    if not g:
        raise NotFound("Game", game_id)
    # In the order of the series, so that a team stays on its side from map to map.
    g["teams"] = rows(db, """
        SELECT gt.*, t.name FROM game_team gt JOIN team t ON t.id = gt.team_id
        JOIN game g ON g.id = gt.game_id JOIN series s ON s.id = g.series_id
        WHERE gt.game_id = :id ORDER BY (gt.team_id = s.team1_id) DESC, gt.team_id""", {"id": game_id})
    g["replay_counted"] = len(g["teams"]) == 2 and counts_a_replay(*(t["score"] for t in g["teams"]), g["valid"])
    players = rows(db, """
        SELECT gp.*, pl.name, a.name AS agent_name, a.role AS agent_role, gt.won AS maps_won_flag
        FROM game_player gp JOIN player pl ON pl.id = gp.player_id
        JOIN game_team gt ON gt.game_id = gp.game_id AND gt.team_id = gp.team_id
        LEFT JOIN agent a ON a.id = gp.agent_id
        WHERE gp.game_id = :id""", {"id": game_id})
    g["players"] = sorted(
        ({"player_id": r["player_id"], "name": r["name"], "team_id": r["team_id"], "agent_id": r["agent_id"],
          "agent_name": r["agent_name"], "agent_role": r["agent_role"], "weapon_kills": r["weapon_kills"],
          **shape_player_stats({**r, "maps": 1, "maps_won": int(bool(r["maps_won_flag"])),
                                "hits": r["head_hits"] + r["body_hits"] + r["leg_hits"],
                                "multikills_3plus": r["multikills_3"] + r["multikills_4"] + r["multikills_5"]})}
         for r in players),
        key=lambda x: (x["team_id"], -(x["adr"] or 0)),
    )
    g["rounds"] = rows(db, """
        SELECT round_number, winner_team_id, win_type, attacker_team_id, defender_team_id, duration_ms,
               atk_loadout, def_loadout, atk_buy, def_buy, first_kill_player_id, first_death_player_id,
               first_kill_team_id, first_kill_ms, planted, plant_ms, site, plant_x, plant_y
        FROM round WHERE game_id = :id ORDER BY round_number""", {"id": game_id})
    g["kills"] = rows(db, """
        SELECT id, round_number, t_ms, killer_id, victim_id, killer_team_id, killer_side, weapon,
               is_first_kill, headshot, traded, is_trade, after_plant, killer_x, killer_y, victim_x, victim_y,
               killer_zone, victim_zone
        FROM kill WHERE game_id = :id ORDER BY occurred_at""", {"id": game_id})
    g["sites"] = rows(db, """SELECT site, centroid_x, centroid_y, n_plants, label_source
                             FROM map_site WHERE map = :m ORDER BY site""", {"m": g["map"]})
    g["callouts"] = callouts_for(db, g["map"])
    g["summary"] = {
        "rounds": len(g["rounds"]),
        "plants": sum(1 for r in g["rounds"] if r["planted"]),
        "first_blood_conversion": {
            t["team_id"]: ratio(
                sum(1 for r in g["rounds"] if r["first_kill_team_id"] == t["team_id"] and r["winner_team_id"] == t["team_id"]),
                sum(1 for r in g["rounds"] if r["first_kill_team_id"] == t["team_id"]))
            for t in g["teams"]
        },
    }
    return g
