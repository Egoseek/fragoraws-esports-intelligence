"""Tiny helpers for running parametrised SQL and shaping results."""
from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session


def rows(db: Session, sql: str, params: Mapping[str, Any] | None = None) -> list[dict]:
    return [dict(r) for r in db.execute(text(sql), dict(params or {})).mappings().all()]


def one(db: Session, sql: str, params: Mapping[str, Any] | None = None) -> dict | None:
    r = db.execute(text(sql), dict(params or {})).mappings().first()
    return dict(r) if r else None


def ratio(num: float | int | None, den: float | int | None, digits: int = 6) -> float | None:
    """num/den, or None when the denominator is empty (never fake a 0%).

    Six decimals: the pages round for display, and rounding 0.73248 to 0.7325 first would show 73.3%, not 73.2%.
    """
    if not den:
        return None
    return round((num or 0) / den, digits)
