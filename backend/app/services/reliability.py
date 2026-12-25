"""How far the team flags and player tendencies can be trusted, measured on the data itself.

Three measurements, all from counts per map:
  * design effects: how much wider an interval must be because rounds on one map are related;
  * an interval check: two random halves of one team's (or player's) maps share the same true
    rate, so a 90% rule should call them different in about 10% of cases;
  * a backtest: flag each team (or player) on the first half of its maps, then look at the second.
"""
from __future__ import annotations

import math
from functools import lru_cache

import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from app.cache import data_version
from app.db import SessionLocal
from app.scope import Scope, peer_scope
from app.services.rounds import PLAYING_ORDER, metric_masks, team_rounds_df
from app.services.tendencies import METRICS as TENDENCY_METRICS
from app.services.tendencies import MIN_GAP, role_maps, role_sums
from app.sql import rows
from app.stats import MIN_N, compare_to_baseline, difference_interval, ratio_interval

MIN_MAPS_PER_TEAM = 5
MIN_TEAM_MAPS = 50
# Used when there are too few maps to measure: about the largest effect found in the full corpus.
FALLBACK_EFFECT = 2.0
BACKTEST_MIN_MAPS = 20
CHECK_SPLITS = 20
TENDENCY_SPLITS = 5


def per_map_counts(df: pd.DataFrame) -> dict[str, pd.DataFrame]:
    """metric -> one row per (team, map played): successes `s`, sample `n`, in the team's playing order."""
    out = {}
    if df.empty:
        return out
    keys = df[["team_id", *PLAYING_ORDER, "game_id"]]
    for metric, (success, sample) in metric_masks(df).items():
        q = (keys.assign(s=(success & sample).astype(int), n=sample.astype(int))
             .groupby(["team_id", *PLAYING_ORDER, "game_id"])[["s", "n"]].sum().reset_index())
        out[metric] = q.sort_values(["team_id", *PLAYING_ORDER], ignore_index=True)
    return out


def measure_design_effects(counts: dict[str, pd.DataFrame]) -> dict[str, float]:
    """Map-clustered variance of a team's rate over its binomial variance, pooled over teams; at least 1."""
    out = {}
    for metric, q in counts.items():
        q = q[q["n"] > 0]
        by_team = q.groupby("team_id")
        size = by_team["n"].transform("size")
        rate = by_team["s"].transform("sum") / by_team["n"].transform("sum")
        keep = size >= MIN_MAPS_PER_TEAM
        if keep.sum() < MIN_TEAM_MAPS:
            out[metric] = FALLBACK_EFFECT
            continue
        clustered = (size / (size - 1).clip(lower=1) * (q["s"] - rate * q["n"]) ** 2)[keep].sum()
        binomial = (q["n"] * rate * (1 - rate))[keep].sum()
        out[metric] = round(max(1.0, float(clustered / binomial)), 2) if binomial > 0 else FALLBACK_EFFECT
    return out


@lru_cache(maxsize=4)
def _effects_cached(version: str) -> dict[str, float]:
    db = SessionLocal()
    try:
        return measure_design_effects(per_map_counts(team_rounds_df(db, Scope())))
    finally:
        db.close()


def design_effects(db: Session) -> dict[str, float]:
    """One factor per round metric, measured on every valid game (a scope can be too small to measure it)."""
    return _effects_cached(data_version(db))


def check_intervals(counts: dict[str, pd.DataFrame], effects: dict[str, float]) -> dict:
    """Share of random half-splits of one team's maps that the 90% rule calls different (should be about 10%)."""
    rng = np.random.default_rng(2026)
    hits = {"plain": 0, "adjusted": 0}
    checks = 0
    for metric, q in counts.items():
        for _, t in q[q["n"] > 0].groupby("team_id"):
            if len(t) < BACKTEST_MIN_MAPS:
                continue
            half = rng.random((CHECK_SPLITS, len(t))) < 0.5
            s, n = t["s"].to_numpy(), t["n"].to_numpy()
            k1, n1 = half @ s, half @ n
            for a, b, c, d in zip(k1, n1, s.sum() - k1, n.sum() - n1, strict=True):
                if min(b, d) < MIN_N:
                    continue
                checks += 1
                for rule, effect in (("plain", 1.0), ("adjusted", effects.get(metric, 1.0))):
                    lo, hi = difference_interval(int(a), int(b), int(c), int(d), design_effect=effect)
                    hits[rule] += int(lo > 0 or hi < 0)
    return {"checks": checks, "target": 0.1, **{k: round(v / checks, 6) if checks else None for k, v in hits.items()}}


def _summary(results: list[tuple[bool, float, float]]) -> dict:
    n = len(results)
    same = sum(r[0] for r in results)
    return {"n": n, "same_direction": same, "rate": round(same / n, 6) if n else None,
            "gap_before": round(sum(r[1] for r in results) / n, 6) if n else None,
            "gap_after": round(sum(r[2] for r in results) / n, 6) if n else None}


