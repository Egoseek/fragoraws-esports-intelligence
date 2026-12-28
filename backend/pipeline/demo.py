"""Prepares the database of the public demo (app/demo.py): tables, fictional matches, and a few example reports.

It runs in every build of the demo. What is there already stays as it is, so the second time it has nothing to do.
"""
from __future__ import annotations

import sys

import psycopg
from alembic import command
from alembic.config import Config
from sqlalchemy import func, select

from app.assistant import gate
from app.assistant.claude import Control, ask_for_the_model
from app.assistant.service import RunRequest, execute
from app.config import BACKEND_DIR, get_settings
from app.db import SessionLocal
from app.models import Report
from app.routes.assistant import create_report
from app.schemas import ReportIn
from pipeline.sample import PLAYER_IDS, TEAM_IDS, stored_kinds, write_sample

SEED = 7
# One of each kind, written by the fixed rules. The last one stands at the top of the list.
EXAMPLES = (
    {"kind": "player", "player_id": PLAYER_IDS["kitespool"]},
    {"kind": "team", "team_id": TEAM_IDS["Cobalt Kites"]},
    {"kind": "compare", "team_id": TEAM_IDS["Amber Relay"], "team_b_id": TEAM_IDS["Cobalt Kites"]},
)


def prepare() -> int:
    settings = get_settings()
    kinds = _stored(settings.psycopg_dsn)
    if "real" in kinds:
        print("This database holds real matches. They must never be on a public website. Nothing was changed.",
              file=sys.stderr)
        return 2
    command.upgrade(Config(str(BACKEND_DIR / "alembic.ini")), "head")
    if "sample" in kinds:
        print("matches: there already")
    else:
        print("matches:", write_sample(settings.database_url, SEED, settings.trade_window_ms))
    print("example reports:", _write_examples() or "there already")
    print("AI:", _about_the_ai())
    return 0


def _stored(dsn: str) -> set[str]:
    with psycopg.connect(dsn) as conn:
        try:
            return stored_kinds(conn)
        except psycopg.errors.UndefinedTable:
            return set()  # a new database


def _about_the_ai() -> str:
    """For the owner, who reads it in the log of the build. A wrong key must not stop the demo."""
    if missing := gate.missing():
        return f"off. Still to set: {', '.join(missing)}"
    with SessionLocal() as db:
        left = gate.reports_left(db)
    problem = ask_for_the_model()
    return f"on, {left} of {get_settings().demo_ai_reports} reports left. " + (
        f"But it does not work yet: {problem}" if problem else "The AI service accepts the key.")


def _write_examples() -> int:
    with SessionLocal() as db:
        if db.scalar(select(func.count()).select_from(Report)):
            return 0
        for example in EXAMPLES:
            made = execute(db, RunRequest(mode="template", **example), lambda *_: None, Control())
            create_report(db, ReportIn(title=made["report"]["title"],
                                       **{key: made[key] for key in ReportIn.model_fields if key in made}))
        return len(EXAMPLES)
