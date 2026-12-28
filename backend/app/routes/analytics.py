"""Read-only analytics endpoints. Every endpoint accepts the common scope filters."""
from __future__ import annotations

import re
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Query
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from app import schemas
from app.cache import cached
from app.db import get_db
from app.scope import Scope, scope_params
from app.services import (
    maps,
    matches,
    meta,
    operator,
    overview,
    players,
    prep,
    prep_export,
    reliability,
    rounds,
    simulation,
    teams,
    utility,
)

router = APIRouter()
DB = Annotated[Session, Depends(get_db)]
ScopeDep = Annotated[Scope, Depends(scope_params)]
Id = Annotated[str, Query(min_length=1, max_length=64)]
RoundMetric = Literal[tuple(rounds.METRIC_LABELS)]  # type: ignore[valid-type]


@router.get("/status", response_model=schemas.StatusOut, tags=["meta"])
def get_status(db: DB):
    return meta.status(db)


@router.get("/filters", response_model=schemas.FiltersOut, tags=["meta"])
@cached
def get_filters(db: DB):
    return meta.filters(db)


@router.get("/overview", response_model=schemas.OverviewOut, tags=["overview"])
@cached
def get_overview(db: DB, scope: ScopeDep):
    return overview.overview(db, scope)


# ── teams ──
@router.get("/teams", response_model=list[schemas.TeamRow], tags=["teams"])
@cached
def get_teams(db: DB, scope: ScopeDep, search: Annotated[str | None, Query(max_length=60)] = None,
              min_maps: Annotated[int, Query(ge=1, le=500)] = 1):
    return teams.list_teams(db, scope, search, min_maps)


@router.get("/teams/compare", response_model=schemas.TeamCompareOut, tags=["teams"])
@cached
def get_team_compare(db: DB, scope: ScopeDep, a: Id, b: Id):
    return teams.compare_teams(db, a, b, scope)


@router.get("/teams/{team_id}", response_model=schemas.TeamProfile, tags=["teams"])
@cached
def get_team(db: DB, scope: ScopeDep, team_id: str):
    return teams.team_profile(db, team_id, scope)


@router.get("/teams/{team_id}/rounds", response_model=schemas.RoundsBehind, tags=["teams"])
@cached
def get_team_rounds(db: DB, scope: ScopeDep, team_id: str, metric: Annotated[RoundMetric, Query()],
                    outcome: Annotated[Literal["all", "success", "failure"], Query()] = "all",
                    limit: Annotated[int, Query(ge=1, le=200)] = 50, offset: Annotated[int, Query(ge=0)] = 0):
    return rounds.rounds_behind(db, scope, team_id, metric, reliability.design_effects(db), outcome, limit, offset)


@router.get("/teams/{team_id}/log", response_model=schemas.RoundLog, tags=["teams"])
@cached
def get_team_log(db: DB, scope: ScopeDep, team_id: str):
    return rounds.round_log(db, scope, team_id)


# ── match preparation ──
@router.get("/prep", response_model=schemas.PrepOut, tags=["preparation"])
@cached
def get_prep(db: DB, scope: ScopeDep, us: Id, them: Id):
    return prep.match_prep(db, scope, us, them)


