"""The simulated matches: the rules of a map, ratings that find known strengths, and a check without hindsight."""
from math import comb

import numpy as np
import pandas as pd
import pytest

from app.services.simulation import (
    check_past,
    fit_ratings,
    map_weights,
    play_maps,
    recent_maps,
    simulate,
    summarize_check,
)

MAPS = ["ascent", "bind", "haven", "lotus", "split"]


def league(levels: dict[str, float], days: int = 90, seed: int = 1, effect: float = 0.0) -> pd.DataFrame:
    """A season in which every pair meets again and again; a level is a team's log-odds of winning a round."""
    rng = np.random.default_rng(seed)
    teams, rows = sorted(levels), []
    for day in range(days):
        a, b = rng.choice(teams, 2, replace=False)
        scores = {a: 0, b: 0}
        played = rng.choice(MAPS, 3, replace=False)
        for name in played:
            p = 1 / (1 + np.exp(-(levels[a] - levels[b] + effect * rng.normal())))
            us, them = rng.binomial(10, p), rng.binomial(10, 1 - p)
            scores[a] += us
            scores[b] += them
            for team, other, won in ((a, b, us), (b, a, them)):
                rows.append({"series_id": str(day), "map": name, "day": float(day), "team_id": team, "opponent_id": other,
                             "won": won, "played": 10, "format": "best-of-3", "series_valid": True})
        for row in rows[-6:]:
            row["winner_team_id"] = a if scores[a] >= scores[b] else b
    return pd.DataFrame(rows)


def test_a_map_ends_at_13_or_with_a_lead_of_two():
    n = 4000
    us, them = play_maps(np.full(n, 0.55), np.full(n, 0.5), np.random.default_rng(1))
    high, low = np.maximum(us, them), np.minimum(us, them)
    regular = low < 12
    assert (high[regular] == 13).all()
    assert (high[~regular] - low[~regular] == 2).all()
    assert 0.05 < (~regular).mean() < 0.3


@pytest.mark.parametrize(("attack", "defense"), [(0.5, 0.5), (0.6, 0.45), (0.35, 0.6)])
def test_playing_round_by_round_agrees_with_the_exact_chance(attack, defense):
    def binomial(p):
        return [comb(12, k) * p ** k * (1 - p) ** (12 - k) for k in range(13)]

    a, d = binomial(attack), binomial(defense)
    total = [sum(a[k] * d[s - k] for k in range(max(0, s - 12), min(12, s) + 1)) for s in range(25)]
    overtime = attack * defense / (attack * defense + (1 - attack) * (1 - defense))
    exact = sum(total[13:]) + total[12] * overtime
    us, them = play_maps(np.full(40_000, attack), np.full(40_000, defense), np.random.default_rng(3))
    assert (us > them).mean() == pytest.approx(exact, abs=0.01)


def test_ratings_find_the_order_and_correct_for_opponents():
    levels = {"a": 0.6, "b": 0.3, "c": 0.0, "d": -0.3, "e": -0.6}
    ratings = fit_ratings(league(levels, days=300), effect=1.0, today=300.0)
    assert sorted(levels, key=lambda t: ratings.rating(t)["rank"]) == ["a", "b", "c", "d", "e"]
    # Two teams win half of their rounds, one against the best team and one against the weakest.
    rows = [{"series_id": f"{x}{y}{k}", "map": "bind", "day": 0.0, "team_id": x, "opponent_id": y, "won": w, "played": 20}
            for k in range(8) for x, y, w in (("a", "e", 15), ("e", "a", 5), ("x", "a", 10), ("a", "x", 10), ("y", "e", 10), ("e", "y", 10))]
    ratings = fit_ratings(pd.DataFrame(rows), effect=1.0, today=0.0)
    assert ratings.rating("x")["rate"] > 0.5 > ratings.rating("y")["rate"]


