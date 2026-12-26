"""Round-level facts from a team's perspective, and the metric block computed from them.

`metric_masks` holds the only definition of each round metric: which team-rounds are in the
sample and which of them count as a success. The rates, the league baseline, the strength and
weakness flags and the list of rounds behind a number all use it, so they cannot disagree.
Every metric is returned as {"rate", "successes", "n"} so the UI and the AI assistant
always see the sample size behind a percentage.
"""
from __future__ import annotations

import json
from functools import lru_cache

import pandas as pd
from sqlalchemy.orm import Session

from app.cache import data_version
from app.db import SessionLocal
from app.errors import NotFound
from app.scope import Scope, peer_scope
from app.sql import one, rows
from app.stats import compare_to_baseline, wilson_interval

ROUND_FACTS_SQL = """
SELECT r.game_id, r.round_number, g.map, s.scheduled_start, g.session, g.game_number, gt.team_id,
       CASE WHEN r.attacker_team_id = gt.team_id THEN 'attacker' ELSE 'defender' END AS side,
       (r.winner_team_id = gt.team_id) AS won,
       CASE WHEN r.attacker_team_id = gt.team_id THEN r.atk_buy ELSE r.def_buy END AS buy,
       CASE WHEN r.attacker_team_id = gt.team_id THEN r.def_buy ELSE r.atk_buy END AS opp_buy,
       CASE WHEN r.first_kill_team_id IS NULL THEN NULL ELSE (r.first_kill_team_id = gt.team_id) END AS got_fk,
       r.planted, r.site, r.win_type
FROM round r
JOIN game_team gt ON gt.game_id = r.game_id
JOIN game g ON g.id = r.game_id
JOIN series s ON s.id = g.series_id
WHERE {where}
"""

ECO_BUYS = ("eco", "semi-eco")
SIDES = ("attacker", "defender")
# Sorts maps in the order they were played: the maps of a series share its start time, and game IDs are random.
PLAYING_ORDER = ["scheduled_start", "session", "game_number"]


def team_rounds_df(db: Session, scope: Scope, team_id: str | None = None) -> pd.DataFrame:
    where, p = scope.where()
    if team_id:
        where += " AND gt.team_id = :team"
        p["team"] = team_id
    df = pd.DataFrame(rows(db, ROUND_FACTS_SQL.format(where=where), p))
    if df.empty:
        return pd.DataFrame(columns=["game_id", "round_number", "map", *PLAYING_ORDER, "team_id", "side", "won", "buy",
                                     "opp_buy", "got_fk", "planted", "site", "win_type"])
    return df


def _m(mask_success: pd.Series, mask_n: pd.Series) -> dict:
    n = int(mask_n.sum())
    k = int((mask_success & mask_n).sum())
    return {"rate": round(k / n, 6) if n else None, "successes": k, "n": n}


def metric_masks(df: pd.DataFrame) -> dict[str, tuple[pd.Series, pd.Series]]:
    """For each metric: (success, sample) masks over team-rounds."""
    won = df["won"].astype(bool)
    atk = df["side"] == "attacker"
    dfn = ~atk
    planted = df["planted"].astype(bool)
    has_fk = df["got_fk"].notna()
    got_fk = df["got_fk"].eq(True)
    return {
        "round_win": (won, pd.Series(True, index=df.index)),
        "atk_round_win": (won, atk),
        "def_round_win": (won, dfn),
        "pistol_win": (won, df["buy"] == "pistol"),
        "eco_win": (won, df["buy"].isin(ECO_BUYS)),
        "full_buy_win": (won, df["buy"] == "full-buy"),
        "anti_eco_win": (won, df["opp_buy"].isin(ECO_BUYS) & (df["buy"] == "full-buy")),
        "first_kill_rate": (got_fk, has_fk),
        "fk_conversion": (won, got_fk),
        "fd_recovery": (won, has_fk & ~got_fk),
        "plant_rate": (planted, atk),
        "post_plant_win": (won, atk & planted),
        "retake_win": (won, dfn & planted),
    }


