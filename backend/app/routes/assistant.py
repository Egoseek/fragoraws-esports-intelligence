"""Scouting Desk: runs of the assistant, and saved reports."""
from __future__ import annotations

import re
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Path, Response
from fastapi.responses import PlainTextResponse, StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.background import BackgroundTask

from app import schemas
from app.assistant import gate, service
from app.assistant.claude import Control
from app.assistant.report import to_markdown
from app.config import get_settings
from app.db import get_db
from app.errors import NotFound
from app.models import Report

router = APIRouter()
DB = Annotated[Session, Depends(get_db)]
ReportId = Annotated[int, Path(ge=1)]
AccessCode = Annotated[str | None, Header(description="Public demo only: the code that opens its AI.")]


def not_in_the_demo() -> None:
    """Everybody can open the public demo, so nobody can leave something there or take something away."""
    if get_settings().public_demo:
        raise HTTPException(403, "Reports cannot be saved or deleted in the public demo.")


@router.get("/assistant/status", response_model=schemas.AssistantStatus, tags=["assistant"])
def get_assistant_status():
    return service.assistant_status()


@router.post("/assistant/access", response_model=schemas.AccessOut, tags=["assistant"])
def check_access(db: DB, access_code: AccessCode = None):
    """The public demo: is this access code right, and how many AI reports are left?"""
    gate.check(access_code)
    return {"reports_left": gate.reports_left(db)}


@router.post(
    "/assistant/run", tags=["assistant"],
    response_class=StreamingResponse,
    responses={200: {"model": schemas.AssistantRunResult,
                     "content": {"text/event-stream": {}},
                     "description": "Server-sent events: `run` {id}, `status` {message, mode?, model?, waits?}, `tool` "
                                    "{id, name, label, status: running|ok|error, ms?, error?}, `draft` {characters, "
                                    "title, sections, step, kind, text} while the AI writes, `report` "
                                    "(AssistantRunResult), `error` {message, retryable}, then `done`."}},
)
def post_assistant_run(req: service.RunRequest, access_code: AccessCode = None):
    """Generate a scouting report. Claude mode when Anthropic credentials are available, else template mode.

    Closing the connection stops the run at once. The same request then goes on from the steps that were finished.
    In the public demo, Claude mode needs the access code (403), and the number of its reports is limited (429). There
    it begins with the first call of `/assistant/runs/{id}/pause`, and it ends when these calls stop coming.
    """
    control = Control()
    service.admit(req, control, access_code)
    # The background task runs when the response ends, also when the browser closed it.
    return StreamingResponse(service.stream(req, control), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
                             background=BackgroundTask(service.left, control))


@router.post("/assistant/runs/{run_id}/pause", status_code=204, tags=["assistant"])
def pause_assistant_run(run_id: str, body: schemas.PauseIn):
    """Pause a run, or let it go on. The AI finishes the step that it is doing and starts no new one.

    In the public demo, this is also the sign that the page of the run is open. So the page repeats it every few seconds.
    """
    service.pause(run_id, body.paused)
    return Response(status_code=204)


@router.post("/assistant/runs/{run_id}/stop", status_code=204, tags=["assistant"])
def stop_assistant_run(run_id: str):
    """Stop a run at once, also where the server cannot see that its reader has gone. It may be over already."""
    service.stop(run_id)
    return Response(status_code=204)


def _summary(r: Report) -> dict:
    g = r.grounding or {}
    return {"id": r.id, "title": r.title, "kind": r.kind, "subject_id": r.subject_id, "source": r.source,
            "model": r.model, "created_at": r.created_at, "figures_checked": g.get("figures_checked"),
            "figures_matched": g.get("figures_matched")}


def _full(r: Report) -> dict:
    return {**_summary(r), "params": r.params or {}, "report": r.content, "grounding": r.grounding,
            "content_md": r.content_md}


def _get(db: Session, report_id: int) -> Report:
    r = db.get(Report, report_id)
    if r is None:
        raise NotFound("Report", str(report_id))
    return r


@router.get("/reports", response_model=list[schemas.ReportSummary], tags=["reports"])
def list_reports(db: DB):
    return [_summary(r) for r in db.scalars(select(Report).order_by(Report.created_at.desc(), Report.id.desc()))]


@router.post("/reports", response_model=schemas.ReportOut, status_code=201, tags=["reports"],
             dependencies=[Depends(not_in_the_demo)])
def create_report(db: DB, body: schemas.ReportIn):
    grounding = body.grounding.model_dump() if body.grounding else None
    params = {**body.params, **({"scope_text": body.scope_text} if body.scope_text else {})}
    r = Report(title=body.title, kind=body.kind, subject_id=body.subject_id, params=params,
               source=body.source, model=body.model, content=body.report.model_dump(), grounding=grounding,
               content_md="")
    db.add(r)
    db.flush()
    r.content_md = to_markdown(body.report, {
        "source": body.source, "model": body.model, "scope_text": body.scope_text or "",
        "created_at": r.created_at.strftime("%Y-%m-%d %H:%M UTC") if r.created_at else "", "grounding": grounding})
    db.commit()
    db.refresh(r)
    return _full(r)


@router.get("/reports/{report_id}", response_model=schemas.ReportOut, tags=["reports"])
def get_report(db: DB, report_id: ReportId):
    return _full(_get(db, report_id))


@router.get("/reports/{report_id}/markdown", response_class=PlainTextResponse, tags=["reports"])
def get_report_markdown(db: DB, report_id: ReportId):
    r = _get(db, report_id)
    slug = re.sub(r"[^a-z0-9]+", "-", r.title.lower()).strip("-")[:60] or "report"
    return PlainTextResponse(r.content_md, media_type="text/markdown; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="{slug}-{r.id}.md"'})


@router.delete("/reports/{report_id}", status_code=204, tags=["reports"], dependencies=[Depends(not_in_the_demo)])
def delete_report(db: DB, report_id: ReportId):
    db.delete(_get(db, report_id))
    db.commit()
    return Response(status_code=204)
