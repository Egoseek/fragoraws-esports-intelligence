"""Assistant runs: mode selection, prompts, pause and stop, and the server-sent event stream."""
from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import threading
from collections import OrderedDict
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy.exc import InterfaceError, OperationalError
from sqlalchemy.orm import Session

from app.assistant import gate, template
from app.assistant.claude import NO_DATA, AssistantError, Control, Steps, run_claude
from app.assistant.report import ground, to_markdown
from app.assistant.tools import ToolContext, describe_scope
from app.cache import data_version
from app.config import Settings, get_settings
from app.db import SessionLocal
from app.errors import NotFound
from app.routes import analytics as api
from app.scope import Scope

log = logging.getLogger("c9intel.assistant")
Kind = Literal["team", "player", "compare", "question"]

# The app says "AI" and leaves the name of the service to the README.
DATA_NOTICE = ("The AI is an outside service. When you start a run, it gets your question and the statistics that "
               "it looks up (rates, counts, names). Raw match files and event logs are never sent.")


class RunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")  # a misspelled field should fail, not be ignored

    kind: Kind
    team_id: str | None = Field(None, max_length=64)
    team_b_id: str | None = Field(None, max_length=64)
    player_id: str | None = Field(None, max_length=64)
    question: str | None = Field(None, max_length=1500)
    mode: Literal["auto", "claude", "template"] = "auto"
    scope: Scope = Scope()

    @model_validator(mode="after")
    def _required(self) -> RunRequest:
        if self.question is not None:
            self.question = self.question.strip() or None
        need = {"team": ["team_id"], "player": ["player_id"], "compare": ["team_id", "team_b_id"],
                "question": ["question"]}[self.kind]
        missing = [k for k in need if not getattr(self, k)]
        if missing:
            raise ValueError(f"'{self.kind}' reports need: {', '.join(missing)}")
        if self.kind == "compare" and self.team_id == self.team_b_id:
            raise ValueError("pick two different teams")
        return self


def credential_source() -> str | None:
    """Where Anthropic credentials would come from, without contacting the API."""
    if get_settings().public_demo:  # nobody may spend the owner's credit by accident, see gate.py
        return "api_key" if gate.is_open() else None
    if get_settings().anthropic_api_key:
        return "api_key"
    try:
        from anthropic.lib.credentials import default_credentials
        return "profile" if default_credentials() is not None else None
    except Exception:  # unreadable profile: treat as not configured
        return None


def assistant_status() -> dict:
    s = get_settings()
    src = credential_source()
    return {"mode": "claude" if src else "template", "credential_source": src, "model": s.assistant_model,
            "effort": s.assistant_effort, "refusal_fallbacks": True, "data_notice": DATA_NOTICE,
            "needs_code": s.public_demo and bool(src)}


def _names(db: Session, req: RunRequest) -> dict[str, Any]:
    f = api.get_filters(db=db)
    teams = {t["id"]: t["name"] for t in f["teams"]}
    players = {p["id"]: p for p in f["players"]}
    out: dict[str, Any] = {}
    for key in ("team_id", "team_b_id"):
        tid = getattr(req, key)
        if tid:
            if tid not in teams:
                raise AssistantError(f"Team '{tid}' was not found.")
            out[key] = teams[tid]
    if req.player_id:
        if req.player_id not in players:
            raise AssistantError(f"Player '{req.player_id}' was not found.")
        out["player"] = players[req.player_id]
    return out


def build_prompt(req: RunRequest, names: dict[str, Any], scope_text: str) -> str:
    focus = f"\n\nThe coach's specific focus: {req.question}" if req.question and req.kind != "question" else ""
    if req.kind == "team":
        body = (f"Write an opponent scouting report on {names['team_id']} (team_id {req.team_id}) for a coaching staff "
                f"preparing to play them: overall profile, side and economy tendencies, map pool, compositions, key "
                f"players, and what to prepare.")
    elif req.kind == "player":
        pl = names["player"]
        body = (f"Write a player tendency report on {pl['name']} (player_id {req.player_id}, latest team "
                f"{pl.get('team_name') or 'unknown'}): role and agent pool, tendencies against role peers, map and side "
                f"splits, Operator use if relevant, and how to play against them.")
    elif req.kind == "compare":
        body = (f"Prepare {names['team_id']} (team_id {req.team_id}) for a match against {names['team_b_id']} (team_id "
                f"{req.team_b_id}): the matchups that favor either side, the differences that are clear, how both "
                f"have done on each map, head-to-head history, and what the staff should review.")
    else:
        context = []
        if req.team_id:
            context.append(f"team {names['team_id']} (team_id {req.team_id})")
        if req.player_id:
            context.append(f"player {names['player']['name']} (player_id {req.player_id})")
        body = f"A coach asks: {req.question}"
        if context:
            body += "\n\nContext they selected: " + "; ".join(context) + "."
        body += ("\n\nAnswer as a scouting report. If the data cannot answer part of the question, say so in "
                 "data_gaps rather than guessing.")
    return f"{body}{focus}\n\nData scope for every tool call: {scope_text}."