def round_metrics(df: pd.DataFrame) -> dict:
    return {} if df.empty else {key: _m(*masks) for key, masks in metric_masks(df).items()}


# The same names as in frontend/src/lib/metrics.ts (a test keeps the two in step).
METRIC_LABELS = {
    "round_win": "Round win rate",
    "atk_round_win": "Attack round win rate",
    "def_round_win": "Defense round win rate",
    "pistol_win": "Pistol win rate",
    "eco_win": "Low-buy win rate",
    "full_buy_win": "Full-buy win rate",
    "anti_eco_win": "Anti-eco win rate",
    "first_kill_rate": "First-kill share",
    "fk_conversion": "Win rate after first kill",
    "fd_recovery": "Win rate after first death",
    "plant_rate": "Plant rate on attack",
    "post_plant_win": "Post-plant win rate",
    "retake_win": "Retake win rate",
}


@lru_cache(maxsize=32)
def _baseline_cached(scope_json: str, version: str) -> dict[str, dict]:
    """`version` is only part of the cache key: a new ingest run must not serve the old league rates."""
    db = SessionLocal()
    try:
        df = team_rounds_df(db, Scope(**json.loads(scope_json)))
        return {"all": round_metrics(df), **{side: round_metrics(df[df["side"] == side]) for side in SIDES}}
    finally:
        db.close()


def baseline_metrics(db: Session, scope: Scope, side: str = "all") -> dict:
    """League-wide metric block for the same scope, cached against the latest ingest version."""
    return _baseline_cached(scope.model_dump_json(), data_version(db))[side]


def with_intervals(metrics: dict, effects: dict[str, float]) -> dict:
    """Metrics with their 90% interval (`low`, `high`), widened by each metric's design effect."""
    out = {}
    for key, m in metrics.items():
        iv = wilson_interval(m["successes"], m["n"], design_effect=effects.get(key, 1.0))
        out[key] = {**m, "low": round(iv[0], 6) if iv else None, "high": round(iv[1], 6) if iv else None}
    return out


def strengths_weaknesses(team: dict, baseline: dict, effects: dict[str, float]) -> list[dict]:
    """Flag metrics whose 90% interval excludes the league baseline."""
    out = []
    for key, label in METRIC_LABELS.items():
        t, b = team.get(key), baseline.get(key)
        if not t or not b or t["rate"] is None or b["rate"] is None:
            continue
        verdict = compare_to_baseline(t["successes"], t["n"], b["rate"], design_effect=effects.get(key, 1.0))
        if verdict in ("above", "below"):
            out.append({"metric": key, "label": label, "verdict": "strength" if verdict == "above" else "weakness",
                        "rate": t["rate"], "baseline": b["rate"], "n": t["n"],
                        "delta": round(t["rate"] - b["rate"], 6)})
    return sorted(out, key=lambda x: -abs(x["delta"]))


def _by_side(db: Session, peers: Scope, df: pd.DataFrame, metric: str, effects: dict[str, float]) -> list[dict]:
    """The metric on attack and on defense, each against the league on the same side. Empty if it exists on one side only."""
    league = {side: baseline_metrics(db, peers, side).get(metric) for side in SIDES}
    if not all(b and b["n"] for b in league.values()):
        return []
    out = []
    for side in SIDES:
        # Rounds won on one side are a metric of their own on the team profile, with its own design effect.
        key = {"attacker": "atk_round_win", "defender": "def_round_win"}[side] if metric == "round_win" else metric
        m = round_metrics(df[df["side"] == side]).get(metric) or {"rate": None, "successes": 0, "n": 0}
        out.append({"side": side, **with_intervals({key: m}, effects)[key], "league": league[side]["rate"],
                    "verdict": compare_to_baseline(m["successes"], m["n"], league[side]["rate"], design_effect=effects[key])})
    return out


