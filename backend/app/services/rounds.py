"""Round-level facts from a team's perspective, and the metric block computed from them.

Every metric is returned as {"rate", "successes", "n"} so the UI and the AI assistant
always see the sample size behind a percentage.
"""
from __future__ import annotations

import json
from functools import lru_cache

import pandas as pd
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.scope import Scope
from app.sql import rows
from app.stats import compare_to_baseline

ROUND_FACTS_SQL = """
SELECT r.game_id, r.round_number, g.map, s.scheduled_start, gt.team_id,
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


def team_rounds_df(db: Session, scope: Scope, team_id: str | None = None) -> pd.DataFrame:
    where, p = scope.where()
    if team_id:
        where += " AND gt.team_id = :team"
        p["team"] = team_id
    df = pd.DataFrame(rows(db, ROUND_FACTS_SQL.format(where=where), p))
    if df.empty:
        return pd.DataFrame(columns=["game_id", "round_number", "map", "scheduled_start", "team_id", "side", "won",
                                     "buy", "opp_buy", "got_fk", "planted", "site", "win_type"])
    return df


def _m(mask_success: pd.Series, mask_n: pd.Series) -> dict:
    n = int(mask_n.sum())
    k = int((mask_success & mask_n).sum())
    return {"rate": round(k / n, 4) if n else None, "successes": k, "n": n}


def round_metrics(df: pd.DataFrame) -> dict:
    if df.empty:
        return {}
    won = df["won"].astype(bool)
    atk = df["side"] == "attacker"
    dfn = ~atk
    planted = df["planted"].astype(bool)
    has_fk = df["got_fk"].notna()
    got_fk = df["got_fk"].fillna(False).astype(bool)
    true = pd.Series(True, index=df.index)
    return {
        "round_win": _m(won, true),
        "atk_round_win": _m(won, atk),
        "def_round_win": _m(won, dfn),
        "pistol_win": _m(won, df["buy"] == "pistol"),
        "eco_win": _m(won, df["buy"].isin(ECO_BUYS)),
        "full_buy_win": _m(won, df["buy"] == "full-buy"),
        "anti_eco_win": _m(won, df["opp_buy"].isin(ECO_BUYS) & (df["buy"] == "full-buy")),
        "first_kill_rate": _m(got_fk, has_fk),
        "fk_conversion": _m(won, got_fk),
        "fd_recovery": _m(won, has_fk & ~got_fk),
        "plant_rate": _m(planted, atk),
        "post_plant_win": _m(won, atk & planted),
        "retake_win": _m(won, dfn & planted),
    }


METRIC_LABELS = {
    "round_win": "Round win rate",
    "atk_round_win": "Attack round win rate",
    "def_round_win": "Defense round win rate",
    "pistol_win": "Pistol round win rate",
    "eco_win": "Eco / semi-eco round win rate",
    "full_buy_win": "Full-buy round win rate",
    "anti_eco_win": "Anti-eco conversion (full buy vs eco)",
    "first_kill_rate": "Opening kill share",
    "fk_conversion": "Win rate after getting first blood",
    "fd_recovery": "Win rate after conceding first blood",
    "plant_rate": "Spike plant rate on attack",
    "post_plant_win": "Post-plant win rate",
    "retake_win": "Retake win rate (defense after plant)",
}


@lru_cache(maxsize=32)
def _baseline_cached(scope_json: str) -> dict:
    db = SessionLocal()
    try:
        return round_metrics(team_rounds_df(db, Scope(**json.loads(scope_json))))
    finally:
        db.close()


def baseline_metrics(scope: Scope) -> dict:
    """League-wide metric block for the same scope (cached; data only changes on re-ingest)."""
    return _baseline_cached(scope.model_dump_json())


def strengths_weaknesses(team: dict, baseline: dict) -> list[dict]:
    """Flag metrics whose 90% Wilson interval excludes the league baseline."""
    out = []
    for key, label in METRIC_LABELS.items():
        t, b = team.get(key), baseline.get(key)
        if not t or not b or t["rate"] is None or b["rate"] is None:
            continue
        verdict = compare_to_baseline(t["successes"], t["n"], b["rate"])
        if verdict in ("above", "below"):
            out.append({"metric": key, "label": label, "verdict": "strength" if verdict == "above" else "weakness",
                        "rate": t["rate"], "baseline": b["rate"], "n": t["n"],
                        "delta": round(t["rate"] - b["rate"], 4)})
    return sorted(out, key=lambda x: -abs(x["delta"]))


def breakdown(df: pd.DataFrame, by: str) -> list[dict]:
    """Round win rate per value of a column (e.g. buy, site, win_type)."""
    if df.empty:
        return []
    out = []
    for key, grp in df.groupby(by, dropna=True):
        n = len(grp)
        k = int(grp["won"].astype(bool).sum())
        out.append({by: key, "n": n, "won": k, "rate": round(k / n, 4) if n else None})
    return sorted(out, key=lambda x: -x["n"])
