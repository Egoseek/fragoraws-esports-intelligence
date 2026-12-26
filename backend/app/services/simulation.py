"""Ten thousand simulated matches between two teams, and how often such simulations were right before.

1. Ratings: a logistic model of every round of the circuit. A team's level is its log-odds of winning a round
   against an average team, plus a smaller part for each map. It accounts for the opponents, older rounds count
   less, and teams with few rounds stay close to the average.
2. Simulation: every match draws its maps, a level for both teams from the uncertainty of their ratings, and a
   form for each map. Then it is played round by round: first to 13, sides change after 12, overtime by two.
3. Check: every past match is simulated from the matches before it and compared with its result.

Statistics on public results, not a language model. See docs/METHODOLOGY.md section 9.
"""
from __future__ import annotations

import threading
from dataclasses import dataclass
from functools import lru_cache

import numpy as np
import pandas as pd
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.cache import data_version
from app.db import SessionLocal
from app.scope import Scope, peer_scope
from app.services.common import ROTATION_DAYS, map_rotation
from app.services.reliability import design_effects
from app.services.teams import team_or_404
from app.sql import rows
from app.stats import Z90

MATCHES = 10_000
BEST_OF = 3
SEED = 2026
# The settings of the model, in log-odds. Chosen on the Game Changers matches of 2025 only, where similar values
# do equally well; checked on all other matches (docs/METHODOLOGY.md).
STRENGTH_SD = 0.4  # how far the teams of one circuit are apart
MAP_SD = 0.15  # how far a team on one map is from its usual level
FORM_SD = 0.4  # how much the level of two teams changes from one map to the next
HALF_LIFE_DAYS = 180  # a round of half a year ago counts half
RECENT_SERIES = 10  # the maps of these series say which maps a team plays
# The check on past matches.
CHECK_MATCHES = 1_000
CHECK_AFTER_MAPS = 60
CHECK_STEP_DAYS = 7
CHECK_BINS = (0.5, 0.6, 0.7, 0.8, 1.0)
SAMPLES = 48

MAPS_SQL = """
SELECT g.id AS game_id, g.series_id, g.map, s.scheduled_start, s.format, s.winner_team_id, s.valid AS series_valid,
       gt.team_id, gt.opponent_id, gt.atk_rounds_won AS won, gt.atk_rounds_played AS played
FROM game_team gt JOIN game g ON g.id = gt.game_id JOIN series s ON s.id = g.series_id
WHERE {where} ORDER BY s.scheduled_start, g.series_id, g.session, g.game_number, gt.team_id
"""


def attack_halves(db: Session, scope: Scope) -> pd.DataFrame:
    """Two rows per map: the rounds each team played on attack, and how many of them it won."""
    where, p = scope.model_copy(update={"map": None}).where()  # a level on one map needs the level on the others
    df = pd.DataFrame(rows(db, MAPS_SQL.format(where=where), p))
    if not df.empty:
        start = df["scheduled_start"]
        df["day"] = (start - start.min()).dt.total_seconds() / 86_400
    return df


# ───────────────────────── ratings ─────────────────────────
@dataclass
class Ratings:
    """All levels in log-odds of winning a round. Rows are teams, columns are maps."""
    teams: dict[str, int]
    maps: dict[str, int]
    attack: np.ndarray  # the attackers in a round between equal teams, per map
    level: np.ndarray
    spread: np.ndarray  # covariance of the levels
    on_map: np.ndarray  # what a team adds or loses on one map
    on_map_spread: np.ndarray

    def gap(self, us: str, them: str, names: list[str]) -> tuple[np.ndarray, float, np.ndarray]:
        """How much stronger we are on each map, and two variances: of both levels, and of both teams on each map."""
        a, b, m = self.teams[us], self.teams[them], [self.maps[x] for x in names]
        return (self.level[a] - self.level[b] + self.on_map[a, m] - self.on_map[b, m],
                float(self.spread[a, a] + self.spread[b, b] - 2 * self.spread[a, b]),
                self.on_map_spread[a, m] + self.on_map_spread[b, m])

    def rating(self, team: str) -> dict:
        """The share of rounds a team would win against an average team of its circuit, with a 90% interval."""
        k = self.teams[team]
        mid, sd = self.level[k], float(np.sqrt(self.spread[k, k]))
        low, rate, high = (round(float(_chance(x)), 6) for x in (mid - Z90 * sd, mid, mid + Z90 * sd))
        return {"rate": rate, "low": low, "high": high, "rank": int((self.level > mid).sum()) + 1, "teams": len(self.level)}


