"""Claude mode: a manual tool loop on the Messages API that ends in a structured scouting report.

The loop is written by hand (not the SDK tool runner) because every tool call is streamed
to the browser as a progress event, tool output is recorded for the grounding check, and
the reader can pause and stop a run.

Credit: the service bills what the model reads and writes, also for an answer that nobody waits
for. So a stop closes the connection in the middle of an answer, a pause starts no new one, and
the finished steps are kept (`Steps`), so that the same request goes on from them.

Data handling: only the compact aggregates returned by app.assistant.tools are sent, and
only when the user starts a run. No files, message threads or hosted agents are used.
"""
from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import threading
import time
from collections.abc import Callable, Coroutine
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

from pydantic import ValidationError

from app.assistant.report import REPORT_SCHEMA, ScoutingReport, draft_of
from app.assistant.tools import DATA_LIMITS, TOOLS, ToolContext, api_tool_definitions

if TYPE_CHECKING:
    import anthropic  # loading it takes as long as the rest of the API, so only a run of the AI does it

log = logging.getLogger("c9intel.assistant")

MAX_TURNS = 10
MAX_TOKENS = 32000
FALLBACK_BETA = "server-side-fallback-2026-07-01"
DRAFT_EVERY_S = 0.2  # so often the reader sees how far the text is
LISTEN_EVERY_S = 0.1  # so often a run looks whether the reader has paused or stopped it

SYSTEM_PROMPT = """You are the scouting analyst inside Cloud9 Esports Intelligence, a VALORANT analytics tool for professional coaches. You write scouting reports from GRID match data, which you can see only through the tools.

Getting the data:
- Resolve names with find_teams / find_players unless the request already gives ids, then fetch what the question needs. Two to five tool calls are usually enough.
- Map and league figures differ between circuits: pass the circuit of the team you write about to get_map_overview and get_league_overview.

Figures:
- Every number you write must come from a tool result in this conversation; rounding is fine. Do not compute new statistics, extrapolate, or use figures from memory or general VALORANT knowledge. If a figure you want is not available, list it under data_gaps instead.
- Copy percentages with the decimal the tool gives. Evidence entries: one figure per entry; label = the statistic, value = the figure (with % or units), sample = what it was computed on, taken from the same tool row (e.g. "412 rounds", "9 maps", "428 opening duels"). Write a record as "6 of 13"; give a gap between two teams as two entries, one per team.
- Before you write highest, lowest, best, worst, most or least, check every row of that list in the tool result, including rows you do not mention elsewhere. If you leave rows out, for example because of a small sample, name the group you compared ("the lowest of the maps with 3 or more played").
- When you list the situations, maps or metrics that fit a description, name all of them or say which ones you leave out.

Verdicts:
- Mark each finding. "observation": something the data shows directly, stated with its sample size. "hypothesis": an interpretation, a likely cause or a tactical read the data suggests but does not prove; phrase it as something to confirm in VOD review.
- With fewer than about 30 rounds or 3 maps, say "small sample" next to the figure. Never write just "weak" for it: a coach reads that as a verdict on the team.
- Call a team rate a strength or weakness only when the tool's flag says so, and say whose average you compare with (the tool gives it, for example the VCT average). Say that one team is better than the other on a metric only when clear_edge names it; otherwise say the gap is not clear, or not tested where the tool gives no clear_edge at all. A player's tendency counts only when its direction is higher or lower.
- A flag, an average and a clear_edge belong to the filter they were fetched with: a team report for one map gives them for that map and its sides, compare_teams for all maps together. Never carry a verdict over to another map, side or site. Where you have no average for a figure, do not write good, poor, strong or weak (or "well", "poorly"): give the rate with its sample, or set it next to the same team's overall rate, and say that the difference is not tested.
- Averages per site exist: get_map_overview gives the win rate after a plant on each site for attackers and defenders. If you did not fetch a comparison, write that this report does not include it, never that there is none.
- When points_to is "both", the two flags offset each other: the edge is open. Do not advise relying on these rounds or giving them up.
- One result is one piece of evidence. A clear edge on a map already contains every match played there, so do not add one of these matches as a second reason.
- Keep buys apart: a low buy is an eco or a semi-eco, a semi-buy is neither, and anti-eco means the team's own full buy against an eco or a semi-eco.
- A review area must rest on figures for exactly that map, side, site or type of round. Never send the coach to rounds that your own figures show as a strength.

Time and line-ups:
- The data can end long before today. Say up to which date it goes for each team, and write "the line-up of their latest maps", never just "current". The map rotation is also the one of that date.
- A roster entry with recent_maps 0 may have left the line-up. Season figures and the head-to-head record include matches with earlier line-ups: when the line-up has changed, say so next to the record, and how the latest line-ups did against each other.
- Prefer maps in the rotation and compositions marked recent.
- The feed has no map picks or bans. Describe map records; never state what a team will pick or ban.

Words:
- The coach has never seen the tools. Do not write their names, the names of their fields or their fixed values (such as clear_edge, points_to, flag, "in scope" or "recent_maps 0"), and do not write about the tools, the feed or what you fetched. Say it in plain words: "clearly better", "no clear difference", "clearly above the VCT average", "did not play in the latest maps", "this report does not include".
- The data does not say which pronouns a player uses: write the player's name or "they", never "he" or "she".
- Write for a coach preparing a match: specific, compact, no hype. 3 to 6 sections, 2 to 5 findings each, 3 to 6 review areas.

Limits of this data, worth stating when relevant:
""" + "\n".join(f"- {x}" for x in DATA_LIMITS)