def test_few_or_old_rounds_stay_close_to_the_average():
    def level(maps, today):
        rows = [{"series_id": str(k), "map": "bind", "day": 0.0, "team_id": x, "opponent_id": y, "won": w, "played": 10}
                for k in range(maps) for x, y, w in (("a", "b", 7), ("b", "a", 3))]
        return fit_ratings(pd.DataFrame(rows), effect=1.0, today=today).rating("a")

    assert 0.5 < level(1, 0.0)["rate"] < level(20, 0.0)["rate"]
    assert level(20, 720.0)["rate"] < level(20, 0.0)["rate"]
    few, many = level(1, 0.0), level(20, 0.0)
    assert few["high"] - few["low"] > many["high"] - many["low"]


def test_simulated_matches_follow_the_format_and_the_maps():
    ratings = fit_ratings(league({"a": 0.5, "b": 0.0, "c": -0.5}, days=120), effect=1.0, today=120.0)
    weights = {"ascent": 0.7, "bind": 0.1, "haven": 0.1, "lotus": 0.1, "split": 0.0}
    s = simulate(ratings, "a", "c", weights, 3, 4000, 7)
    won, lost = s.maps_won
    assert (np.maximum(won, lost) == 2).all() and (np.minimum(won, lost) <= 1).all()
    assert (won > lost).mean() > 0.7
    assert "split" not in s.maps
    assert all(len(set(row)) == 3 for row in s.order[:200])
    played = [(s.order[:, 0] == k).mean() for k in range(len(s.maps))]
    assert played[0] > 0.6
    # A decided match has no third map.
    assert ((s.us + s.them)[:, 2][np.minimum(won, lost) == 0] == 0).all()
    assert simulate(ratings, "a", "c", {"bind": 1.0}, 3, 50, 7).order.shape == (50, 1)
    assert simulate(ratings, "a", "c", {"bind": 1.0, "haven": 1.0}, 3, 50, 7).order.shape == (50, 1)


def test_equal_teams_win_half_of_the_matches():
    ratings = fit_ratings(league({"a": 0.0, "b": 0.0}, days=10), effect=2.0, today=10.0)
    ratings.level[:], ratings.on_map[:] = 0.0, 0.0
    won, lost = simulate(ratings, "a", "b", {m: 1.0 for m in MAPS}, 3, 20_000, 5).maps_won
    assert (won > lost).mean() == pytest.approx(0.5, abs=0.015)


def test_map_weights_follow_what_both_teams_played():
    weights = map_weights([{"ascent": 9, "bind": 1}, {"ascent": 4, "haven": 6}], {"ascent", "bind", "haven"})
    assert sum(weights.values()) == pytest.approx(1)
    assert weights["ascent"] > weights["haven"] > weights["bind"] > 0
    assert set(map_weights([{"lotus": 3}, {"lotus": 2}], {"ascent"})) == {"ascent"}  # only maps in rotation


def test_recent_maps_count_the_latest_series_only():
    halves = pd.DataFrame([{"team_id": "a", "series_id": str(k), "map": "bind" if k < 5 else "haven"} for k in range(15)])
    assert recent_maps(halves) == {"a": {"haven": 10}}


def test_the_check_never_sees_the_future():
    season = league({"a": 0.5, "b": 0.2, "c": -0.2, "d": -0.5}, days=100)
    before = check_past(season, 1.0, 45)
    assert len(before) > 20
    turned = season.copy()
    late = turned["day"] >= 70
    turned.loc[late, "won"] = turned.loc[late, "played"] - turned.loc[late, "won"]
    known = sum(day < 70 for day in season.drop_duplicates("series_id")["day"] if day >= 20)
    # Until day 70 nothing changes: the chances were made without the later matches.
    assert [p for p, _ in check_past(turned, 1.0, 45)][:known - 5] == [p for p, _ in before][:known - 5]


def test_summary_of_the_check():
    s = summarize_check([(0.55, True), (0.58, False), (0.75, True), (1.0, True)])
    assert (s["matches"], s["right"]) == (4, 0.75)
    assert [(b["low"], b["matches"], b["right"]) for b in s["bins"]] == [(0.5, 2, 0.5), (0.7, 1, 1.0), (0.8, 1, 1.0)]
    assert summarize_check([]) == {"matches": 0, "said": None, "right": None, "bins": []}