def _chance(x):
    return 1 / (1 + np.exp(-x))


def fit_ratings(halves: pd.DataFrame, effect: float, today: float) -> Ratings:
    """Penalized logistic regression: the most likely levels, and how uncertain they are (from its curvature).

    The levels of the teams and what they add on single maps are fitted in turns until nothing changes any more.
    `effect` is the design effect of round wins: rounds on one map are related, so they count for fewer.
    """
    d = halves[halves["played"] > 0]
    teams = {t: k for k, t in enumerate(sorted(set(d["team_id"]) | set(d["opponent_id"])))}
    maps = {m: k for k, m in enumerate(sorted(set(d["map"])))}
    i, j, m = (d[c].map(x).to_numpy() for c, x in (("team_id", teams), ("opponent_id", teams), ("map", maps)))
    won, played = d["won"].to_numpy(float), d["played"].to_numpy(float)
    weight = 0.5 ** ((today - d["day"].to_numpy()) / HALF_LIFE_DAYS) / max(1.0, effect)
    first = 1 + len(maps)
    size = first + len(teams)
    # The parts of one row: the attackers' advantage, its change on this map, the attacking and the defending team.
    parts, signs = np.stack([np.zeros_like(m), 1 + m, first + i, first + j], axis=1), np.array([1.0, 1.0, 1.0, -1.0])
    cells = (parts[:, :, None] * size + parts[:, None, :]).ravel()
    pairs, sides = np.stack([i, j], axis=1) * len(maps) + m[:, None], np.array([1.0, -1.0])
    prior = np.concatenate([[1e-4], np.full(len(maps), 1 / MAP_SD ** 2), np.full(len(teams), 1 / STRENGTH_SD ** 2)])
    level, on_map = np.zeros(size), np.zeros(len(teams) * len(maps))

    def state() -> tuple[np.ndarray, np.ndarray]:
        p = _chance(level[parts] @ signs + on_map[pairs] @ sides)
        return weight * (won - played * p), weight * played * p * (1 - p)

    for _ in range(100):
        miss, info = state()
        curve = np.bincount(cells, (info[:, None, None] * np.outer(signs, signs)).ravel(), size * size).reshape(size, size)
        curve[np.diag_indices(size)] += prior
        step = np.linalg.solve(curve, np.bincount(parts.ravel(), np.outer(miss, signs).ravel(), size) - prior * level)
        level += step
        miss, info = state()
        own = np.bincount(pairs.ravel(), np.repeat(info, 2), len(on_map)) + 1 / MAP_SD ** 2
        turn = (np.bincount(pairs.ravel(), np.outer(miss, sides).ravel(), len(on_map)) - on_map / MAP_SD ** 2) / own
        on_map += turn
        if max(np.abs(step).max(), np.abs(turn).max()) < 1e-3:
            break
    grid = (len(teams), len(maps))
    return Ratings(teams, maps, level[0] + level[1:first], level[first:], np.linalg.inv(curve)[first:, first:],
                   on_map.reshape(grid), (1 / own).reshape(grid))


# ───────────────────────── simulation ─────────────────────────
def play_maps(attack: np.ndarray, defense: np.ndarray, rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray]:
    """The final scores of many maps, played round by round. `attack` and `defense` are our round chances on each side."""
    attack, defense = np.clip(attack, 0.02, 0.98), np.clip(defense, 0.02, 0.98)  # an overtime must end
    count = np.arange(len(attack))
    starts = rng.random(len(attack)) < 0.5
    halves = np.stack([np.where(starts, attack, defense), np.where(starts, defense, attack)], axis=1)
    won = rng.random((len(attack), 24)) < np.repeat(halves, 12, axis=1)
    us = won.cumsum(axis=1)
    them = np.arange(1, 25) - us
    over = np.maximum(us, them) >= 13
    last = np.where(over.any(axis=1), over.argmax(axis=1), 23)
    us, them = us[count, last], them[count, last]
    open_ = np.flatnonzero(us == them)
    while len(open_):  # overtime: one round on each side until somebody leads by two
        pair = (rng.random(len(open_)) < attack[open_]).astype(int) + (rng.random(len(open_)) < defense[open_])
        us[open_] += pair
        them[open_] += 2 - pair
        open_ = open_[pair == 1]
    return us, them


@dataclass
class Simulated:
    """One row per match, one column per map in playing order; a map after the decision has the score 0-0."""
    maps: list[str]
    order: np.ndarray
    us: np.ndarray
    them: np.ndarray

    @property
    def maps_won(self) -> tuple[np.ndarray, np.ndarray]:
        return (self.us > self.them).sum(axis=1), (self.them > self.us).sum(axis=1)