def round_log(db: Session, scope: Scope, team_id: str) -> dict:
    """Every round of a team, map by map in playing order. One letter per round: A or a is an attack round won or
    lost, D or d a defense round won or lost."""
    team = one(db, "SELECT id, name FROM team WHERE id = :id", {"id": team_id})
    if not team:
        raise NotFound("Team", team_id)
    where, p = scope.where()
    maps = rows(db, f"""
        SELECT g.id AS game_id, g.series_id, g.map, s.scheduled_start, gt.opponent_id, t.name AS opponent_name,
               gt.won, gt.score AS own, opp.score AS other
        FROM game_team gt JOIN game g ON g.id = gt.game_id JOIN series s ON s.id = g.series_id
        JOIN game_team opp ON opp.game_id = gt.game_id AND opp.team_id = gt.opponent_id JOIN team t ON t.id = gt.opponent_id
        WHERE {where} AND gt.team_id = :team
        ORDER BY s.scheduled_start, g.series_id, g.session, g.game_number""", {**p, "team": team_id})
    df = team_rounds_df(db, scope, team_id).sort_values(["game_id", "round_number"])
    letters = df["side"].map({"attacker": "a", "defender": "d"}) if len(df) else df["side"]
    log = letters.where(~df["won"].astype(bool), letters.str.upper()).groupby(df["game_id"]).agg("".join).to_dict() if len(df) else {}
    return {"team_id": team["id"], "name": team["name"], "maps": [{**m, "rounds": log.get(m["game_id"], "")} for m in maps]}


def rounds_behind(db: Session, scope: Scope, team_id: str, metric: str, effects: dict[str, float], outcome: str = "all",
                  limit: int = 50, offset: int = 0) -> dict:
    """The rounds a metric was computed from, newest first, so a coach can open each one."""
    team = one(db, "SELECT id, name, circuit FROM team WHERE id = :id", {"id": team_id})
    if not team:
        raise NotFound("Team", team_id)
    df = team_rounds_df(db, scope, team_id)
    total = {"rate": None, "successes": 0, "n": 0}
    picked = df
    if not df.empty:
        success, sample = metric_masks(df)[metric]
        total = _m(success, sample)
        keep = sample if outcome == "all" else sample & (success if outcome == "success" else ~success)
        picked = (df.assign(success=success)[keep]
                  .sort_values([*PLAYING_ORDER, "round_number"], ascending=[False, False, False, True]))
    page = picked.iloc[offset:offset + limit]
    games = {g["game_id"]: g for g in rows(db, """
        SELECT g.id AS game_id, g.series_id, s.event, gt.opponent_id, t.name AS opponent_name
        FROM game g JOIN series s ON s.id = g.series_id
        JOIN game_team gt ON gt.game_id = g.id AND gt.team_id = :team
        LEFT JOIN team t ON t.id = gt.opponent_id
        WHERE g.id = ANY(:ids)""", {"team": team_id, "ids": sorted(set(page["game_id"]))})}
    peers = peer_scope(scope, team["circuit"])
    items = []
    for r in page.to_dict("records"):
        # pandas marks a missing text as NaN, which is not valid in the answer.
        texts = {k: None if pd.isna(r[k]) else r[k] for k in ("buy", "opp_buy", "site", "win_type")}
        items.append({**games[r["game_id"]], "round_number": r["round_number"], "map": r["map"],
                      "scheduled_start": r["scheduled_start"], "side": r["side"], "success": bool(r["success"]),
                      "won": bool(r["won"]), "first_kill": None if pd.isna(r["got_fk"]) else bool(r["got_fk"]),
                      "planted": bool(r["planted"]), **texts})
    return {"team_id": team["id"], "team_name": team["name"], "metric": metric, "label": METRIC_LABELS[metric],
            "total": total, "by_side": _by_side(db, peers, df, metric, effects), "baseline_circuit": peers.circuit,
            "outcome": outcome, "matching": len(picked), "limit": limit, "offset": offset, "items": items}


def breakdown(df: pd.DataFrame, by: str) -> list[dict]:
    """Round win rate per value of a column (e.g. buy, site, win_type)."""
    if df.empty:
        return []
    out = []
    for key, grp in df.groupby(by, dropna=True):
        n = len(grp)
        k = int(grp["won"].astype(bool).sum())
        out.append({by: key, "n": n, "won": k, "rate": round(k / n, 6) if n else None})
    return sorted(out, key=lambda x: -x["n"])