def backtest_flags(counts: dict[str, pd.DataFrame], effects: dict[str, float],
                   circuits: dict[str, str] | None = None) -> dict:
    """Do flags from a team's earlier maps still point the same way in its later maps?

    `gap_before` is the average distance from the circuit's rate in the earlier half, `gap_after`
    the distance kept in the same direction in the later half. As in the app, a team is compared
    with its own circuit (`circuits`: team id -> circuit).
    """
    circuits = circuits or {}
    flagged: list[tuple[bool, float, float]] = []
    other: list[tuple[bool, float, float]] = []
    teams = set()
    for metric, q in counts.items():
        totals = q.groupby(q["team_id"].map(lambda x: circuits.get(x, "")))[["s", "n"]].sum()
        for team, t in q.groupby("team_id"):
            peers = totals.loc[circuits.get(team, "")]
            if len(t) < BACKTEST_MIN_MAPS or not peers["n"]:
                continue
            league = float(peers["s"] / peers["n"])
            early, late = t.iloc[:len(t) // 2], t.iloc[len(t) // 2:]
            k1, n1, k2, n2 = (int(x) for x in (early["s"].sum(), early["n"].sum(), late["s"].sum(), late["n"].sum()))
            if min(n1, n2) < MIN_N:
                continue
            teams.add(team)
            before, after = k1 / n1 - league, k2 / n2 - league
            sign = 1 if before > 0 else -1
            verdict = compare_to_baseline(k1, n1, league, design_effect=effects.get(metric, 1.0))
            (flagged if verdict in ("above", "below") else other).append((before * after > 0, abs(before), sign * after))
    return {"subjects": len(teams), "min_maps": BACKTEST_MIN_MAPS, "flagged": _summary(flagged),
            "not_flagged": _summary(other)}


def check_tendencies(maps: list[dict], sums: dict[tuple[str, str], dict]) -> dict:
    """The same two checks for player tendencies; gaps are relative to the role average.

    `sums` holds the summed columns per (circuit, role), the same average as on the player pages.
    `plain` is a gap of 15% alone, `adjusted` the map-based interval that must confirm it.
    """
    rng = np.random.default_rng(2026)
    players: dict[str, list[dict]] = {}
    for m in maps:
        players.setdefault(m["player_id"], []).append(m)
    checks, hits = 0, {"plain": 0, "adjusted": 0}
    flagged: list[tuple[bool, float, float]] = []
    other: list[tuple[bool, float, float]] = []
    subjects = set()
    for metric in TENDENCY_METRICS.values():
        average = {k: float(s[metric.count] or 0) / max(1.0, float(s[metric.sample] or 0)) for k, s in sums.items()}
        for player, ms in players.items():
            if len(ms) < BACKTEST_MIN_MAPS:
                continue
            c = np.array([float(m[metric.count]) for m in ms])
            n = np.array([float(m[metric.sample]) for m in ms])
            for _ in range(TENDENCY_SPLITS):
                half = rng.random(len(ms)) < 0.5
                if min(n[half].sum(), n[~half].sum()) < MIN_N:
                    continue
                a, b = c[half].sum() / n[half].sum(), c[~half].sum() / n[~half].sum()
                lo_a, hi_a = ratio_interval(list(c[half]), list(n[half])) or (0.0, 1.0)
                lo_b, hi_b = ratio_interval(list(c[~half]), list(n[~half])) or (0.0, 1.0)
                checks += 1
                hits["plain"] += int(b > 0 and abs(a / b - 1) >= MIN_GAP)
                hits["adjusted"] += int(abs(a - b) > math.hypot((hi_a - lo_a) / 2, (hi_b - lo_b) / 2))
            role_average = average[ms[0]["circuit"], ms[0]["role"]]
            mid = len(ms) // 2
            if not role_average or min(n[:mid].sum(), n[mid:].sum()) < MIN_N:
                continue
            subjects.add(player)
            before = float(c[:mid].sum() / n[:mid].sum() / role_average - 1)
            after = float(c[mid:].sum() / n[mid:].sum() / role_average - 1)
            lo, hi = ratio_interval(list(c[:mid]), list(n[:mid])) or (0.0, math.inf)
            clear = abs(before) >= MIN_GAP and not lo <= role_average <= hi
            (flagged if clear else other).append((before * after > 0, abs(before), math.copysign(1, before) * after))
    return {"interval_check": {"checks": checks, "target": 0.1,
                               **{k: round(v / checks, 6) if checks else None for k, v in hits.items()}},
            "backtest": {"subjects": len(subjects), "min_maps": BACKTEST_MIN_MAPS, "flagged": _summary(flagged),
                         "not_flagged": _summary(other)}}


def reliability(db: Session, scope: Scope) -> dict:
    counts = per_map_counts(team_rounds_df(db, scope))
    effects = design_effects(db)
    circuits = {r["id"]: r["circuit"] for r in rows(db, "SELECT id, circuit FROM team WHERE circuit IS NOT NULL")}
    sums = {(circuit, role): s for circuit in ("vct", "gc")
            for role, s in role_sums(db, peer_scope(scope, circuit)).items()}
    return {"design_effects": effects,
            "teams": {"interval_check": check_intervals(counts, effects),
                      "backtest": backtest_flags(counts, effects, circuits)},
            "players": check_tendencies(role_maps(db, scope), sums)}