class AssistantError(Exception):
    """A run failure with a message fit for the user.

    `start_over`: the finished steps can be the reason, so the next run must not go on from them.
    """

    def __init__(self, message: str, retryable: bool = False, start_over: bool = False):
        super().__init__(message)
        self.retryable = retryable
        self.start_over = start_over


@dataclass
class Control:
    """What the reader can do with a run while it goes on."""

    stop: threading.Event = field(default_factory=threading.Event)
    pause: threading.Event = field(default_factory=threading.Event)


@dataclass
class Steps:
    """The finished steps of a run, up to the point where the model is asked again. A run can go on from there."""

    messages: list[dict]
    ledger: list[Any] = field(default_factory=list)  # what the tools returned, for the check of the figures
    shown: list[dict] = field(default_factory=list)  # the data requests as the reader sees them
    turns: int = 0
    served_by: str | None = None
    usage: dict[str, int] = field(default_factory=lambda: {
        "input_tokens": 0, "output_tokens": 0, "cache_read_input_tokens": 0, "cache_creation_input_tokens": 0})


def make_client(api_key: str | None) -> anthropic.AsyncAnthropic:
    import anthropic

    # Without an explicit key the SDK resolves ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN or an `ant auth login` profile.
    return anthropic.AsyncAnthropic(api_key=api_key, max_retries=2) if api_key else anthropic.AsyncAnthropic(max_retries=2)


def _api_error(e: anthropic.AnthropicError) -> AssistantError:
    import anthropic

    if not isinstance(e, anthropic.APIError):  # credentials could not be loaded or refreshed
        return AssistantError("Your sign-in to the AI service has expired or cannot be read. Sign in again as the README explains.")
    if isinstance(e, anthropic.AuthenticationError):
        return AssistantError("The AI service rejected the credentials. Check the API key in .env or sign in again.")
    if isinstance(e, anthropic.PaymentRequiredError):
        return AssistantError("The account at the AI service has no credit left. Add credit, or choose 'Offline rules (no AI)'.")
    if isinstance(e, anthropic.PermissionDeniedError):
        return AssistantError("These credentials are not allowed to use the configured AI model.")
    if isinstance(e, anthropic.NotFoundError):
        return AssistantError("The configured assistant model was not found. Check ASSISTANT_MODEL.")
    if isinstance(e, (anthropic.EnforcedSpendLimitReachedError, anthropic.ContractSpendLimitReachedError)):
        return AssistantError("The spend limit at the AI service is reached. Raise it, or choose 'Offline rules (no AI)'.")
    if isinstance(e, anthropic.RateLimitError):
        return AssistantError("The AI service got too many requests. Try again in a minute.", retryable=True)
    if isinstance(e, anthropic.BadRequestError):
        return AssistantError(f"The AI service rejected the request: {e.message}", start_over=True)
    # An error in the middle of a stream arrives with status 200, so the type is checked before the status.
    if getattr(e, "type", None) in ("overloaded_error", "api_error"):
        return AssistantError("The AI service is overloaded right now. Try again in a minute.", retryable=True)
    if isinstance(e, anthropic.APIStatusError):
        return AssistantError(f"The AI service reported an error ({e.status_code}). Try again shortly.", retryable=e.status_code >= 500)
    if isinstance(e, anthropic.APIConnectionError):
        return AssistantError("Could not reach the AI service. Check the network connection.", retryable=True)
    return AssistantError(f"The AI service reported an error: {e}")