def simulate(ratings: Ratings, us: str, them: str, weights: dict[str, float], best_of: int, matches: int, seed: int) -> Simulated:
    """`weights` says how likely each map is played."""
    rng = np.random.default_rng(seed)
    names = [m for m, w in weights.items() if w > 0]
    best_of = min(best_of, len(names) - (len(names) + 1) % 2)  # an odd number of different maps
    # Maps in a random order, likelier maps first (Gumbel keys draw without putting back).
    keys = np.log([weights[m] for m in names]) + rng.gumbel(size=(matches, len(names)))
    order = np.argsort(-keys, axis=1)[:, :best_of]
    mean, both, own = ratings.gap(us, them, names)
    level = mean + np.sqrt(both) * rng.normal(size=(matches, 1)) + np.sqrt(own) * rng.normal(size=(matches, len(names)))
    gap = np.take_along_axis(level, order, axis=1) + FORM_SD * rng.normal(size=order.shape)
    side = ratings.attack[[ratings.maps[m] for m in names]][order]
    a, b = play_maps(_chance(side + gap).ravel(), 1 - _chance(side - gap).ravel(), rng)
    a, b = a.reshape(order.shape), b.reshape(order.shape)
    need = best_of // 2 + 1
    before = np.maximum((a > b).cumsum(axis=1) - (a > b), (b > a).cumsum(axis=1) - (b > a))
    played = before < need
    return Simulated(names, order, a * played, b * played)


def map_weights(recent: list[dict[str, int]], rotation: set[str]) -> dict[str, float]:
    """How likely each map is, from how often both teams played it lately. The data has no picks and bans."""
    names = sorted(rotation | (set() if rotation else set().union(*recent)))
    shares = [{m: (r.get(m, 0) + 0.5) / (sum(r.get(x, 0) for x in names) + 0.5 * len(names)) for m in names} for r in recent]
    return {m: sum(s[m] for s in shares) / len(shares) for m in names}


def recent_maps(halves: pd.DataFrame) -> dict[str, dict[str, int]]:
    """team -> how often it played each map in its latest series."""
    series = halves[["team_id", "series_id"]].drop_duplicates()
    latest = series[series.groupby("team_id").cumcount(ascending=False) < RECENT_SERIES]
    out: dict[str, dict[str, int]] = {}
    for (team, name), n in halves.merge(latest, on=["team_id", "series_id"]).groupby(["team_id", "map"]).size().items():
        out.setdefault(team, {})[name] = int(n)
    return out


# ───────────────────────── how often it was right ─────────────────────────
def check_past(halves: pd.DataFrame, effect: float, rotation_days: int) -> list[tuple[float, bool]]:
    """(chance given to the favorite, was it right) for every past match, simulated from the maps before it only."""
    out: list[tuple[float, bool]] = []
    if len(halves) < 2 * CHECK_AFTER_MAPS:
        return out
    day, end = float(np.floor(halves["day"].iloc[2 * CHECK_AFTER_MAPS - 1])) + 1, float(halves["day"].max())
    while day <= end:
        past = halves[halves["day"] < day]
        now = halves[(halves["day"] >= day) & (halves["day"] < day + CHECK_STEP_DAYS) & halves["series_valid"].astype(bool)]
        if len(now):
            ratings, recent = fit_ratings(past, effect, day), recent_maps(past)
            rotation = set(past[past["day"] >= past["day"].max() - rotation_days]["map"])
            for (_, us, them), s in now[now["team_id"] < now["opponent_id"]].groupby(["series_id", "team_id", "opponent_id"], sort=False):
                winner = s["winner_team_id"].iloc[0]
                if winner not in (us, them) or us not in ratings.teams or them not in ratings.teams:
                    continue
                weights = map_weights([recent[us], recent[them]], rotation)
                best_of = 5 if s["format"].iloc[0] == "best-of-5" else BEST_OF
                a, b = simulate(ratings, us, them, weights, best_of, CHECK_MATCHES, SEED).maps_won
                chance = float((a > b).mean())
                out.append((max(chance, 1 - chance), (chance >= 0.5) == (winner == us)))
        day += CHECK_STEP_DAYS
    return out


def summarize_check(results: list[tuple[float, bool]]) -> dict:
    n = len(results)
    bins = []
    for low, high in zip(CHECK_BINS, CHECK_BINS[1:], strict=False):
        part = [r for r in results if low <= r[0] < high or r[0] == high == 1.0]
        if part:
            bins.append({"low": low, "high": high, "matches": len(part), "said": round(sum(p for p, _ in part) / len(part), 6),
                         "right": round(sum(ok for _, ok in part) / len(part), 6)})
    return {"matches": n, "said": round(sum(p for p, _ in results) / n, 6) if n else None,
            "right": round(sum(ok for _, ok in results) / n, 6) if n else None, "bins": bins}


