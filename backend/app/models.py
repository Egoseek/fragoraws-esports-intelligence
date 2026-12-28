"""ORM models. See docs/ARCHITECTURE.md §3 for the table catalogue.

IDs are GRID string IDs. Positions are world-space centimetres. Times are UTC.
"""
from datetime import datetime

from sqlalchemy import (
    ARRAY,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    false,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# ───────────────────────── reference data ─────────────────────────
class Team(Base):
    __tablename__ = "team"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    name: Mapped[str] = mapped_column(String, index=True)
    other_names: Mapped[list[str]] = mapped_column(ARRAY(String), default=list)
    circuit: Mapped[str | None] = mapped_column(String(8))  # 'vct' | 'gc'
    series_count: Mapped[int] = mapped_column(Integer, default=0)
    first_seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Player(Base):
    __tablename__ = "player"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    name: Mapped[str] = mapped_column(String, index=True)
    other_names: Mapped[list[str]] = mapped_column(ARRAY(String), default=list)
    latest_team_id: Mapped[str | None] = mapped_column(ForeignKey("team.id"))
    series_count: Mapped[int] = mapped_column(Integer, default=0)
    first_seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Agent(Base):
    __tablename__ = "agent"
    id: Mapped[str] = mapped_column(String, primary_key=True)  # GRID character id, e.g. 'omen'
    name: Mapped[str] = mapped_column(String)
    role: Mapped[str | None] = mapped_column(String(16))  # static reference; NULL if unknown


# ───────────────────────── matches ─────────────────────────
class Series(Base):
    __tablename__ = "series"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    event: Mapped[str] = mapped_column(String, index=True)
    stage: Mapped[str | None] = mapped_column(String)
    circuit: Mapped[str] = mapped_column(String(8), index=True)
    scheduled_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    format: Mapped[str | None] = mapped_column(String(16))
    valid: Mapped[bool] = mapped_column(Boolean, default=True)
    team1_id: Mapped[str | None] = mapped_column(ForeignKey("team.id"), index=True)
    team2_id: Mapped[str | None] = mapped_column(ForeignKey("team.id"), index=True)
    team1_score: Mapped[int] = mapped_column(SmallInteger, default=0)
    team2_score: Mapped[int] = mapped_column(SmallInteger, default=0)
    winner_team_id: Mapped[str | None] = mapped_column(ForeignKey("team.id"))
    has_supplement: Mapped[bool] = mapped_column(Boolean, default=False)
    low_rate_positions: Mapped[bool | None] = mapped_column(Boolean)
    ingested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Game(Base):
    __tablename__ = "game"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    series_id: Mapped[str] = mapped_column(ForeignKey("series.id", ondelete="CASCADE"), index=True)
    game_number: Mapped[int] = mapped_column(SmallInteger)
    session: Mapped[int] = mapped_column(SmallInteger, default=1)
    map: Mapped[str] = mapped_column(String(16), index=True)
    patch: Mapped[str | None] = mapped_column(String(8))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    duration_s: Mapped[int | None] = mapped_column(Integer)
    winner_team_id: Mapped[str | None] = mapped_column(ForeignKey("team.id"))
    rounds_played: Mapped[int | None] = mapped_column(SmallInteger)
    valid: Mapped[bool] = mapped_column(Boolean, default=True)
    map_min_x: Mapped[float | None] = mapped_column(Float)
    map_min_y: Mapped[float | None] = mapped_column(Float)
    map_max_x: Mapped[float | None] = mapped_column(Float)
    map_max_y: Mapped[float | None] = mapped_column(Float)


class GameTeam(Base):
    __tablename__ = "game_team"
    game_id: Mapped[str] = mapped_column(ForeignKey("game.id", ondelete="CASCADE"), primary_key=True)
    team_id: Mapped[str] = mapped_column(ForeignKey("team.id"), primary_key=True, index=True)
    opponent_id: Mapped[str] = mapped_column(ForeignKey("team.id"))
    won: Mapped[bool] = mapped_column(Boolean)
    score: Mapped[int] = mapped_column(SmallInteger)
    starting_side: Mapped[str | None] = mapped_column(String(8))
    atk_rounds_won: Mapped[int] = mapped_column(SmallInteger, default=0)
    atk_rounds_played: Mapped[int] = mapped_column(SmallInteger, default=0)
    def_rounds_won: Mapped[int] = mapped_column(SmallInteger, default=0)
    def_rounds_played: Mapped[int] = mapped_column(SmallInteger, default=0)
    pistols_won: Mapped[int] = mapped_column(SmallInteger, default=0)
    pistols_played: Mapped[int] = mapped_column(SmallInteger, default=0)
    kills: Mapped[int] = mapped_column(Integer, default=0)
    deaths: Mapped[int] = mapped_column(Integer, default=0)
    first_kills: Mapped[int] = mapped_column(SmallInteger, default=0)
    plants: Mapped[int] = mapped_column(SmallInteger, default=0)
    composition: Mapped[list[str]] = mapped_column(ARRAY(String), default=list)


class GamePlayer(Base):
    __tablename__ = "game_player"
    game_id: Mapped[str] = mapped_column(ForeignKey("game.id", ondelete="CASCADE"), primary_key=True)
    player_id: Mapped[str] = mapped_column(ForeignKey("player.id"), primary_key=True, index=True)
    team_id: Mapped[str] = mapped_column(ForeignKey("team.id"), index=True)
    agent_id: Mapped[str | None] = mapped_column(ForeignKey("agent.id"), index=True)
    rounds: Mapped[int] = mapped_column(SmallInteger, default=0)
    kills: Mapped[int] = mapped_column(SmallInteger, default=0)
    deaths: Mapped[int] = mapped_column(SmallInteger, default=0)
    assists: Mapped[int] = mapped_column(SmallInteger, default=0)
    damage: Mapped[int] = mapped_column(Integer, default=0)
    damage_taken: Mapped[int] = mapped_column(Integer, default=0)
    first_kills: Mapped[int] = mapped_column(SmallInteger, default=0)
    first_deaths: Mapped[int] = mapped_column(SmallInteger, default=0)
    kast_rounds: Mapped[int] = mapped_column(SmallInteger, default=0)
    traded_deaths: Mapped[int] = mapped_column(SmallInteger, default=0)
    trade_kills: Mapped[int] = mapped_column(SmallInteger, default=0)
    hs_kills: Mapped[int] = mapped_column(SmallInteger, default=0)
    head_hits: Mapped[int] = mapped_column(Integer, default=0)
    body_hits: Mapped[int] = mapped_column(Integer, default=0)
    leg_hits: Mapped[int] = mapped_column(Integer, default=0)
    multikills_2: Mapped[int] = mapped_column(SmallInteger, default=0)
    multikills_3: Mapped[int] = mapped_column(SmallInteger, default=0)
    multikills_4: Mapped[int] = mapped_column(SmallInteger, default=0)
    multikills_5: Mapped[int] = mapped_column(SmallInteger, default=0)
    operator_kills: Mapped[int] = mapped_column(SmallInteger, default=0)
    operator_rounds: Mapped[int] = mapped_column(SmallInteger, default=0)
    plants: Mapped[int] = mapped_column(SmallInteger, default=0)
    defuses: Mapped[int] = mapped_column(SmallInteger, default=0)
    casts: Mapped[int] = mapped_column(Integer, default=0)
    weapon_kills: Mapped[dict] = mapped_column(JSONB, default=dict)


class Round(Base):
    __tablename__ = "round"
    game_id: Mapped[str] = mapped_column(ForeignKey("game.id", ondelete="CASCADE"), primary_key=True)
    round_number: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    winner_team_id: Mapped[str | None] = mapped_column(ForeignKey("team.id"))
    win_type: Mapped[str | None] = mapped_column(String(24))
    attacker_team_id: Mapped[str | None] = mapped_column(ForeignKey("team.id"))
    defender_team_id: Mapped[str | None] = mapped_column(ForeignKey("team.id"))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    live_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # end of freezetime
    decided_ms: Mapped[int | None] = mapped_column(Integer)  # one team has won, ms after live_at
    duration_ms: Mapped[int | None] = mapped_column(Integer)  # includes the ~7 s shown after the round is won
    atk_loadout: Mapped[int | None] = mapped_column(Integer)
    def_loadout: Mapped[int | None] = mapped_column(Integer)
    atk_buy: Mapped[str | None] = mapped_column(String(12))
    def_buy: Mapped[str | None] = mapped_column(String(12))
    first_kill_player_id: Mapped[str | None] = mapped_column(String)
    first_death_player_id: Mapped[str | None] = mapped_column(String)
    first_kill_team_id: Mapped[str | None] = mapped_column(String)
    first_kill_ms: Mapped[int | None] = mapped_column(Integer)
    planted: Mapped[bool] = mapped_column(Boolean, default=False)
    plant_ms: Mapped[int | None] = mapped_column(Integer)
    plant_x: Mapped[float | None] = mapped_column(Float)
    plant_y: Mapped[float | None] = mapped_column(Float)
    planter_id: Mapped[str | None] = mapped_column(String)
    site: Mapped[str | None] = mapped_column(String(4))  # inferred, see map_site


class RoundPlayer(Base):
    __tablename__ = "round_player"
    game_id: Mapped[str] = mapped_column(String, primary_key=True)
    round_number: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    player_id: Mapped[str] = mapped_column(String, primary_key=True)
    team_id: Mapped[str] = mapped_column(String)
    side: Mapped[str | None] = mapped_column(String(8))
    agent_id: Mapped[str | None] = mapped_column(String)
    loadout: Mapped[int | None] = mapped_column(Integer)
    money: Mapped[int | None] = mapped_column(Integer)
    primary_weapon: Mapped[str | None] = mapped_column(String(16))
    has_operator: Mapped[bool] = mapped_column(Boolean, default=False)
    kills: Mapped[int] = mapped_column(SmallInteger, default=0)
    deaths: Mapped[int] = mapped_column(SmallInteger, default=0)
    assists: Mapped[int] = mapped_column(SmallInteger, default=0)
    damage: Mapped[int] = mapped_column(Integer, default=0)
    survived: Mapped[bool] = mapped_column(Boolean, default=True)
    traded: Mapped[bool] = mapped_column(Boolean, default=False)
    kast: Mapped[bool] = mapped_column(Boolean, default=False)

    __table_args__ = (
        Index("ix_round_player_player", "player_id"),
        Index("ix_round_player_team", "team_id"),
    )


class Kill(Base):
    __tablename__ = "kill"
    id: Mapped[str] = mapped_column(String, primary_key=True)  # GRID event id
    game_id: Mapped[str] = mapped_column(String, index=True)
    round_number: Mapped[int] = mapped_column(SmallInteger)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    t_ms: Mapped[int | None] = mapped_column(Integer)  # since end of freezetime
    killer_id: Mapped[str] = mapped_column(String)
    victim_id: Mapped[str] = mapped_column(String)
    killer_team_id: Mapped[str | None] = mapped_column(String)
    victim_team_id: Mapped[str | None] = mapped_column(String)
    killer_side: Mapped[str | None] = mapped_column(String(8))
    weapon: Mapped[str | None] = mapped_column(String(24))
    is_first_kill: Mapped[bool] = mapped_column(Boolean, default=False)
    headshot: Mapped[bool | None] = mapped_column(Boolean)
    traded: Mapped[bool] = mapped_column(Boolean, default=False)  # victim's death was traded
    is_trade: Mapped[bool] = mapped_column(Boolean, default=False)  # this kill avenged a teammate
    after_plant: Mapped[bool] = mapped_column(Boolean, default=False)
    killer_x: Mapped[float | None] = mapped_column(Float)
    killer_y: Mapped[float | None] = mapped_column(Float)
    victim_x: Mapped[float | None] = mapped_column(Float)
    victim_y: Mapped[float | None] = mapped_column(Float)
    # Nearest public callout to the position (derived; approximate zone, see map_callout)
    killer_zone: Mapped[str | None] = mapped_column(String(40))
    victim_zone: Mapped[str | None] = mapped_column(String(40))

    __table_args__ = (
        Index("ix_kill_killer_weapon", "killer_id", "weapon"),
        Index("ix_kill_victim", "victim_id"),
    )


class AbilityCast(Base):
    __tablename__ = "ability_cast"
    id: Mapped[str] = mapped_column(String, primary_key=True)  # GRID event id or supplement-derived id
    game_id: Mapped[str] = mapped_column(String, index=True)
    round_number: Mapped[int | None] = mapped_column(SmallInteger)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    t_ms: Mapped[int | None] = mapped_column(Integer)  # since end of freezetime (negative = buy phase)
    phase: Mapped[str] = mapped_column(String(12))  # buy | live | post_plant | between
    player_id: Mapped[str] = mapped_column(String)
    team_id: Mapped[str | None] = mapped_column(String)
    side: Mapped[str | None] = mapped_column(String(8))
    agent_id: Mapped[str | None] = mapped_column(String)
    ability: Mapped[str] = mapped_column(String(32))
    slot: Mapped[str | None] = mapped_column(String(10))
    in_grid: Mapped[bool] = mapped_column(Boolean, default=True)
    x: Mapped[float | None] = mapped_column(Float)
    y: Mapped[float | None] = mapped_column(Float)
    z: Mapped[float | None] = mapped_column(Float)
    view_x: Mapped[float | None] = mapped_column(Float)
    view_y: Mapped[float | None] = mapped_column(Float)
    view_z: Mapped[float | None] = mapped_column(Float)
    pos_source: Mapped[str | None] = mapped_column(String(10))  # supplement | grid
    pos_quality: Mapped[str | None] = mapped_column(String(16))
    zone: Mapped[str | None] = mapped_column(String(40))  # nearest public callout (derived)

    __table_args__ = (
        Index("ix_cast_player_ability", "player_id", "ability"),
        Index("ix_cast_team", "team_id"),
    )


# ───────────────────────── derived + app data ─────────────────────────
class MapSite(Base):
    __tablename__ = "map_site"
    map: Mapped[str] = mapped_column(String(16), primary_key=True)
    site: Mapped[str] = mapped_column(String(4), primary_key=True)
    centroid_x: Mapped[float] = mapped_column(Float)
    centroid_y: Mapped[float] = mapped_column(Float)
    n_plants: Mapped[int] = mapped_column(Integer)
    # 'callout' = named from the nearest public site callout; 'positional' = S1..Sk fallback
    label_source: Mapped[str] = mapped_column(String(12), default="positional")


class MapCallout(Base):
    """Public callout labels (valorant-api.com) in the same world frame as GRID positions."""

    __tablename__ = "map_callout"
    map: Mapped[str] = mapped_column(String(16), primary_key=True)
    super_region: Mapped[str] = mapped_column(String(24), primary_key=True)
    region: Mapped[str] = mapped_column(String(24), primary_key=True)
    x: Mapped[float] = mapped_column(Float)
    y: Mapped[float] = mapped_column(Float)


class MapGeometry(Base):
    """Public minimap metadata: image URL and the world -> image transform."""

    __tablename__ = "map_geometry"
    map: Mapped[str] = mapped_column(String(16), primary_key=True)
    display_name: Mapped[str] = mapped_column(String(32))
    minimap_url: Mapped[str | None] = mapped_column(String(200))
    x_multiplier: Mapped[float | None] = mapped_column(Float)
    y_multiplier: Mapped[float | None] = mapped_column(Float)
    x_scalar_add: Mapped[float | None] = mapped_column(Float)
    y_scalar_add: Mapped[float | None] = mapped_column(Float)


class IngestRun(Base):
    __tablename__ = "ingest_run"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    series_ok: Mapped[int] = mapped_column(Integer, default=0)
    series_failed: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(16), default="running")
    notes: Mapped[str | None] = mapped_column(Text)


class DemoRun(Base):
    """An AI report that a visitor of the public demo has started, and what the visitor wants (app/assistant/gate.py)."""

    __tablename__ = "demo_run"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    paused: Mapped[bool] = mapped_column(Boolean, server_default=false())
    stopped: Mapped[bool] = mapped_column(Boolean, server_default=false())
    seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # the last sign that the page is open


class Report(Base):
    __tablename__ = "report"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(200))
    kind: Mapped[str] = mapped_column(String(16))  # team | player | compare | question
    subject_id: Mapped[str | None] = mapped_column(String)
    params: Mapped[dict] = mapped_column(JSONB, default=dict)
    content_md: Mapped[str] = mapped_column(Text)
    source: Mapped[str] = mapped_column(String(12))  # ai | template
    # Structured report (sections, findings, evidence) and its grounding check.
    content: Mapped[dict | None] = mapped_column(JSONB)
    grounding: Mapped[dict | None] = mapped_column(JSONB)
    model: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