def run_tool(ctx: ToolContext, name: str, raw_input: Any) -> tuple[dict | None, str | None, Any]:
    """Validate and execute one tool call. Returns (result, error, parsed_args)."""
    tool = TOOLS.get(name)
    if tool is None:
        return None, f"Unknown tool '{name}'.", None
    try:
        args = tool.args.model_validate(raw_input if isinstance(raw_input, dict) else {})
    except ValidationError as e:
        # Inputs stream eagerly, so they are validated here; send the raw input back as the API docs describe.
        return None, json.dumps({"INVALID_JSON": json.dumps(raw_input, default=str)[:2000],
                                 "errors": [err["msg"] for err in e.errors()][:5]}), None
    try:
        return tool.run(ctx, args), None, args
    except Exception as e:  # NotFound and friends become an error result Claude can react to
        detail = getattr(e, "detail", None) or str(e) or type(e).__name__
        return None, f"Tool failed: {detail}", args


def _content_to_return(blocks: list[Any]) -> list[Any]:
    """An assistant turn as the API wants it back.

    When another model took over in the middle of a turn, the first model's thinking and tool calls before
    the `fallback` block must be left out, and those tool calls must not be answered.
    """
    cut = max((i for i, b in enumerate(blocks) if b.type == "fallback"), default=-1)
    return [b for i, b in enumerate(blocks) if i > cut or b.type not in ("thinking", "redacted_thinking", "tool_use")]


def _draft_teller(emit: Callable[[str, dict], None]) -> Callable[[Any], None]:
    """Listens to the stream of a turn and passes on what is already written of the report."""
    last = float("-inf")

    def hear(event: Any) -> None:
        nonlocal last
        if getattr(event, "type", None) != "text" or time.monotonic() - last < DRAFT_EVERY_S:
            return
        draft = draft_of(event.snapshot)
        if draft:
            last = time.monotonic()
            emit("draft", draft)

    return hear


async def _answer(client: anthropic.AsyncAnthropic, request: dict, hear: Callable[[Any], None]) -> Any:
    async with client.beta.messages.stream(**request) as stream:
        async for event in stream:
            hear(event)
        return await stream.get_final_message()


async def _unless_stopped(answer: Coroutine[Any, Any, Any], stop: threading.Event) -> Any:
    """Wait for an answer, but not longer than the reader does.

    A stop closes the connection, so the model does not go on. It works at any moment: also while the model thinks,
    when nothing arrives for a long time, and while the SDK waits before another attempt.
    """
    task = asyncio.ensure_future(answer)
    while not task.done():
        await asyncio.wait({task}, timeout=LISTEN_EVERY_S)
        if stop.is_set() and not task.done():
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await task  # until the connection is closed
            raise AssistantError("Run stopped.")
    return task.result()


async def _while_paused(ctx: ToolContext, control: Control, emit: Callable[[str, dict], None]) -> None:
    if not control.pause.is_set() or control.stop.is_set():
        return
    emit("status", {"message": "Paused: the AI waits", "waits": True})
    ctx.db.rollback()  # a pause can be long, and an open transaction would keep the tables from being filled again
    while control.pause.is_set() and not control.stop.is_set():
        await asyncio.sleep(LISTEN_EVERY_S)


def run_claude(ctx: ToolContext, steps: Steps, *, model: str, effort: str, api_key: str | None,
               emit: Callable[[str, dict], None], control: Control) -> tuple[ScoutingReport, dict]:
    """Ask the model step by step until the report is written. `steps` grows with every finished step."""
    return asyncio.run(_run(ctx, steps, model, effort, api_key, emit, control))


