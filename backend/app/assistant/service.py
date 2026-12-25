"""Assistant runs: mode selection, prompts, and the server-sent event stream."""
from __future__ import annotations

import json
import logging
import queue
import threading
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy.orm import Session

from app.assistant import template
from app.assistant.claude import AssistantError, run_claude
from app.assistant.report import ground, to_markdown
from app.assistant.tools import ToolContext, describe_scope
from app.config import get_settings
from app.db import SessionLocal
from app.routes import analytics as api
from app.scope import Scope

log = logging.getLogger("c9intel.assistant")
Kind = Literal["team", "player", "compare", "question"]

DATA_NOTICE = ("Claude mode sends the aggregated statistics returned by the assistant's tools (rates, counts, "
               "names) and your question to the Anthropic API when you start a run. Raw match files and event "
               "logs are never sent.")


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
            "effort": s.assistant_effort, "refusal_fallbacks": True, "data_notice": DATA_NOTICE}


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


def execute(db: Session, req: RunRequest, emit, cancel: threading.Event) -> dict:
    settings = get_settings()
    ctx = ToolContext(db=db, scope=req.scope)
    ledger: list[Any] = []
    scope_text = describe_scope(req.scope)
    src = credential_source()
    if req.mode == "claude" and not src:
        raise AssistantError("No Anthropic credentials found. Run `ant auth login` or set ANTHROPIC_API_KEY, "
                             "then restart the API.")
    mode = "claude" if (req.mode == "claude" or (req.mode == "auto" and src)) else "template"
    if mode == "template" and req.kind == "question":
        raise AssistantError("Free-form questions need Claude. Sign in with `ant auth login` (or set "
                             "ANTHROPIC_API_KEY), or pick a team, player or matchup report.")
    names = _names(db, req)
    emit("status", {"message": "Starting", "mode": mode, "model": settings.assistant_model if mode == "claude" else None,
                    "scope_text": scope_text})

    meta: dict[str, Any] = {"model": None, "served_by": None, "turns": 0, "tool_calls": 0, "usage": None}
    if mode == "claude":
        report, meta = run_claude(ctx, build_prompt(req, names, scope_text), model=settings.assistant_model,
                                  effort=settings.assistant_effort, api_key=settings.anthropic_api_key,
                                  emit=emit, cancel=cancel, ledger=ledger)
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


def stream(req: RunRequest, cancel: threading.Event) -> Iterator[str]:
    """Run in a worker thread and relay its events as SSE.

    The route sets `cancel` as soon as the browser disconnects; the run then stops before its next
    step, so no further model turn starts.
    """
    q: queue.Queue = queue.Queue()

    def emit(event: str, data: dict) -> None:
        q.put((event, data))

    def worker() -> None:
        db = SessionLocal()
        try:
            emit("report", execute(db, req, emit, cancel))
        except AssistantError as e:
            emit("error", {"message": str(e), "retryable": e.retryable})
        except Exception:
            log.exception("assistant run failed")
            emit("error", {"message": "The assistant hit an internal error; see the API log.", "retryable": True})
        finally:
            db.close()
            q.put(None)

    threading.Thread(target=worker, name="assistant-run", daemon=True).start()
    try:
        while not cancel.is_set():
            try:
                item = q.get(timeout=1)
            except queue.Empty:
                # The server can only notice a closed page between two messages, so one is sent every second.
                yield ": keep-alive\n\n"
                continue
            if item is None:
                yield _sse("done", {})
                return
            yield _sse(*item)
    finally:
        cancel.set()