@router.get("/prep/markdown", response_class=PlainTextResponse, tags=["preparation"])
def get_prep_markdown(db: DB, scope: ScopeDep, us: Id, them: Id):
    from app.assistant.tools import describe_scope  # late import: the assistant imports the routes

    plan = get_prep(db=db, scope=scope, us=us, them=them)
    text = prep_export.plan_markdown(plan, describe_scope(scope), sample=meta.holds_sample_data(db))

    def slug(name: str) -> str:
        return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "team"

    filename = f"match-plan-{slug(plan['us']['name'])}-vs-{slug(plan['them']['name'])}.md"
    return PlainTextResponse(text, media_type="text/markdown; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@router.get("/simulation", response_model=schemas.SimulationOut, tags=["preparation"])
@cached
def get_simulation(db: DB, scope: ScopeDep, us: Id, them: Id):
    return simulation.match_simulation(db, scope, us, them)


@router.get("/simulation/check", response_model=schemas.SimulationCheck, tags=["preparation"])
def get_simulation_check(db: DB):
    """How often the simulation was right on past matches. Does not depend on the filters."""
    return simulation.past_check(db)


@router.get("/reliability", response_model=schemas.ReliabilityOut, tags=["preparation"])
@cached
def get_reliability(db: DB, scope: ScopeDep):
    return reliability.reliability(db, scope)


# ── players ──
@router.get("/players", response_model=list[schemas.LeaderboardPlayer], tags=["players"])
@cached
def get_players(db: DB, scope: ScopeDep,
                team: Annotated[str | None, Query(max_length=64)] = None,
                agent: Annotated[str | None, Query(max_length=32)] = None,
                role: Annotated[Literal["Duelist", "Initiator", "Controller", "Sentinel"] | None, Query()] = None,
                search: Annotated[str | None, Query(max_length=60)] = None,
                min_rounds: Annotated[int, Query(ge=0, le=5000)] = 100,
                sort: Annotated[players.SortKey, Query()] = "adr",
                limit: Annotated[int, Query(ge=1, le=2000)] = 100):
    return players.list_players(db, scope, team, agent, role, min_rounds, search, sort, limit)


@router.get("/players/{player_id}", response_model=schemas.PlayerProfile, tags=["players"])
@cached
def get_player(db: DB, scope: ScopeDep, player_id: str):
    return players.player_profile(db, player_id, scope)


# ── matches ──
@router.get("/matches", response_model=schemas.MatchPage, tags=["matches"])
@cached
def get_matches(db: DB, scope: ScopeDep,
                team: Annotated[str | None, Query(max_length=64)] = None,
                opponent: Annotated[str | None, Query(max_length=64)] = None,
                limit: Annotated[int, Query(ge=1, le=100)] = 25,
                offset: Annotated[int, Query(ge=0)] = 0):
    return matches.list_matches(db, scope, team, opponent, limit, offset)


@router.get("/matches/{series_id}", response_model=schemas.SeriesDetail, tags=["matches"])
@cached
def get_series(db: DB, series_id: str):
    return matches.series_detail(db, series_id)


@router.get("/games/{game_id}", response_model=schemas.GameDetail, tags=["matches"])
@cached
def get_game(db: DB, game_id: str):
    return matches.game_detail(db, game_id)


# ── maps ──
@router.get("/maps", response_model=list[schemas.MapSummary], tags=["maps"])
@cached
def get_maps(db: DB, scope: ScopeDep):
    return maps.list_maps(db, scope)


@router.get("/maps/outlines", response_model=list[schemas.MapOutline], tags=["maps"])
def get_map_outlines(db: DB):
    """The floor of every map as an SVG path. Does not depend on the filters."""
    return list(maps.map_outlines(db).values())


@router.get("/maps/{map_name}/geometry", response_model=schemas.MapGeometryOut, tags=["maps"])
@cached
def get_map_geometry(db: DB, map_name: Annotated[str, Path(max_length=24)]):
    return maps.map_geometry(db, map_name.lower())


@router.get("/maps/{map_name}", response_model=schemas.MapDetail, tags=["maps"])
@cached
def get_map(db: DB, scope: ScopeDep, map_name: str):
    return maps.map_detail(db, map_name.lower(), scope)


# ── operator ──
@router.get("/operator", response_model=schemas.OperatorBoard, tags=["operator"])
@cached
def get_operator(db: DB, scope: ScopeDep, team: Annotated[str | None, Query(max_length=64)] = None,
                 min_op_rounds: Annotated[int, Query(ge=1, le=1000)] = 20):
    return operator.leaderboard(db, scope, team, min_op_rounds)


@router.get("/operator/players/{player_id}", response_model=schemas.PlayerOperator, tags=["operator"])
@cached
def get_player_operator(db: DB, scope: ScopeDep, player_id: str):
    return operator.player_operator(db, player_id, scope)


@router.get("/operator/kills", response_model=list[schemas.OpKill], tags=["operator"])
@cached
def get_operator_kills(db: DB, scope: ScopeDep, map_name: Annotated[str, Query(alias="map_name", max_length=24)],
                       team: Annotated[str | None, Query(max_length=64)] = None,
                       player: Annotated[str | None, Query(max_length=64)] = None):
    return operator.operator_kills(db, scope, map_name.lower(), team, player)


# ── utility ──
@router.get("/utility", response_model=schemas.UtilitySummary, tags=["utility"])
@cached
def get_utility(db: DB, scope: ScopeDep,
                team: Annotated[str | None, Query(max_length=64)] = None,
                player: Annotated[str | None, Query(max_length=64)] = None,
                agent: Annotated[str | None, Query(max_length=32)] = None,
                side: Annotated[Literal["attacker", "defender"] | None, Query()] = None):
    return utility.utility_summary(db, scope, team, player, agent, side)


@router.get("/utility/positions", response_model=schemas.UtilityPositions, tags=["utility"])
@cached
def get_utility_positions(db: DB, scope: ScopeDep, map_name: Annotated[str, Query(max_length=24)],
                          ability: Annotated[str | None, Query(max_length=40)] = None,
                          team: Annotated[str | None, Query(max_length=64)] = None,
                          player: Annotated[str | None, Query(max_length=64)] = None,
                          side: Annotated[Literal["attacker", "defender"] | None, Query()] = None,
                          phase: Annotated[Literal["buy", "live", "post_plant", "between"] | None, Query()] = None,
                          precise_only: bool = False,
                          agent: Annotated[str | None, Query(max_length=32)] = None):
    return utility.utility_positions(db, scope, map_name.lower(), ability, team, player, side, phase, precise_only,
                                     agent=agent)
