"""Small statistics helpers used to keep conclusions honest about sample size."""
from __future__ import annotations

import math


def wilson_interval(successes: int, n: int, z: float = 1.645) -> tuple[float, float] | None:
    """Wilson score interval for a binomial proportion (default 90% two-sided)."""
    if n <= 0:
        return None
    p = successes / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return max(0.0, centre - half), min(1.0, centre + half)


def compare_to_baseline(successes: int, n: int, baseline: float | None, min_n: int = 20) -> str:
    """'above' / 'below' when the 90% interval excludes the baseline, else 'inconclusive'."""
    if baseline is None or n < min_n:
        return "insufficient"
    lo, hi = wilson_interval(successes, n)  # type: ignore[misc]
    if lo > baseline:
        return "above"
    if hi < baseline:
        return "below"
    return "inconclusive"
