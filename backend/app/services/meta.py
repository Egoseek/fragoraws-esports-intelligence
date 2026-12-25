"""Data status and filter options."""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.config import get_settings
from app.sql import one, rows

TABLES = ("team", "player", "series", "game", "round", "kill", "ability_cast")
SAMPLE_PREFIX = "sample-"  # every id written by `python -m pipeline sample` starts with this


def holds_sample_data(db: Session) -> bool:
    return bool(one(db, "SELECT EXISTS (SELECT 1 FROM series WHERE starts_with(id, :p)) AS v", {"p": SAMPLE_PREFIX})["v"])


def status(db: Session) -> dict:
    from app.assistant.service import credential_source  # late import: the assistant imports the routes

    settings = get_settings()
    ai = credential_source() is not None
    counts = {t: one(db, f'SELECT count(*) AS n FROM "{t}"')["n"] for t in TABLES}
    runs = rows(db, """SELECT id, started_at, finished_at, series_ok, series_failed, status
                       FROM ingest_run ORDER BY id DESC LIMIT 5""")
    coverage = rows(db, """
        SELECT s.event, s.circuit, count(DISTINCT s.id) AS series, count(g.id) AS games,
               count(*) FILTER (WHERE NOT g.valid) AS invalid_games,
               min(s.scheduled_start) AS first, max(s.scheduled_start) AS last,
               bool_or(s.has_supplement) AS has_supplement,
               count(DISTINCT s.id) FILTER (WHERE s.low_rate_positions) AS low_rate_series
        FROM series s LEFT JOIN game g ON g.series_id = s.id
        GROUP BY s.event, s.circuit ORDER BY min(s.scheduled_start)""")
    return {
        "sample_data": holds_sample_data(db),
        "counts": counts,
        "ingest_runs": runs,
        "coverage": coverage,
        "data_dir_found": (settings.stl_data_dir / "val" / "series.csv").exists(),
        "ai_configured": ai,
        "assistant_model": settings.assistant_model if ai else None,
    }


def filters(db: Session) -> dict:
    return {
        "events": rows(db, """SELECT event AS name, circuit, count(*) AS series,
                                     min(scheduled_start)::date AS first, max(scheduled_start)::date AS last
                              FROM series GROUP BY event, circuit ORDER BY min(scheduled_start)"""),
        "maps": rows(db, "SELECT map AS name, count(*) AS games FROM game WHERE valid GROUP BY map ORDER BY count(*) DESC"),
        "patches": [r["patch"] for r in rows(db, "SELECT DISTINCT patch FROM game WHERE patch IS NOT NULL ORDER BY patch")],
        "teams": rows(db, """SELECT id, name, circuit FROM team WHERE series_count > 0 ORDER BY lower(name)"""),
        "agents": rows(db, "SELECT id, name, role FROM agent ORDER BY name"),
        # Players with at least one map played, for client-side search pickers.
        "players": rows(db, """
            SELECT p.id, p.name, p.latest_team_id AS team_id, t.name AS team_name, count(gp.game_id) AS maps
            FROM player p JOIN game_player gp ON gp.player_id = p.id LEFT JOIN team t ON t.id = p.latest_team_id
            GROUP BY p.id, p.name, p.latest_team_id, t.name ORDER BY lower(p.name)"""),
        "date_range": one(db, "SELECT min(scheduled_start)::date AS first, max(scheduled_start)::date AS last FROM series"),
    }
