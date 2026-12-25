"""Small statistics helpers used to keep conclusions honest about sample size.

Rounds on the same map are related (same opponent, same day, same economy), so 100 rounds carry
less information than 100 independent trials. The `design_effect` argument is that factor,
measured on the data (app/services/reliability.py): an interval is computed as if the sample
were n / design_effect. See docs/METHODOLOGY.md section 4.
"""
from __future__ import annotations

import math

Z90 = 1.645
MIN_N = 20


def wilson_interval(successes: int, n: int, z: float = Z90, design_effect: float = 1.0) -> tuple[float, float] | None:
    """Wilson score interval for a binomial proportion (default 90% two-sided)."""
    if n <= 0:
        return None
    p = successes / n
    m = n / max(1.0, design_effect)
    denom = 1 + z * z / m
    centre = (p + z * z / (2 * m)) / denom
    half = z * math.sqrt(p * (1 - p) / m + z * z / (4 * m * m)) / denom
    return max(0.0, centre - half), min(1.0, centre + half)


def compare_to_baseline(successes: int, n: int, baseline: float | None, min_n: int = MIN_N,
                        design_effect: float = 1.0) -> str:
    """'above' / 'below' when the 90% interval excludes the baseline, else 'inconclusive'."""
    if baseline is None or n < min_n:
        return "insufficient"
    lo, hi = wilson_interval(successes, n, design_effect=design_effect)  # type: ignore[misc]
    if lo > baseline:
        return "above"
    if hi < baseline:
        return "below"
    return "inconclusive"


def difference_interval(k1: int, n1: int, k2: int, n2: int, z: float = Z90,
                        design_effect: float = 1.0) -> tuple[float, float] | None:
    """Newcombe's interval for the difference p1 - p2 of two samples, built from their Wilson intervals."""
    a = wilson_interval(k1, n1, z, design_effect)
    b = wilson_interval(k2, n2, z, design_effect)
    if a is None or b is None:
        return None
    p1, p2 = k1 / n1, k2 / n2
    return (p1 - p2 - math.hypot(p1 - a[0], b[1] - p2),
            p1 - p2 + math.hypot(a[1] - p1, p2 - b[0]))


def compare_rates(k1: int, n1: int, k2: int, n2: int, min_n: int = MIN_N, design_effect: float = 1.0) -> str:
    """'first' / 'second' has the higher rate when the 90% interval of the difference excludes zero."""
    if min(n1, n2) < min_n:
        return "insufficient"
    lo, hi = difference_interval(k1, n1, k2, n2, design_effect=design_effect)  # type: ignore[misc]
    if lo > 0:
        return "first"
    if hi < 0:
        return "second"
    return "inconclusive"


def t90(dof: int) -> float:
    """95th percentile of Student's t, for two-sided 90% intervals (Cornish-Fisher expansion around z)."""
    z = Z90
    return (z + (z ** 3 + z) / (4 * dof) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * dof ** 2)
            + (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * dof ** 3))


def ratio_interval(counts: list[float], samples: list[float]) -> tuple[float, float] | None:
    """90% interval of sum(counts) / sum(samples), with one pair per map and maps as the independent units.

    Unlike the Wilson interval it does not need a percentage, so it also covers damage or casts per round.
    """
    maps, total = len(samples), sum(samples)
    if maps < 2 or total <= 0:
        return None
    rate = sum(counts) / total
    variance = maps / (maps - 1) * sum((c - rate * n) ** 2 for c, n in zip(counts, samples, strict=True)) / total ** 2
    half = t90(maps - 1) * math.sqrt(variance)
    return rate - half, rate + half
