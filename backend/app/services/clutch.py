"""Clutch situations and win rates by the number of opponents alive."""
from __future__ import annotations

import json
from functools import lru_cache

from sqlalchemy.orm import Session

from app import cache
from app.db import SessionLocal
from app.scope import Scope
from app.sql import ratio, rows
from app.stats import compare_to_baseline


def find_clutches(teams: dict[str, set[str]], deaths: list[str], winner_team_id: str | None) -> list[dict]:
    """Return each team's clutch situation when a death leaves one player alive."""
    if winner_team_id is None or len(teams) != 2 or any(len(players) != 5 for players in teams.values()):
        return []

    alive = {team_id: set(players) for team_id, players in teams.items()}
    player_team = {player_id: team_id for team_id, players in teams.items() for player_id in players}
    dead: set[str] = set()
    recorded: set[str] = set()
    situations = []

    for victim_id in deaths:
        team_id = player_team.get(victim_id)
        if team_id is None or victim_id in dead:
            continue
        dead.add(victim_id)
        alive[team_id].remove(victim_id)
        if len(alive[team_id]) != 1 or team_id in recorded:
            continue
        opponent_team_id = next(other for other in teams if other != team_id)
        opponents = len(alive[opponent_team_id])
        if opponents:
            situations.append({
                "player_id": next(iter(alive[team_id])),
                "opponents": opponents,
                "won": team_id == winner_team_id,
            })
            recorded.add(team_id)

    return situations


def load_rounds(db: Session, scope: Scope, player_id: str | None = None) -> list[dict]:
    """Load scoped rounds with their roster and the ordered kill-feed victims until the round was won."""
    where, params = scope.where()
    player_filter = ""
    if player_id is not None:
        player_filter = """
            AND EXISTS (
                SELECT 1 FROM round_player subject
                WHERE subject.game_id = r.game_id AND subject.round_number = r.round_number
                  AND subject.player_id = :player_id
            )"""
        params["player_id"] = player_id

    result = rows(db, f"""
        WITH eligible_rounds AS (
            SELECT r.game_id, r.round_number, r.winner_team_id, r.decided_ms
            FROM round r
            JOIN game g ON g.id = r.game_id
            JOIN series s ON s.id = g.series_id
            WHERE {where} AND r.winner_team_id IS NOT NULL {player_filter}
        ), rosters AS (
            SELECT er.game_id, er.round_number,
                   array_agg(rp.team_id ORDER BY rp.team_id, rp.player_id) AS team_ids,
                   array_agg(rp.player_id ORDER BY rp.team_id, rp.player_id) AS player_ids
            FROM eligible_rounds er
            JOIN round_player rp ON rp.game_id = er.game_id AND rp.round_number = er.round_number
            GROUP BY er.game_id, er.round_number
        ), deaths AS (
            SELECT er.game_id, er.round_number,
                   array_agg(k.victim_id ORDER BY k.occurred_at, k.id) AS victim_ids
            FROM eligible_rounds er
            JOIN kill k ON k.game_id = er.game_id AND k.round_number = er.round_number
            WHERE er.decided_ms IS NULL OR k.t_ms IS NULL OR k.t_ms <= er.decided_ms
            GROUP BY er.game_id, er.round_number
        )
        SELECT er.game_id, er.round_number, er.winner_team_id,
               rosters.team_ids, rosters.player_ids, deaths.victim_ids
        FROM eligible_rounds er
        JOIN rosters USING (game_id, round_number)
        LEFT JOIN deaths USING (game_id, round_number)
    """, params)

    rounds = []
    for result_row in result:
        teams: dict[str, set[str]] = {}
        for team_id, player_id in zip(result_row["team_ids"], result_row["player_ids"], strict=True):
            teams.setdefault(team_id, set()).add(player_id)
        if len(teams) != 2 or any(len(players) != 5 for players in teams.values()):
            continue
        rounds.append({
            "teams": teams,
            "deaths": result_row["victim_ids"] or [],
            "winner_team_id": result_row["winner_team_id"],
        })
    return rounds


def _metrics(situations: list[dict]) -> list[dict]:
    return [
        {
            "opponents": opponents,
            "successes": sum(s["won"] for s in situations if s["opponents"] == opponents),
            "n": sum(s["opponents"] == opponents for s in situations),
        }
        for opponents in range(1, 6)
    ]


def _league_situations(db: Session, scope: Scope) -> list[dict]:
    situations = []
    for round_data in load_rounds(db, scope):
        situations.extend(find_clutches(round_data["teams"], round_data["deaths"], round_data["winner_team_id"]))
    return _metrics(situations)


@lru_cache(maxsize=32)
def _league_result_cached(scope_json: str, version: str) -> list[dict]:
    scope = Scope(**json.loads(scope_json))
    db = SessionLocal()
    try:
        return _league_situations(db, scope)
    finally:
        db.close()


def league_result(db: Session, scope: Scope) -> list[dict]:
    """League clutch counts in the scope, cached against the latest ingest version."""
    return _league_result_cached(scope.model_dump_json(), cache.data_version(db))


def player_result(db: Session, player_id: str, scope: Scope, league_scope: Scope | None = None) -> list[dict]:
    """Player and league win rates for each clutch situation in the scope.

    `league_scope` narrows the reference, for example to the player's own circuit.
    """
    player_situations = []
    for round_data in load_rounds(db, scope, player_id):
        player_situations.extend(find_clutches(round_data["teams"], round_data["deaths"], round_data["winner_team_id"]))
    player_metrics = _metrics([s for s in player_situations if s["player_id"] == player_id])
    league_metrics = league_result(db, league_scope or scope)

    result = []
    for player_metric, league_metric in zip(player_metrics, league_metrics, strict=True):
        player_rate = ratio(player_metric["successes"], player_metric["n"])
        league_rate = ratio(league_metric["successes"], league_metric["n"])
        result.append({
            "opponents": player_metric["opponents"],
            "player": {**player_metric, "rate": player_rate},
            "league": {**league_metric, "rate": league_rate},
            # Teams win about 1 in 100 1v4s and 1 in 500 1v5s, so a single win would already look like a strength.
            "verdict": "insufficient" if player_metric["opponents"] >= 4 else compare_to_baseline(
                player_metric["successes"], player_metric["n"], league_rate, min_n=20,
            ),
        })
    return result