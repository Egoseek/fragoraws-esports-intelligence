"""The statistics behind every "strength", "weakness" and "clearly ahead" in the app."""
import pytest

from app.stats import (
    compare_rates,
    compare_to_baseline,
    difference_interval,
    ratio_interval,
    t90,
    wilson_interval,
)


def test_wilson_interval_known_value():
    # Newcombe (1998), 81 of 263 at 95%: 0.2553 to 0.3662.
    assert wilson_interval(81, 263, z=1.96) == pytest.approx((0.2553, 0.3662), abs=1e-4)
    assert wilson_interval(0, 0) is None


def test_design_effect_shrinks_the_sample():
    assert wilson_interval(50, 100, design_effect=2) == pytest.approx(wilson_interval(25, 50))
    assert wilson_interval(50, 100, design_effect=0.5) == wilson_interval(50, 100)  # never narrower than the plain one


def test_difference_interval_known_value():
    # Newcombe (1998), 56 of 70 against 48 of 80 at 95%: 0.0524 to 0.3339.
    assert difference_interval(56, 70, 48, 80, z=1.96) == pytest.approx((0.0524, 0.3339), abs=1e-4)


def test_verdicts():
    assert compare_to_baseline(80, 100, 0.5) == "above"
    assert compare_to_baseline(20, 100, 0.5) == "below"
    assert compare_to_baseline(52, 100, 0.5) == "inconclusive"
    assert compare_to_baseline(19, 19, 0.5) == "insufficient"  # below the minimum of 20
    assert compare_to_baseline(50, 100, None) == "insufficient"
    assert compare_rates(80, 100, 50, 100) == "first" and compare_rates(50, 100, 80, 100) == "second"
    assert compare_rates(52, 100, 50, 100) == "inconclusive" and compare_rates(10, 10, 0, 100) == "insufficient"


@pytest.mark.parametrize(("dof", "expected"), [(4, 2.132), (10, 1.812), (30, 1.697), (1000, 1.646)])
def test_t90_matches_the_t_table(dof, expected):
    assert t90(dof) == pytest.approx(expected, abs=0.01)


def test_ratio_interval_uses_maps_as_units():
    assert ratio_interval([10, 20, 30], [100, 200, 300]) == pytest.approx((0.1, 0.1))  # same rate on every map
    steady, streaky = ratio_interval([4, 5, 6, 5], [20] * 4), ratio_interval([0, 10, 0, 10], [20] * 4)
    assert steady[1] - steady[0] < streaky[1] - streaky[0]  # same total, less even maps, less certain
    assert ratio_interval([5], [20]) is None