# The finished steps of the latest runs that were stopped or cut off. They are paid for, so the same request goes on
# from them. The data version is a part of the key: after a new import the AI must read everything again.
KEPT_RUNS = 5
_kept: OrderedDict[str, Steps] = OrderedDict()
_latest: dict[str, Control] = {}  # the latest run of every request that goes on
_lock = threading.Lock()


def _key(db: Session, req: RunRequest, s: Settings) -> str:
    return json.dumps([req.model_dump(mode="json"), s.assistant_model, s.assistant_effort, data_version(db)], sort_keys=True)


def _keep(key: str, steps: Steps) -> None:
    with _lock:
        _kept[key] = steps
        _kept.move_to_end(key)
        while len(_kept) > KEPT_RUNS:
            _kept.popitem(last=False)


def _take(key: str, control: Control) -> Steps | None:
    """What an earlier run with the same request has finished. It belongs to one run only, which adds its own steps.

    A run that was stopped a moment ago can still be reading data. Its steps are there when it is over.
    """
    with _lock:
        before, _latest[key] = _latest.get(key), control
    if before and before.stop.is_set():
        before.over.wait(5)
    with _lock:
        return _kept.pop(key, None)


def _leave(key: str, control: Control) -> None:
    with _lock:
        if _latest.get(key) is control:
            del _latest[key]


def execute(db: Session, req: RunRequest, emit, control: Control) -> dict:
    settings = get_settings()
    ctx = ToolContext(db=db, scope=req.scope)
    ledger: list[Any] = []
    scope_text = describe_scope(req.scope)
    src = credential_source()
    if req.mode == "claude" and not src:
        raise AssistantError("No AI is connected. The README explains how to connect one.")
    if req.mode == "claude" and settings.public_demo and not control.admitted:
        raise AssistantError("The AI of this demo needs an access code.")
    # The demo never takes its AI by itself: it must be asked for.
    mode = "claude" if (req.mode == "claude" or (req.mode == "auto" and src and not settings.public_demo)) else "template"
    if mode == "template" and req.kind == "question":
        raise AssistantError("Your own questions need the AI. Connect one as the README explains, or pick a team, "
                             "player or matchup report.")
    names = _names(db, req)
    emit("status", {"message": "Starting", "mode": mode, "model": settings.assistant_model if mode == "claude" else None,
                    "scope_text": scope_text})

    meta: dict[str, Any] = {"model": None, "served_by": None, "turns": 0, "tool_calls": 0, "usage": None}
    if mode == "claude":
        key = _key(db, req, settings)
        steps = _take(key, control) or Steps([{"role": "user", "content": build_prompt(req, names, scope_text)}])
        begin = steps.turns
        try:
            report, meta = run_claude(ctx, steps, model=settings.assistant_model, effort=settings.assistant_effort,
                                      api_key=settings.anthropic_api_key, emit=emit, control=control)
        except Exception as e:
            # The finished steps are paid for, whatever went wrong. But when they may be the reason, every new run would
            # fail like this one: the error says so, or, if nobody has foreseen it, this run did not get one step further.
            start_over = e.start_over if isinstance(e, AssistantError) else steps.turns == begin
            if steps.turns and not start_over:
                _keep(key, steps)
            raise
        finally:
            _leave(key, control)
        ledger = steps.ledger
    elif req.kind == "team":
        report = template.team_report(ctx, req.team_id, emit, ledger, scope_text)
    elif req.kind == "player":
        report = template.player_report(ctx, req.player_id, emit, ledger, scope_text)
    else:
        report = template.compare_report(ctx, req.team_id, req.team_b_id, emit, ledger, scope_text)

    emit("status", {"message": "Checking the figures against the data"})
    grounding = ground(report, ledger, scope_text)
    created = datetime.now(UTC).isoformat(timespec="seconds")
    source = "ai" if mode == "claude" else "template"
    md = to_markdown(report, {"source": source, "model": meta.get("served_by") or meta.get("model"),
                              "created_at": created[:16].replace("T", " ") + " UTC", "scope_text": scope_text,
                              "grounding": grounding})
    subject = {"team": req.team_id, "player": req.player_id, "compare": f"{req.team_id}:{req.team_b_id}",
               "question": req.team_id or req.player_id}[req.kind]
    return {"report": report.model_dump(), "grounding": grounding, "markdown": md, "source": source,
            "model": meta.get("model"), "served_by": meta.get("served_by"), "turns": meta.get("turns"),
            "tool_calls": meta.get("tool_calls"), "usage": meta.get("usage"), "kind": req.kind,
            "subject_id": subject, "params": req.model_dump(mode="json"), "scope_text": scope_text,
            "created_at": created}


