"""Player tendencies: where a player stands out from other players in the same role.

Both sides of the comparison count only maps played on agents of that role. A tendency is
"higher" or "lower" when two things hold: the gap is at least 15% of the role average, so it is
large enough to plan around, and the 90% interval of the player's figure excludes that average,
so it is unlikely to be noise. The interval treats each map as one unit (`stats.ratio_interval`),
which also works for figures that are not percentages, such as damage per round. A gap of 15% or
more that the interval cannot confirm is "unclear".
"""
from __future__ import annotations

import json
from functools import lru_cache
from typing import NamedTuple

from sqlalchemy.orm import Session

from app.cache import data_version
from app.db import SessionLocal
from app.scope import Scope
from app.sql import rows
from app.stats import MIN_N, ratio_interval

MIN_ROUNDS = 100
MIN_GAP = 0.15


class TendencyMetric(NamedTuple):
    label: str
    count: str  # column in the numerator
    sample: str  # column in the denominator: the sample of the figure
    unit: str
    digits: int


METRICS = {
    "fkpr": TendencyMetric("First kills per round", "first_kills", "rounds", "rounds", 3),
    "fdpr": TendencyMetric("First deaths per round", "first_deaths", "rounds", "rounds", 3),
    "opening_win_rate": TendencyMetric("Opening duel win rate", "first_kills", "opening_duels", "opening duels", 6),
    "kast": TendencyMetric("KAST", "kast_rounds", "rounds", "rounds", 6),
    "adr": TendencyMetric("Average damage per round", "damage", "rounds", "rounds", 1),
    "traded_death_pct": TendencyMetric("Share of deaths that were traded", "traded_deaths", "deaths", "deaths", 6),
    "casts_per_round": TendencyMetric("Ability casts per round after the buy phase", "casts", "rounds", "rounds", 2),
    "hs_kill_pct": TendencyMetric("Final-blow headshot share", "hs_kills", "kills", "kills", 6),
}
COLUMNS = {"rounds": "gp.rounds", "kills": "gp.kills", "deaths": "gp.deaths", "damage": "gp.damage",
           "first_kills": "gp.first_kills", "first_deaths": "gp.first_deaths",
           "opening_duels": "gp.first_kills + gp.first_deaths", "kast_rounds": "gp.kast_rounds",
           "hs_kills": "gp.hs_kills", "traded_deaths": "gp.traded_deaths", "casts": "gp.casts"}
ROLE_FROM = """
    FROM game_player gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
    JOIN agent a ON a.id = gp.agent_id
"""
DIRECTION_ORDER = {"higher": 0, "lower": 0, "unclear": 1, "similar": 2}


@lru_cache(maxsize=32)
def _role_sums_cached(scope_json: str, version: str) -> dict[str, dict]:
    """`version` is only part of the cache key: a new ingest run must not serve the old averages."""
    where, p = Scope(**json.loads(scope_json)).where()
    sums = ", ".join(f"sum({sql}) AS {name}" for name, sql in COLUMNS.items())
    db = SessionLocal()
    try:
        return {r["role"]: r for r in rows(db, f"""
            SELECT a.role, {sums} {ROLE_FROM} WHERE {where} AND a.role IS NOT NULL GROUP BY a.role""", p)}
    finally:
        db.close()


def role_sums(db: Session, peers: Scope) -> dict[str, dict]:
    """role -> summed columns of every map anyone played on that role in the scope."""
    return _role_sums_cached(peers.model_dump_json(), data_version(db))


def compare_with_role(maps: list[dict], peers: dict | None, role: str) -> list[dict]:
    """Tendencies from one row per map (the player) and summed columns (everyone in the role)."""
    rounds = sum(m["rounds"] for m in maps)
    if not peers or rounds < MIN_ROUNDS:
        return []
    out = []
    for key, m in METRICS.items():
        counts, samples = [float(x[m.count]) for x in maps], [float(x[m.sample]) for x in maps]
        n = int(sum(samples))
        if n < MIN_N or not peers[m.sample] or not peers[m.count]:
            continue
        value, average = sum(counts) / n, float(peers[m.count]) / float(peers[m.sample])
        gap = value / average - 1
        interval = ratio_interval(counts, samples)
        if abs(gap) < MIN_GAP:
            direction = "similar"
        elif interval is None or interval[0] <= average <= interval[1]:
            direction = "unclear"
        else:
            direction = "higher" if gap > 0 else "lower"
        out.append({"metric": key, "label": m.label, "value": round(value, m.digits),
                    "low": round(interval[0], m.digits) if interval else None,
                    "high": round(interval[1], m.digits) if interval else None,
                    "peer_value": round(average, m.digits), "peer_group": f"{role}s", "relative_diff": round(gap, 3),
                    "direction": direction, "n": n, "unit": m.unit, "n_rounds": rounds})
    return sorted(out, key=lambda x: (DIRECTION_ORDER[x["direction"]], -abs(x["relative_diff"])))


def player_tendencies(db: Session, player_id: str, role: str | None, scope: Scope, peers: Scope) -> list[dict]:
    if not role:
        return []
    where, p = scope.where()
    columns = ", ".join(f"{sql} AS {name}" for name, sql in COLUMNS.items())
    maps = rows(db, f"SELECT {columns} {ROLE_FROM} WHERE {where} AND gp.player_id = :pid AND a.role = :role",
                {**p, "pid": player_id, "role": role})
    return compare_with_role(maps, role_sums(db, peers).get(role), role)


def role_maps(db: Session, scope: Scope) -> list[dict]:
    """One row per player and map on the player's main role, in playing order (for the reliability checks)."""
    where, p = scope.where()
    columns = ", ".join(f"{sql} AS {name}" for name, sql in COLUMNS.items())
    res = rows(db, f"""
        SELECT gp.player_id, s.circuit, a.role, {columns} {ROLE_FROM} WHERE {where} AND a.role IS NOT NULL
        ORDER BY gp.player_id, s.scheduled_start, g.session, g.game_number""", p)
    totals: dict[tuple[str, str], int] = {}
    for r in res:
        totals[r["player_id"], r["role"]] = totals.get((r["player_id"], r["role"]), 0) + r["rounds"]
    main: dict[str, str] = {}
    for (player, role), n in totals.items():
        if player not in main or n > totals[player, main[player]]:
            main[player] = role
    return [r for r in res if main[r["player_id"]] == r["role"]]