@lru_cache(maxsize=4)
def _check_cached(version: str) -> dict:
    db = SessionLocal()
    try:
        effect = design_effects(db)["round_win"]
        results = [r for circuit in ("vct", "gc") for r in check_past(attack_halves(db, Scope(circuit=circuit)), effect, ROTATION_DAYS)]
        return summarize_check(results)
    finally:
        db.close()


_one_check = threading.Lock()


def past_check(db: Session) -> dict:
    """On all valid matches of both circuits, whatever the filters say. It takes some seconds, so it runs only once."""
    with _one_check:
        return _check_cached(data_version(db))


# ───────────────────────── the answer for two teams ─────────────────────────
def _reason(us: dict, them: dict, name: str | None, halves: pd.DataFrame) -> str | None:
    if us["circuit"] != them["circuit"]:
        return "VCT and Game Changers teams never play each other, so the data cannot say who is stronger."
    known = set(halves["team_id"]) if len(halves) else set()
    missing = [t["name"] for t in (us, them) if t["id"] not in known]
    if missing:
        return f"No maps of {' and '.join(missing)} in the current filters."
    if name and name not in set(halves["map"]):
        return f"No match of this circuit on {name.capitalize()} in the current filters."
    return None


def match_simulation(db: Session, scope: Scope, us: str, them: str) -> dict:
    if us == them:
        raise HTTPException(status_code=422, detail="Pick two different teams.")
    ours, theirs = team_or_404(db, us), team_or_404(db, them)
    peers = peer_scope(scope, ours["circuit"])
    halves = attack_halves(db, peers)
    reason = _reason(ours, theirs, scope.map, halves)
    out = {"us": {"team_id": us, "name": ours["name"], "rating": None}, "them": {"team_id": them, "name": theirs["name"], "rating": None},
           "available": reason is None, "reason": reason, "circuit": peers.circuit, "best_of": None, "matches": 0,
           "results": [], "maps": [], "outcomes": "", "margins": [], "samples": [], "trained_on": None}
    if reason:
        return out
    ratings = fit_ratings(halves, design_effects(db)["round_win"], float(halves["day"].max()))
    # The two teams in a fixed order: asking from the other side gives the same matches.
    first, second = sorted((us, them))
    flip = first != us
    rotation = {m for m, r in map_rotation(db, peers).items() if r["in_rotation"]}
    recent = recent_maps(halves)
    weights = {scope.map: 1.0} if scope.map else map_weights([recent[first], recent[second]], rotation)
    s = simulate(ratings, first, second, weights, BEST_OF, MATCHES, SEED)
    a, b = (s.them, s.us) if flip else (s.us, s.them)
    won_us, won_them = (a > b).sum(axis=1), (b > a).sum(axis=1)
    best_of = s.order.shape[1]
    need = best_of // 2 + 1
    # From our clearest win to theirs: 2-0, 2-1, 1-2, 0-2.
    lines = [(need, k) for k in range(need)] + [(k, need) for k in reversed(range(need))]
    code = {line: k for k, line in enumerate(lines)}
    codes = [code[int(x), int(y)] for x, y in zip(won_us, won_them, strict=True)]
    maps = []
    for k, name in enumerate(s.maps):
        on = (s.order == k) & (a + b > 0)
        n = int(on.sum())
        maps.append({"map": name, "played": n, "won": int((a > b)[on].sum()), "rounds_us": int(a[on].sum()), "rounds_them": int(b[on].sum())})
    return {**out, "best_of": best_of, "matches": MATCHES,
            "results": [{"us": x, "them": y, "matches": codes.count(k)} for (x, y), k in code.items()],
            "maps": sorted(maps, key=lambda m: -m["played"]),
            "outcomes": "".join(map(str, codes)), "margins": (a - b).sum(axis=1).tolist(),
            "samples": [[{"map": s.maps[s.order[i, k]], "us": int(a[i, k]), "them": int(b[i, k])}
                         for k in range(best_of) if a[i, k] + b[i, k] > 0] for i in range(SAMPLES)],
            "trained_on": {"maps": len(halves) // 2, "rounds": int(halves["played"].sum()), "teams": len(ratings.teams)},
            "us": {**out["us"], "rating": ratings.rating(us)}, "them": {**out["them"], "rating": ratings.rating(them)}}