def _sse(event: str, data: Any) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str, separators=(',', ':'))}\n\n"


_running: dict[str, Control] = {}


def admit(req: RunRequest, control: Control, code: str | None) -> None:
    """In the public demo, a run of the AI needs the access code, and it is counted. Everything else may start at once."""
    if req.mode == "claude" and get_settings().public_demo and gate.is_open():
        gate.check(code)
        gate.admit(control)


def pause(run_id: str, paused: bool) -> None:
    """The AI finishes the step that it is doing, because that one is paid for, and then it waits."""
    if get_settings().public_demo:
        if not gate.tell(run_id, paused=paused):
            raise NotFound("Run", run_id)
        return
    control = _running.get(run_id)
    if control is None:
        raise NotFound("Run", run_id)
    (control.pause.set if paused else control.pause.clear)()


def stop(run_id: str) -> None:
    """Ends a run at once. If it is over already, there is nothing left to do."""
    if control := _running.get(run_id):
        control.stop.set()
    if get_settings().public_demo:
        gate.tell(run_id, stopped=True)


def left(control: Control) -> None:
    """The response has ended, or the reader has closed it. The connection to the AI closes before the server moves on."""
    control.stop.set()
    control.over.wait(5)


def _for_the_reader(e: AssistantError) -> str:
    """Visitors of the demo cannot add credit or change a key. The reason stands in the log, for the owner."""
    if not (e.owner and get_settings().public_demo):
        return str(e)
    log.error("The AI of the demo does not work: %s", e)
    return gate.NOT_OPEN


async def stream(req: RunRequest, control: Control) -> AsyncIterator[str]:
    """Run in a worker thread and relay its events as SSE.

    When the reader stops the run or closes the page, the web server ends this generator at once. That stops the run,
    also in the middle of an answer of the AI.
    """
    loop = asyncio.get_running_loop()
    q: asyncio.Queue = asyncio.Queue()

    def put(item: tuple[str, dict] | None) -> None:
        with contextlib.suppress(RuntimeError):  # the web server is gone, and its loop with it
            loop.call_soon_threadsafe(q.put_nowait, item)

    def emit(event: str, data: dict) -> None:
        put((event, data))

    def worker() -> None:
        db = SessionLocal()
        try:
            emit("report", execute(db, req, emit, control))
        except AssistantError as e:
            emit("error", {"message": _for_the_reader(e), "retryable": e.retryable})
        except (OperationalError, InterfaceError):
            log.exception("the database does not answer")
            emit("error", {"message": NO_DATA, "retryable": True})
        except Exception:
            log.exception("assistant run failed")
            emit("error", {"message": "Something went wrong here, and not with your choice. Try again."
                           if get_settings().public_demo else "The assistant hit an internal error; see the API log.",
                           "retryable": True})
        finally:
            try:
                db.close()
            except Exception:  # a broken connection; the rest must happen all the same
                log.warning("the connection to the database was lost", exc_info=True)
            if control.admitted and not control.costs:
                gate.give_back(control)
            control.over.set()
            put(None)

    _running[control.id] = control
    threading.Thread(target=worker, name="assistant-run", daemon=True).start()
    if control.admitted:
        threading.Thread(target=gate.follow, args=(control,), name="assistant-gate", daemon=True).start()
    try:
        yield _sse("run", {"id": control.id})
        while True:
            try:
                item = await asyncio.wait_for(q.get(), timeout=1)
            except TimeoutError:
                yield ": keep-alive\n\n"  # some servers notice a closed page only when they send something
                continue
            if item is None:
                yield _sse("done", {})
                return
            yield _sse(*item)
    finally:
        del _running[control.id]
        control.stop.set()
