"""Pydantic response models: the API contract (also the source of the frontend's generated types)."""
from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.assistant.report import Grounding, ScoutingReport

Circuit = Literal["all", "vct", "gc"]


class Model(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ───────────────────────── shared blocks ─────────────────────────
class Metric(Model):
    rate: float | None
    successes: int
    n: int


class RateInterval(Metric):
    """A rate with its 90% interval (see docs/METHODOLOGY.md section 4)."""
    low: float | None
    high: float | None


class RateGap(Model):
    """First team's rate minus the second's, with a 90% interval."""
    diff: float
    low: float
    high: float
    verdict: Literal["first", "second", "inconclusive", "insufficient"]


class OpPresence(Model):
    """Team-rounds in which at least one player held an Operator when the buy phase ended."""
    team_rounds: int
    with_op: int
    op_round_share: float | None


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
    # Rounds with a first kill. A few rounds end without any kill.
    first_kill_rounds: int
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
    replay_counted: bool  # the score includes a round that was replayed, so it is not the official one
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


class MeetingLineup(Model):
    team_id: str
    same: int = Field(description="Players of the team's latest five who also played in this series")
    others: list[str] = Field(description="Players of this series who are not in the latest five")


class Meeting(MatchItem):
    """An earlier series between two teams. A record against another line-up says less about the next match."""
    lineups: list[MeetingLineup] = []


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
    low_rate_series: int = Field(description="Series whose player positions were recorded only about once per second")


class StatusOut(Model):
    sample_data: bool = Field(description="True when the database holds the fictional sample, not GRID data")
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
    atk_low: float | None
    atk_high: float | None
    favors: Literal["attack", "defense"] | None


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
    unit: str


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
    last_played: datetime
    in_rotation: bool = Field(description="The team's circuit still played this map in the last 45 days of the data")


class Composition(Model):
    map: str | None = None
    composition: list[str]
    played: int
    won: int
    win_rate: float | None
    last_played: datetime | None = None


class RosterPlayer(PlayerStats):
    player_id: str
    name: str
    agents: list[str] | None = Field(description="Most played first")
    last_played: datetime = Field(description="Latest map for this team, whatever the map or event filter")
    recent_maps: int = Field(description="Maps played among the team's latest ones (see roster_recent_maps)")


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
    round_metrics: dict[str, RateInterval]
    baseline_metrics: dict[str, Metric]
    baseline_circuit: Circuit = Field(description="Whose average the team is compared with: its own circuit")
    strengths_weaknesses: list[StrengthWeakness]
    maps: list[MapTeamStats]
    economy: list[Breakdown]
    win_types: WinTypes
    sites: Sites
    compositions: list[Composition]
    agents: list[TeamAgent]
    roster: list[RosterPlayer]
    roster_recent_maps: int = Field(description="How many of the team's latest maps `recent_maps` looks at")
    form: list[FormEntry]
    recent_matches: list[MatchItem]


class CompareTeam(Model):
    team_id: str
    name: str
    summary: TeamStats
    round_metrics: dict[str, RateInterval]
    baseline_metrics: dict[str, Metric]
    baseline_circuit: Circuit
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
    gaps: dict[str, RateGap]


class RoundBehind(Model):
    """One round in the sample of a team's round metric."""
    game_id: str
    series_id: str
    round_number: int
    scheduled_start: datetime
    event: str
    map: str
    opponent_id: str | None
    opponent_name: str | None
    side: Literal["attacker", "defender"]
    success: bool
    won: bool
    buy: str | None
    opp_buy: str | None
    first_kill: bool | None
    planted: bool
    site: str | None
    win_type: str | None


class SideRate(RateInterval):
    side: Literal["attacker", "defender"]
    league: float | None = Field(description="Average of the team's own circuit on the same side")
    verdict: Literal["above", "below", "inconclusive", "insufficient"]


class RoundsBehind(Model):
    team_id: str
    team_name: str
    metric: str
    label: str
    total: Metric
    by_side: list[SideRate] = Field(description="Attack and defense; empty for a metric that exists on one side only")
    baseline_circuit: Circuit
    outcome: Literal["all", "success", "failure"]
    matching: int
    limit: int
    offset: int
    items: list[RoundBehind]


# ───────────────────────── match preparation ─────────────────────────
class PrepPlayer(PlayerStats):
    player_id: str
    name: str
    agents: list[str]
    tags: list[Literal["opener", "first_to_die", "damage", "operator"]]


class PrepComp(Model):
    map: str
    composition: list[str]
    played: int
    won: int
    last_played: datetime


class PrepOperator(Model):
    team: OpPresence
    league: OpPresence


class PrepTeam(Model):
    team_id: str
    name: str
    circuit: str | None
    maps: int
    maps_won: int
    rounds: int
    rounds_won: int
    last_played: datetime | None
    baseline_circuit: Circuit
    operator: PrepOperator
    lineup: list[PrepPlayer]
    comps: list[PrepComp]


class MatchupSide(RateInterval):
    metric: str
    label: str
    league: float | None
    verdict: Literal["above", "below", "inconclusive", "insufficient"]
    recent: Metric


class Matchup(Model):
    key: str
    title: str
    read: str | None = Field(description="Tactical read of the lean; a hypothesis, never an observation")
    us: MatchupSide
    them: MatchupSide
    lean: Literal["us", "them", "clash", "even", "unknown"]
    signals: int = Field(description="How many of the two teams' flags support the lean (0-2)")
    combined_gap: float | None = Field(description="(our rate - league) minus (their rate - league); for sorting only")


class PrepMapTeam(TeamStats):
    rounds_won: int
    last_played: datetime
    recent_series: int


class PrepMap(Model):
    map: str
    us: PrepMapTeam | None
    them: PrepMapTeam | None
    gap: RateGap | None
    edge: Literal["us", "them", "even", "unknown"]
    in_rotation: bool
    league_last_played: datetime | None


class PrepSite(Model):
    map: str
    site: str
    their_plants: Metric
    our_retakes: Metric
    our_plants: Metric
    their_retakes: Metric


class PrepOut(Model):
    us: PrepTeam
    them: PrepTeam
    matchups: list[Matchup]
    maps: list[PrepMap]
    sites: list[PrepSite]
    head_to_head: list[Meeting]
    recent_maps: int
    recent_series: int
    min_maps: int
    rotation_days: int


class IntervalCheck(Model):
    """Share of random half-splits of the same maps that a rule calls different; `target` is what 90% should give."""
    checks: int
    target: float
    plain: float | None = Field(description="Without the correction (teams) or the 15% rule alone (players)")
    adjusted: float | None = Field(description="The rule the app uses")


class FlagSummary(Model):
    n: int
    same_direction: int
    rate: float | None
    gap_before: float | None
    gap_after: float | None


class Backtest(Model):
    subjects: int
    min_maps: int
    flagged: FlagSummary
    not_flagged: FlagSummary


class ReliabilityCheck(Model):
    interval_check: IntervalCheck
    backtest: Backtest


class ReliabilityOut(Model):
    design_effects: dict[str, float]
    teams: ReliabilityCheck
    players: ReliabilityCheck


# ───────────────────────── every round of a team ─────────────────────────
class LoggedMap(Model):
    game_id: str
    series_id: str
    map: str
    scheduled_start: datetime
    opponent_id: str
    opponent_name: str
    won: bool
    own: int
    other: int
    rounds: str = Field(description="One letter per round: A/a attack won/lost, D/d defense won/lost")


class RoundLog(Model):
    team_id: str
    name: str
    maps: list[LoggedMap] = Field(description="In playing order, the oldest first")


# ───────────────────────── simulated matches ─────────────────────────
class TeamRating(Model):
    """Share of rounds the team would win against an average team of its circuit, with a 90% interval."""
    rate: float
    low: float
    high: float
    rank: int
    teams: int


class SimulatedTeam(Model):
    team_id: str
    name: str
    rating: TeamRating | None


class SimulatedResult(Model):
    us: int
    them: int
    matches: int


class SimulatedMap(Model):
    map: str
    played: int
    won: int = Field(description="Times we won it")
    rounds_us: int
    rounds_them: int


class SimulatedScore(Model):
    map: str
    us: int
    them: int


class SimulationTraining(Model):
    maps: int
    rounds: int
    teams: int


class SimulationOut(Model):
    us: SimulatedTeam
    them: SimulatedTeam
    available: bool
    reason: str | None = Field(description="Why there is no simulation, for example two circuits that never meet")
    circuit: Circuit
    best_of: int | None
    matches: int
    results: list[SimulatedResult] = Field(description="From our clearest win to theirs")
    maps: list[SimulatedMap]
    outcomes: str = Field(description="One digit per match in the order of the simulation: the index in `results`")
    margins: list[int] = Field(description="Our rounds minus theirs, one number per match")
    samples: list[list[SimulatedScore]] = Field(description="The scores of the first matches")
    trained_on: SimulationTraining | None


class SimulationBin(Model):
    low: float
    high: float
    matches: int
    said: float
    right: float


class SimulationCheck(Model):
    """Past matches, each simulated only from the matches before it: the chance of the favorite, and how often it won."""
    matches: int
    said: float | None
    right: float | None
    bins: list[SimulationBin]


# ───────────────────────── players ─────────────────────────
class PlayerInfo(Model):
    id: str
    name: str
    other_names: list[str]
    latest_team_id: str | None
    latest_team_name: str | None
    first_seen: datetime | None
    last_seen: datetime | None


class PlayerTeam(Model):
    team_id: str
    name: str
    rounds: int
    last_played: datetime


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
    buy_casts: int = Field(description="Uses during the buy phase; `casts` and `per_round` include them")
    per_round: float | None


class Tendency(Model):
    """A player's figure on their main role, next to the average of everyone in that role."""
    metric: str
    label: str
    value: float
    low: float | None
    high: float | None
    peer_value: float
    peer_group: str
    relative_diff: float
    direction: Literal["higher", "lower", "unclear", "similar"]
    n: int
    unit: str
    n_rounds: int = Field(description="Rounds on the main role in scope")


class PlayerProfile(Model):
    player: PlayerInfo
    teams: list[PlayerTeam] = Field(description="Teams these figures were played for, latest first")
    main_role: str | None
    totals: PlayerStats
    agents: list[AgentStats]
    maps: list[MapPlayerStats]
    sides: list[SideSplit]
    trend: list[TrendPoint]
    weapons: list[WeaponKills]
    abilities: list[AbilityUse]
    baseline_circuit: Circuit = Field(description="Whose players the tendencies and clutch rates are compared with")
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
    replay_counted: bool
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
    replay_counted: bool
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
    # Its 90% interval, and the side that wins clearly more than half of the rounds.
    atk_low: float | None
    atk_high: float | None
    favors: Literal["attack", "defense"] | None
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


class MapTotals(Model):
    """Events with a position; the plotted points are a random sample of them."""
    deaths: int
    first_kills: int
    plants: int


class MapDetail(Model):
    map: str
    summary: MapSummary | None
    sites: list[SiteStats]
    teams: list[TeamRow]
    agents: list[MapAgent]
    compositions: list[Composition]
    kills: list[KillPoint]
    first_kills: list[KillPoint]
    plants: list[PlantPoint]
    totals: MapTotals
    bounds: Bounds | None
    sites_inferred: bool = True
    site_label_source: Literal["callout", "positional"] | None = None
    zones: list[ZoneKills] = []
    zone_min_deaths: int
    callouts: list[Callout] = []


class OutlineSite(Model):
    site: str
    x: int
    y: int


class MapOutline(Model):
    """The floor as an SVG path in a box of `width` x `height` units, drawn from logged positions.

    A world position (x, y) is at ((x - min_x) / unit, (max_y - y) / unit) in the drawing.
    """
    map: str
    path: str
    width: int
    height: int
    min_x: float
    max_y: float
    unit: float
    sites: list[OutlineSite]


class MapGeometryOut(Model):
    map: str
    callouts: list[Callout]
    sites: list[SiteCentroid]
    bounds: Bounds | None
    site_label_source: Literal["callout", "positional"] | None
    outline: MapOutline | None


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


class OpReference(OpPresence):
    circuit: Circuit


class OperatorBoard(Model):
    players: list[OpPlayer]
    teams: list[OpTeam]
    maps: list[OpMap]
    league: OpReference = Field(description="All teams in scope, or the selected team's circuit")
    total_op_kills: int = Field(description="Operator kills by every player, listed or not")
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


class Ultimates(Model):
    """Ultimates per 100 rounds, only for agents whose ultimate GRID logs as an ability use."""
    casts: int
    player_rounds: int
    per_100_rounds: float | None
    agents_not_logged: list[str]


class UtilitySummary(Model):
    abilities: list[AbilityStats]
    ultimates: Ultimates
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
    needs_code: bool  # the public demo: the AI works only with an access code


class AccessOut(Model):
    reports_left: int


class PauseIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    paused: bool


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
