"""The AI in the public demo (app/demo.py): who may use it, how often, and how a pause or a stop reaches a run.

Every AI report costs the owner of the demo money. So the AI stays off until the owner has set three things: the key of
the AI service, an access code that visitors must enter, and how many AI reports there may be in all.

The demo runs as functions that share no memory. The request that pauses or stops a run can reach another function than
the one that works on it. So every AI run of the demo is a row in the database: it counts the run, and while the run goes
on, its function looks there for what the visitor wants, once a second and right before every step of the AI.

A function may not notice either that a page was closed. So the page of a run says every few seconds that it is still
open (frontend/src/lib/assistant.ts). The AI is not asked before the first of these signs, and a run without them ends.
"""
from __future__ import annotations

import hmac
import logging
import threading
import time
from urllib.parse import unquote

from fastapi import HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.assistant.claude import Control
from app.config import get_settings
from app.db import SessionLocal
from app.models import DemoRun

log = logging.getLogger("c9intel.assistant")

SHORTEST_CODE = 8  # a shorter one could be guessed
LOOK_EVERY_S = 1.0
FIRST_SIGN_S = 30.0  # so long a run waits for the first sign of its page
SILENCE_S = 75.0  # and so long for the next one: a browser can slow a page in the background down to one sign a minute
TIME_LIMIT_S = 280.0  # the hosting service cuts a function off after 300 seconds, without a word to the visitor
ONE_AT_A_TIME = 20261228  # any number: the name of the lock

NOT_OPEN = "The AI of this demo is not available at the moment. Choose 'Offline rules (no AI)', or try again later."
WRONG_CODE = "This access code is not right."
USED_UP = "All AI reports of this demo are used up. The offline rules still write reports."
TOO_LONG = ("In this demo, a run of the AI can take about five minutes, pauses included, and this one took longer. "
            "Try again, or choose 'Offline rules (no AI)'.")
SILENT = "The AI stopped, because this page had not answered for a while. Keep the page open, and try again."


def missing() -> list[str]:
    """What the owner still has to set. Without all three, the demo has no AI."""
    s = get_settings()
    there = {"ANTHROPIC_API_KEY": bool(s.anthropic_api_key),
             f"DEMO_AI_CODE ({SHORTEST_CODE} characters or more)": len(s.demo_ai_code or "") >= SHORTEST_CODE,
             "DEMO_AI_REPORTS (a number above 0)": s.demo_ai_reports > 0}
    return [name for name, ok in there.items() if not ok]


def is_open() -> bool:
    return not missing()


def check(code: str | None) -> None:
    """Refuses everybody without the code. The comparison takes the same time for every wrong one."""
    if not is_open():
        raise HTTPException(404, "There is no AI here that needs an access code.")
    given = unquote(code or "").strip()  # the website writes it like a part of an address: a header has only plain letters
    if not hmac.compare_digest(given.encode(), (get_settings().demo_ai_code or "").encode()):
        raise HTTPException(403, WRONG_CODE)


def reports_left(db: Session) -> int:
    return max(0, get_settings().demo_ai_reports - (db.scalar(select(func.count()).select_from(DemoRun)) or 0))


def admit(control: Control) -> None:
    """Counts a run before it starts. One after the other, so that two visitors never share the last report."""
    with SessionLocal() as db:
        db.execute(select(func.pg_advisory_xact_lock(ONE_AT_A_TIME)))
        if not reports_left(db):
            raise HTTPException(429, USED_UP)
        db.add(DemoRun(id=control.id))
        db.commit()
    control.admitted, control.here = True, False
    lock = threading.Lock()
    control.look = lambda: _look(control, lock)


def give_back(control: Control) -> None:
    """The AI was never asked, or its service refused, so the run cost nothing and does not count."""
    try:
        with SessionLocal() as db:
            db.execute(delete(DemoRun).where(DemoRun.id == control.id))
            db.commit()
    except SQLAlchemyError:
        log.warning("a run of the demo was not given back", exc_info=True)


def tell(run_id: str, **wish: bool) -> bool:
    """Writes down what the visitor wants, `paused` or `stopped`, and that their page is open. False when there is no
    such run."""
    with SessionLocal() as db:
        known = db.execute(update(DemoRun).where(DemoRun.id == run_id).values(seen_at=func.now(), **wish)).rowcount
        db.commit()
    return bool(known)


def _look(control: Control, lock: threading.Lock) -> float | None:
    """Passes on what the visitor wants. Returns how many seconds ago their page gave its last sign, if that is known."""
    with lock:  # one look after the other, so that an older answer never comes after a newer one
        try:
            with SessionLocal() as db:
                row = db.execute(select(DemoRun.paused, DemoRun.stopped, (func.now() - DemoRun.seen_at).label("silence"))
                                 .where(DemoRun.id == control.id)).one_or_none()
        except SQLAlchemyError:
            log.warning("could not look what the visitor wants", exc_info=True)
            return None
        if row is None or row.silence is None:
            return None
        (control.pause.set if row.paused else control.pause.clear)()
        if row.stopped:
            control.stop.set()
        control.here = True
        return row.silence.total_seconds()


def follow(control: Control) -> None:
    """Stands next to a run until it is over: passes on what the visitor wants, and ends the run in time."""
    begin = sign = time.monotonic()
    while not control.over.wait(LOOK_EVERY_S if control.here else LOOK_EVERY_S / 4):
        silence = control.look()
        now = time.monotonic()
        if silence is not None:
            sign = now - silence
        if now - begin > TIME_LIMIT_S:
            control.why = TOO_LONG
        elif now - sign > (SILENCE_S if control.here else FIRST_SIGN_S):
            control.why = SILENT
        elif not control.stop.is_set():
            continue
        control.stop.set()
        return
