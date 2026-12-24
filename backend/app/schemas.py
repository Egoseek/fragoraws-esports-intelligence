"""Pydantic response models: the API contract (also the source of the frontend's generated types)."""
from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.assistant.report import Grounding, ScoutingReport


class Model(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ───────────────────────── shared blocks ─────────────────────────
class Metric(Model):
    rate: float | None
    successes: int
    n: int


class ClutchRate(Model):
    opponents: int
    player: Metric
    league: Metric
    verdict: Literal["above", "below", "inconclusive", "insufficient"]


class PlayerStats(Model):
    maps: int
    maps_won: int
    rounds: int
    kills: int
    deaths: int
    assists: int
    kd: float | None
    adr: float | None
    kast: float | None
    kpr: float | None
    fkpr: float | None
    fdpr: float | None
    first_kills: int
    first_deaths: int
    opening_win_rate: float | None
    hs_kill_pct: float | None
    head_hit_pct: float | None
    trade_kills: int
    traded_death_pct: float | None
    multikill_rounds: int
    operator_kills: int
    operator_rounds: int
    casts_per_round: float | None
    plants: int
    defuses: int


class TeamStats(Model):
    maps: int
    maps_won: int
    map_win_rate: float | None
    rounds_played: int
    round_win_rate: float | None
    atk_round_win_rate: float | None
    def_round_win_rate: float | None
    atk_rounds: int
    def_rounds: int
    pistol_win_rate: float | None
    pistols_played: int
    first_kill_rate: float | None
    plant_rate: float | None
    kd: float | None


class StrengthWeakness(Model):
    metric: str
    label: str
    verdict: Literal["strength", "weakness"]
    rate: float
    baseline: float
    n: int
    delta: float


class Breakdown(Model):
    model_config = ConfigDict(extra="allow")
    n: int
    won: int
    rate: float | None


class MapScore(Model):
    game_id: str
    game_number: int
    session: int
    map: str
    valid: bool
    winner_team_id: str | None
    rounds_played: int | None
    team1_score: int | None
    team2_score: int | None


class MatchItem(Model):
    id: str
    scheduled_start: datetime
    event: str
    stage: str | None
    circuit: str
    format: str | None
    valid: bool
    team1_id: str | None
    team1_name: str | None
    team1_score: int
    team2_id: str | None
    team2_name: str | None
    team2_score: int
    winner_team_id: str | None
    maps: list[MapScore] = []


class MatchPage(Model):
    total: int
    limit: int
    offset: int
    items: list[MatchItem]


# ───────────────────────── status / filters ─────────────────────────
class IngestRunOut(Model):
    id: int
    started_at: datetime
    finished_at: datetime | None
    series_ok: int
    series_failed: int
    status: str


class CoverageRow(Model):
    event: str
    circuit: str
    series: int
    games: int
    invalid_games: int | None
    first: datetime
    last: datetime
    has_supplement: bool | None
    low_rate_positions: bool | None


class StatusOut(Model):
    counts: dict[str, int]
    ingest_runs: list[IngestRunOut]
    coverage: list[CoverageRow]
    data_dir_found: bool
    ai_configured: bool
    assistant_model: str | None


class EventOption(Model):
    name: str
    circuit: str
    series: int
    first: date
    last: date


class NamedCount(Model):
    name: str
    games: int


class TeamOption(Model):
    id: str
    name: str
    circuit: str | None


class AgentOption(Model):
    id: str
    name: str
    role: str | None


class PlayerOption(Model):
    id: str
    name: str
    team_id: str | None
    team_name: str | None
    maps: int


class DateRange(Model):
    first: date | None
    last: date | None


class FiltersOut(Model):
    events: list[EventOption]
    maps: list[NamedCount]
    patches: list[str]
    teams: list[TeamOption]
    agents: list[AgentOption]
    players: list[PlayerOption] = []
    date_range: DateRange


# ───────────────────────── overview ─────────────────────────
class Kpis(Model):
    series: int
    games: int
    rounds: int
    teams: int
    players: int
    kills: int
    first: date | None
    last: date | None


class MapFrequency(Model):
    map: str
    games: int
    rounds: int
    atk_round_win_rate: float | None


class LeaderboardPlayer(PlayerStats):
    player_id: str
    name: str
    team_name: str | None = None
    team_id: str | None = None
    top_agents: list[str] = []


class TeamRow(TeamStats):
    team_id: str
    name: str
    circuit: str | None = None
    series: int | None = None
    last_played: datetime | None = None


class AgentMeta(Model):
    agent: str
    name: str
    role: str | None
    picks: int
    wins: int
    pick_rate: float | None
    win_rate: float | None


class Insight(Model):
    kind: Literal["observation", "hypothesis"]
    title: str
    detail: str
    n: int


class OverviewOut(Model):
    kpis: Kpis
    map_frequency: list[MapFrequency]
    recent_matches: list[MatchItem]
    top_players: list[LeaderboardPlayer]
    top_players_min_rounds: int
    team_comparison: list[TeamRow]
    agent_meta: list[AgentMeta]
    insights: list[Insight]


# ───────────────────────── teams ─────────────────────────
class TeamInfo(Model):
    id: str
    name: str
    other_names: list[str]
    circuit: str | None
    first_seen: datetime | None
    last_seen: datetime | None


class TeamSummary(TeamStats):
    series_won: int
    series_lost: int


class MapTeamStats(TeamStats):
    map: str


class Composition(Model):
    map: str | None = None
    composition: list[str]
    played: int
    won: int
    win_rate: float | None


class RosterPlayer(PlayerStats):
    player_id: str
    name: str
    agents: list[str] | None


class TeamAgent(Model):
    agent_id: str
    name: str
    role: str | None
    picks: int
    wins: int


class FormEntry(Model):
    game_id: str
    series_id: str
    scheduled_start: datetime
    event: str
    map: str
    won: bool
    score: int
    opp_score: int
    opponent_id: str
    opponent_name: str


class SiteBreakdown(Model):
    map: str
    site: str
    n: int
    won: int
    rate: float | None


class WinTypes(Model):
    won: list[Breakdown]
    lost: list[Breakdown]


class Sites(Model):
    attack: list[SiteBreakdown]
    defense: list[SiteBreakdown]


class TeamProfile(Model):
    team: TeamInfo
    summary: TeamSummary
    round_metrics: dict[str, Metric]
    baseline_metrics: dict[str, Metric]
    strengths_weaknesses: list[StrengthWeakness]
    maps: list[MapTeamStats]
    economy: list[Breakdown]
    win_types: WinTypes
    sites: Sites
    compositions: list[Composition]
    agents: list[TeamAgent]
    roster: list[RosterPlayer]
    form: list[FormEntry]
    recent_matches: list[MatchItem]


class CompareTeam(Model):
    team_id: str
    name: str
    summary: TeamStats
    round_metrics: dict[str, Metric]
    maps: dict[str, TeamStats]
    strengths_weaknesses: list[StrengthWeakness]


class MapMatrixRow(Model):
    map: str
    a: TeamStats | None
    b: TeamStats | None


class TeamCompareOut(Model):
    teams: list[CompareTeam]
    head_to_head: list[MatchItem]
    map_matrix: list[MapMatrixRow]
    baseline_metrics: dict[str, Metric]


# ───────────────────────── players ─────────────────────────
class PlayerInfo(Model):
    id: str
    name: str
    other_names: list[str]
    latest_team_id: str | None
    latest_team_name: str | None
    first_seen: datetime | None
    last_seen: datetime | None


class AgentStats(PlayerStats):
    agent_id: str | None
    agent_name: str | None
    role: str | None
    win_rate: float | None


class MapPlayerStats(PlayerStats):
    map: str
    win_rate: float | None


class SideSplit(Model):
    side: str | None
    rounds: int
    kd: float | None
    adr: float | None
    kast: float | None
    round_win_rate: float | None
    operator_round_share: float | None


class TrendPoint(PlayerStats):
    series_id: str
    date: datetime
    event: str
    opponent: str | None


class WeaponKills(Model):
    weapon: str
    kills: int
    headshots: int
    first_kills: int


class AbilityUse(Model):
    ability: str
    agent_id: str | None
    slot: str | None
    casts: int
    per_round: float | None


class Tendency(Model):
    metric: str
    label: str
    value: float
    peer_value: float
    peer_group: str
    relative_diff: float
    direction: Literal["higher", "lower", "similar"]
    n_rounds: int


class PlayerProfile(Model):
    player: PlayerInfo
    main_role: str | None
    totals: PlayerStats
    agents: list[AgentStats]
    maps: list[MapPlayerStats]
    sides: list[SideSplit]
    trend: list[TrendPoint]
    weapons: list[WeaponKills]
    abilities: list[AbilityUse]
    tendencies: list[Tendency]
    clutch: list[ClutchRate]


# ───────────────────────── matches ─────────────────────────
class H2H(Model):
    id: str
    scheduled_start: datetime
    event: str
    team1_id: str | None
    team1_score: int
    team2_id: str | None
    team2_score: int
    winner_team_id: str | None


class SeriesMap(Model):
    game_id: str
    game_number: int
    session: int
    map: str
    patch: str | None
    valid: bool
    started_at: datetime | None
    duration_s: int | None
    rounds_played: int | None
    winner_team_id: str | None
    team1_score: int | None
    team2_score: int | None


class SeriesDetail(Model):
    id: str
    event: str
    stage: str | None
    circuit: str
    scheduled_start: datetime
    format: str | None
    valid: bool
    team1_id: str | None
    team1_name: str | None
    team1_score: int
    team2_id: str | None
    team2_name: str | None
    team2_score: int
    winner_team_id: str | None
    has_supplement: bool
    low_rate_positions: bool | None
    maps: list[SeriesMap]
    head_to_head: list[H2H]


class GameTeamOut(Model):
    team_id: str
    name: str
    opponent_id: str
    won: bool
    score: int
    starting_side: str | None
    atk_rounds_won: int
    atk_rounds_played: int
    def_rounds_won: int
    def_rounds_played: int
    pistols_won: int
    pistols_played: int
    kills: int
    deaths: int
    first_kills: int
    plants: int
    composition: list[str]


class BoxScore(PlayerStats):
    player_id: str
    name: str
    team_id: str
    agent_id: str | None
    agent_name: str | None
    agent_role: str | None
    weapon_kills: dict[str, int]


class RoundOut(Model):
    round_number: int
    winner_team_id: str | None
    win_type: str | None
    attacker_team_id: str | None
    defender_team_id: str | None
    duration_ms: int | None
    atk_loadout: int | None
    def_loadout: int | None
    atk_buy: str | None
    def_buy: str | None
    first_kill_player_id: str | None
    first_death_player_id: str | None
    first_kill_team_id: str | None
    first_kill_ms: int | None
    planted: bool
    plant_ms: int | None
    site: str | None
    plant_x: float | None
    plant_y: float | None


class KillOut(Model):
    id: str
    round_number: int
    t_ms: int | None
    killer_id: str
    victim_id: str
    killer_team_id: str | None
    killer_side: str | None
    weapon: str | None
    is_first_kill: bool
    headshot: bool | None
    traded: bool
    is_trade: bool
    after_plant: bool
    killer_x: float | None
    killer_y: float | None
    victim_x: float | None
    victim_y: float | None
    killer_zone: str | None = None
    victim_zone: str | None = None


class SiteCentroid(Model):
    site: str
    centroid_x: float
    centroid_y: float
    n_plants: int
    label_source: Literal["callout", "positional"] = "positional"


class Callout(Model):
    """Public map callout (valorant-api.com), same world frame as GRID positions."""
    super_region: str
    region: str
    zone: str
    x: float
    y: float


class GameSummary(Model):
    rounds: int
    plants: int
    first_blood_conversion: dict[str, float | None]


class GameDetail(Model):
    id: str
    series_id: str
    game_number: int
    session: int
    map: str
    patch: str | None
    started_at: datetime | None
    duration_s: int | None
    rounds_played: int | None
    winner_team_id: str | None
    valid: bool
    map_min_x: float | None
    map_min_y: float | None
    map_max_x: float | None
    map_max_y: float | None
    event: str
    stage: str | None
    scheduled_start: datetime
    circuit: str
    low_rate_positions: bool | None
    teams: list[GameTeamOut]
    players: list[BoxScore]
    rounds: list[RoundOut]
    kills: list[KillOut]
    sites: list[SiteCentroid]
    callouts: list[Callout] = []
    summary: GameSummary


# ───────────────────────── maps ─────────────────────────
class MapSummary(Model):
    map: str
    games: int
    rounds: int
    avg_rounds_per_game: float | None
    atk_round_win_rate: float | None
    pistol_atk_win_rate: float | None
    plant_rate: float | None
    post_plant_atk_win_rate: float | None
    win_types: dict[str, int]


class Point(Model):
    x: float
    y: float


class SiteStats(Model):
    site: str
    plants: int
    atk_won: int
    avg_plant_ms: int | None
    post_plant_atk_win_rate: float | None
    centroid: Point | None


class MapAgent(Model):
    agent_id: str
    name: str
    role: str | None
    picks: int
    wins: int
    pick_rate: float | None
    win_rate: float | None


class KillPoint(Model):
    killer_x: float | None
    killer_y: float | None
    victim_x: float | None
    victim_y: float | None
    killer_side: str | None
    weapon: str | None = None
    is_first_kill: bool
    killer_zone: str | None = None
    victim_zone: str | None = None


class ZoneKills(Model):
    zone: str
    kills: int
    atk_kills: int
    first_kills: int
    atk_first_kills: int
    post_plant_kills: int
    share: float | None
    atk_share: float | None
    atk_first_kill_share: float | None


class PlantPoint(Model):
    x: float
    y: float
    site: str | None
    atk_won: bool | None


class Bounds(Model):
    min_x: float | None
    min_y: float | None
    max_x: float | None
    max_y: float | None


class MapDetail(Model):
    map: str
    summary: MapSummary | None
    sites: list[SiteStats]
    teams: list[TeamRow]
    agents: list[MapAgent]
    compositions: list[Composition]
    kills: list[KillPoint]
    plants: list[PlantPoint]
    bounds: Bounds | None
    sites_inferred: bool = True
    site_label_source: Literal["callout", "positional"] | None = None
    zones: list[ZoneKills] = []
    callouts: list[Callout] = []


class MapGeometryOut(Model):
    map: str
    callouts: list[Callout]
    sites: list[SiteCentroid]
    bounds: Bounds | None
    site_label_source: Literal["callout", "positional"] | None


# ───────────────────────── operator ─────────────────────────
class OpBlock(Model):
    rounds: int
    op_rounds: int
    op_round_share: float | None
    op_kills: int
    op_first_kills: int
    op_kills_per_op_round: float | None
    op_round_kd: float | None
    op_round_win_rate: float | None
    op_round_deaths: int
    op_round_survival: float | None


class OpPlayer(OpBlock):
    player_id: str
    name: str
    team_name: str | None


class OpTeam(Model):
    team_id: str
    name: str
    team_rounds: int
    rounds_with_op: int
    op_round_share: float | None


class OpMap(Model):
    map: str
    team_rounds: int
    with_op: int
    op_round_share: float | None


class OperatorBoard(Model):
    players: list[OpPlayer]
    teams: list[OpTeam]
    maps: list[OpMap]
    min_op_rounds: int


class OpKeyed(OpBlock):
    key: str | None


class TimingBucket(Model):
    bucket_start_s: int
    kills: int


class OpKill(Model):
    map: str | None = None
    killer_id: str | None = None
    killer_x: float
    killer_y: float
    victim_x: float | None
    victim_y: float | None
    killer_side: str | None
    is_first_kill: bool
    t_ms: int | None
    killer_zone: str | None = None
    victim_zone: str | None = None


class OpZone(Model):
    map: str
    side: str | None
    zone: str
    kills: int
    first_kills: int
    share: float | None


class PlayerRef(Model):
    id: str
    name: str
    latest_team_id: str | None


class WeaponCount(Model):
    weapon: str
    kills: int


class PlayerOperator(Model):
    player: PlayerRef
    summary: OpBlock
    maps: list[OpKeyed]
    sides: list[OpKeyed]
    kill_timing: list[TimingBucket]
    kills: list[OpKill]
    zones: list[OpZone] = []
    other_snipers: list[WeaponCount]
    notes: list[str]


# ───────────────────────── utility ─────────────────────────
class AbilityStats(Model):
    agent_id: str
    agent_name: str | None
    ability: str
    slot: str | None
    casts: int
    buy: int
    live: int
    post_plant: int
    between: int
    attack: int
    defense: int
    casts_in_won_rounds: int
    agent_rounds: int
    per_round: float | None
    per_round_won: float | None
    per_round_lost: float | None
    median_t_s: float | None


class TimingRow(Model):
    ability: str
    bucket_s: int
    casts: int


class SeriesUsage(Model):
    series_id: str
    scheduled_start: datetime
    event: str
    player_rounds: int
    casts: int
    casts_per_player_round: float | None


class OpeningPattern(Model):
    side: str
    sequence: str
    rounds: int
    won: int
    win_rate: float | None
    share_of_side_rounds: float | None
    median_first_kill_ms: float | None


class UtilitySummary(Model):
    abilities: list[AbilityStats]
    timing: list[TimingRow]
    per_series: list[SeriesUsage]
    opening_patterns: list[OpeningPattern]
    filters: dict[str, str | None]


class CastPoint(Model):
    x: float
    y: float
    view_x: float | None
    view_y: float | None
    ability: str
    agent_id: str | None
    side: str | None
    phase: str
    t_ms: int | None
    pos_source: str | None
    zone: str | None = None
    low_rate: bool


class ZoneCasts(Model):
    zone: str
    casts: int
    attack: int
    defense: int
    share: float | None


class UtilityPositions(Model):
    map: str
    points: list[CastPoint]
    count: int
    total: int
    zones: list[ZoneCasts]
    low_rate_share: float | None


# ───────────────────────── assistant & reports ─────────────────────────
ReportKind = Literal["team", "player", "compare", "question"]


class AssistantStatus(Model):
    mode: Literal["claude", "template"]
    credential_source: str | None
    model: str
    effort: str
    refusal_fallbacks: bool
    data_notice: str


class TokenUsage(Model):
    input_tokens: int
    output_tokens: int
    cache_read_input_tokens: int
    cache_creation_input_tokens: int


class AssistantRunResult(Model):
    """Payload of the `report` event on POST /assistant/run."""
    report: ScoutingReport
    grounding: Grounding
    markdown: str
    source: Literal["ai", "template"]
    model: str | None
    served_by: str | None
    turns: int
    tool_calls: int
    usage: TokenUsage | None
    kind: ReportKind
    subject_id: str | None
    params: dict
    scope_text: str
    created_at: datetime


class ReportIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=1, max_length=200)
    kind: ReportKind
    subject_id: str | None = Field(None, max_length=140)
    params: dict = {}
    report: ScoutingReport
    grounding: Grounding | None = None
    source: Literal["ai", "template"]
    model: str | None = Field(None, max_length=64)
    scope_text: str | None = Field(None, max_length=300)


class ReportSummary(Model):
    id: int
    title: str
    kind: str
    subject_id: str | None
    source: str
    model: str | None
    created_at: datetime
    figures_checked: int | None = None
    figures_matched: int | None = None


class ReportOut(ReportSummary):
    params: dict
    report: ScoutingReport | None
    grounding: Grounding | None
    content_md: str
