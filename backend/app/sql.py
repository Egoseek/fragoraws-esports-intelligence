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


def ratio(num: float | int | None, den: float | int | None, digits: int = 4) -> float | None:
    """num/den rounded, or None when the denominator is empty (never fake a 0%)."""
    if not den:
        return None
    return round((num or 0) / den, digits)