async def _run(ctx: ToolContext, steps: Steps, model: str, effort: str, api_key: str | None,
               emit: Callable[[str, dict], None], control: Control) -> tuple[ScoutingReport, dict]:
    import anthropic

    request = {
        "model": model,
        "max_tokens": MAX_TOKENS,
        "system": SYSTEM_PROMPT,
        "tools": api_tool_definitions(),
        "messages": steps.messages,
        "output_config": {"effort": effort, "format": {"type": "json_schema", "schema": REPORT_SCHEMA}},
        "cache_control": {"type": "ephemeral"},
        "betas": [FALLBACK_BETA],
        "fallbacks": "default",
    }
    tell_draft = _draft_teller(emit)
    unreadable = 0
    if steps.turns:
        emit("status", {"message": "Going on from the finished steps"})
        for call in steps.shown:
            emit("tool", call)

    async with make_client(api_key) as client:
        while steps.turns < MAX_TURNS:
            await _while_paused(ctx, control, emit)
            if control.stop.is_set():
                raise AssistantError("Run stopped.")
            emit("status", {"message": "The AI is reading the data" if steps.turns else "The AI is planning the report",
                            "turn": steps.turns + 1})
            try:
                msg = await _unless_stopped(_answer(client, request, tell_draft), control.stop)
            except anthropic.AnthropicError as e:
                raise _api_error(e) from e
            except ValueError as e:
                # The SDK could not parse an eagerly streamed tool input; there is no block to answer, so re-issue.
                unreadable += 1
                log.warning("unparseable streamed tool input (attempt %s): %s", unreadable, e)
                if unreadable > 2:
                    raise AssistantError("The AI's data request could not be read after several attempts.") from e
                continue

            for k in steps.usage:
                steps.usage[k] += getattr(msg.usage, k, 0) or 0
            if msg.model and msg.model != model:
                steps.served_by = msg.model

            if msg.stop_reason == "refusal":
                raise AssistantError("The AI declined this request. Try rephrasing the question.", start_over=True)
            if msg.stop_reason == "max_tokens":
                raise AssistantError("The response ran past the output limit. Try a narrower question.", retryable=True)

            content = _content_to_return(msg.content)
            tool_uses = [b for b in content if b.type == "tool_use"]
            if tool_uses or msg.stop_reason == "pause_turn":
                step = [{"role": "assistant", "content": content}]
                if msg.stop_reason != "pause_turn":
                    # All of them, also after a stop: they cost nothing, and only with the answers the step is finished.
                    step.append({"role": "user", "content": [_use_tool(ctx, steps, tu, emit) for tu in tool_uses]})
                steps.messages += step
                steps.turns += 1
                continue

            text = "".join(b.text for b in msg.content if b.type == "text").strip()
            if not text:
                raise AssistantError("The AI finished without writing a report.", retryable=True)
            try:
                report = ScoutingReport.model_validate_json(text)
            except ValidationError as e:
                raise AssistantError("The AI's report did not match the expected format.", retryable=True) from e
            return report, {"model": model, "served_by": steps.served_by, "turns": steps.turns + 1,
                            "tool_calls": len(steps.shown), "usage": steps.usage}

    raise AssistantError(f"Stopped after {MAX_TURNS} turns without a finished report.", retryable=True, start_over=True)


def _use_tool(ctx: ToolContext, steps: Steps, tu: Any, emit: Callable[[str, dict], None]) -> dict:
    """Do what the model asks for, show it to the reader, and give the answer as the API wants it back."""
    tool = TOOLS.get(tu.name)
    label = tu.name
    if tool:
        with contextlib.suppress(ValidationError, TypeError):  # run_tool reports bad input below
            label = tool.label(tool.args.model_validate(tu.input))
    call = {"id": tu.id, "name": tu.name, "label": label}
    emit("tool", {**call, "input": tu.input, "status": "running"})
    t0 = time.perf_counter()
    result, error, _ = run_tool(ctx, tu.name, tu.input)
    ms = round((time.perf_counter() - t0) * 1000)
    if error:
        steps.shown.append({**call, "status": "error", "ms": ms, "error": error[:300]})
        answer = {"type": "tool_result", "tool_use_id": tu.id, "content": error, "is_error": True}
    else:
        steps.ledger.append(result)
        steps.shown.append({**call, "status": "ok", "ms": ms})
        answer = {"type": "tool_result", "tool_use_id": tu.id,
                  "content": json.dumps(result, default=str, separators=(",", ":"))}
    emit("tool", steps.shown[-1])
    return answer
