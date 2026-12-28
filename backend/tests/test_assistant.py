"""Assistant tests. The Claude loop runs against a scripted fake client, or the real client against a small server on
this computer (no internet, no credentials); template-mode tests use the local database and are skipped when it is not
reachable."""
import asyncio
import json
import re
import threading
import time
from dataclasses import replace
from types import SimpleNamespace

import anthropic
import pytest
from sqlalchemy.exc import OperationalError

from app.assistant import claude, service
from app.assistant.claude import AssistantError, Control, Steps, run_claude, run_tool
from app.assistant.report import (
    REPORT_SCHEMA,
    Evidence,
    ScoutingReport,
    check_evidence,
    collect_numbers,
    draft_of,
    ground,
)
from app.assistant.service import RunRequest
from app.assistant.tools import TOOLS, ToolContext, api_tool_definitions
from app.errors import NotFound
from app.scope import Scope
from tests.scripted_ai import REPORT, SILENCE, asks, reply, says, service_error, small_service, tool_use, writes


def _run(events=None, control=None, steps=None, emit=None):
    steps = steps or Steps([{"role": "user", "content": "Scout team X"}])
    ctx = ToolContext(db=SimpleNamespace(rollback=lambda: None), scope=Scope())
    report, meta = run_claude(ctx, steps, model="claude-opus-5-5", effort="high", api_key="test",
                              emit=emit or (lambda e, d: (events if events is not None else []).append((e, d))),
                              control=control or Control())
    return report, meta, steps.ledger


# ───────────────────────── tests ─────────────────────────
def test_loop_runs_tools_then_returns_report(fake):
    client = fake([reply("tool_use", tool_use("t1", "find_teams", {"query": "cloud"})),
                   reply("end_turn", says(json.dumps(REPORT)))], tool_result={"round_win_pct": 52.3, "rounds": 961})
    events = []
    report, meta, ledger = _run(events)
    assert report.title == "Scouting report: Test"
    assert meta["turns"] == 2 and meta["tool_calls"] == 1
    assert ledger == [{"round_win_pct": 52.3, "rounds": 961}]
    assert [d["status"] for e, d in events if e == "tool"] == ["running", "ok"]
    # Request shape: adaptive thinking by default (no thinking/tool_choice sent), effort + JSON format,
    # refusal fallbacks, eager tool input streaming.
    kw = client.calls[0]
    assert "thinking" not in kw and "tool_choice" not in kw
    assert kw["output_config"]["effort"] == "high"
    assert kw["output_config"]["format"]["type"] == "json_schema"
    assert kw["betas"] == ["server-side-fallback-2026-07-01"] and kw["fallbacks"] == "default"
    assert all(t["eager_input_streaming"] for t in kw["tools"])
    # The tool result goes back as a user turn that answers the tool_use id.
    second = client.calls[1]["messages"]
    assert second[-1]["role"] == "user" and second[-1]["content"][0]["tool_use_id"] == "t1"
    g = ground(report, ledger)
    assert g["figures_checked"] == 7 and g["figures_matched"] == 7


def test_fallback_in_the_middle_of_a_turn(fake):
    """Tool calls of the model that was stopped are neither sent back nor answered."""
    other = SimpleNamespace(type="fallback")
    client = fake([reply("tool_use", tool_use("t1", "find_teams", {"query": "a"}), says("Looking"), other,
                        tool_use("t2", "find_teams", {"query": "b"})),
                   reply("end_turn", says(json.dumps(REPORT)))], tool_result={"round_win_pct": 52.3, "rounds": 961})
    _run()
    assistant, results = client.calls[1]["messages"][-2:]
    assert [b.type for b in assistant["content"]] == ["text", "fallback", "tool_use"]
    assert [r["tool_use_id"] for r in results["content"]] == ["t2"]


def test_refusal_and_truncation_stop_without_running_tools(fake):
    fake([reply("refusal")])
    with pytest.raises(AssistantError, match="declined"):
        _run()
    calls = []
    fake([reply("max_tokens", tool_use("t1", "find_teams", {"query": "clo"}))])
    claude_run_tool = claude.run_tool
    claude.run_tool = lambda *a: calls.append(a)
    try:
        with pytest.raises(AssistantError, match="output limit"):
            _run()
    finally:
        claude.run_tool = claude_run_tool
    assert calls == []


@pytest.mark.parametrize("ending", ["model_context_window_exceeded", "schema_enforcement_failed", None])
def test_only_a_complete_data_request_is_carried_out(fake, ending):
    """After every other end the request can be cut off. Asking again would go round in a circle, and each round costs."""
    client, events = fake([reply(ending, tool_use("t1", "find_teams", {"query": "clo"}))], tool_result={"rounds": 961}), []
    with pytest.raises(AssistantError):
        _run(events)
    assert len(client.calls) == 1 and not [e for e, _ in events if e == "tool"]


def test_a_note_before_the_report_is_not_a_part_of_it(fake):
    text = json.dumps(REPORT)
    for blocks in ([says("I have all the numbers now."), says(text)], [says(text[:80]), says(text[80:])]):
        fake([reply("end_turn", *blocks)])
        assert _run()[0].title == REPORT["title"]


def _stop_soon(control, after=0.2):
    threading.Timer(after, control.stop.set).start()


def test_a_stop_ends_the_answer_while_the_model_thinks(fake):
    client, control = fake([writes("first event", SILENCE)]), Control()
    _stop_soon(control)
    t0 = time.monotonic()
    with pytest.raises(AssistantError, match="stopped"):
        _run(control=control)
    assert time.monotonic() - t0 < 2
    assert len(client.calls) == 1 and client.streams[0].closed


def _real_client(monkeypatch, address):
    client = anthropic.AsyncAnthropic(api_key="test", base_url=address, max_retries=2)
    monkeypatch.setattr(claude, "make_client", lambda api_key: client)


@pytest.mark.parametrize("status", [200, 529])
def test_a_stop_closes_the_real_connection(monkeypatch, status):
    """The model thinks and sends nothing, or the service is overloaded and the SDK waits before it tries again."""
    asked, closed = [], threading.Event()

    def answer(server):
        asked.append(server.path)
        server.send_response(status)
        server.send_header("content-type", "text/event-stream")
        server.send_header("retry-after", "1")
        server.end_headers()
        if status == 200:
            server.wfile.write(b'event: ping\ndata: {"type": "ping"}\n\n')
            server.connection.settimeout(20)
            try:
                gone = not server.connection.recv(1)
            except ConnectionError:
                gone = True
            if gone:
                closed.set()

    with small_service(answer) as address:
        _real_client(monkeypatch, address)
        control = Control()
        _stop_soon(control, 0.7)
        t0 = time.monotonic()
        with pytest.raises(AssistantError, match="stopped"):
            _run(control=control)
        assert time.monotonic() - t0 < 3 and control.costs
        if status == 200:
            assert closed.wait(3)
        else:
            time.sleep(1.2)  # the time of the next attempt
        assert len(asked) == 1


BEGIN = {"type": "message_start", "message": {
    "id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-5", "content": [],
    "stop_reason": None, "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1}}}


def _breaks(kind, **details):
    return {"type": "error", "error": {"type": kind, "message": "Words of the service.", "details": details}}


@pytest.mark.parametrize(("events", "text", "retryable", "owner"), [
    ([BEGIN, _breaks("overloaded_error")], "overloaded", True, False),
    ([BEGIN, _breaks("billing_error")], "no credit left", False, True),
    ([BEGIN, _breaks("rate_limit_error", error_code="enforced_spend_limit_reached")], "spend limit", False, True),
    ([BEGIN, _breaks("a_new_kind_of_error")], "broke off its answer", True, False),
    ([BEGIN, "the connection breaks"], "connection broke", True, False),
    ([], "empty answer", True, False),
])
def test_an_answer_that_breaks_off_is_explained(monkeypatch, events, text, retryable, owner):
    """The service has said "200, here is the answer" by then, so its status tells nothing about the error."""
    sent = b"".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n".encode() for e in events if isinstance(e, dict))

    def answer(server):
        server.send_response(200)
        server.send_header("content-type", "text/event-stream")
        server.send_header("content-length", str(len(sent) + 100 * ("the connection breaks" in events)))
        server.end_headers()
        server.wfile.write(sent)

    with small_service(answer) as address:
        _real_client(monkeypatch, address)
        with pytest.raises(AssistantError, match=text) as error:
            _run()
    assert (error.value.retryable, error.value.owner) == (retryable, owner)
    assert "200" not in str(error.value) and not error.value.start_over


def test_in_a_pause_no_new_step_starts(fake):
    client, control, events = fake([asks(), writes()], tool_result={"rounds": 961}), Control(), []

    def emit(event, data):
        events.append((event, data))
        if event == "tool" and data["status"] == "running":
            control.pause.set()  # the reader pauses in the first step, which is still finished
        if data.get("waits"):
            threading.Timer(0.4, resume).start()

    def resume():
        events.append(("asked in the pause", len(client.calls)))
        control.pause.clear()

    report, meta, _ = _run(control=control, emit=emit)
    assert ("asked in the pause", 1) in events
    assert report.title and meta["turns"] == 2 and len(client.calls) == 2


def test_a_stop_ends_a_pause(fake):
    client, control = fake([asks(), writes()], tool_result={"rounds": 961}), Control()
    control.pause.set()
    _stop_soon(control)
    with pytest.raises(AssistantError, match="stopped"):
        _run(control=control)
    assert client.calls == []


@pytest.fixture
def ask(monkeypatch):
    """Runs a request like the web server does, without a database."""
    monkeypatch.setattr(service, "credential_source", lambda: "api_key")
    monkeypatch.setattr(service, "_names", lambda db, req: {})
    monkeypatch.setattr(service, "data_version", lambda db: "1")
    monkeypatch.setattr(service, "_kept", type(service._kept)())

    def run(question="Who wins?", events=None, control=None):
        return service.execute(SimpleNamespace(rollback=lambda: None), RunRequest(kind="question", question=question),
                               lambda e, d: events is None or events.append((e, d)), control or Control())
    return run


def test_a_stopped_run_goes_on_from_its_finished_steps(fake, ask):
    tool = {"round_win_pct": 52.3, "rounds": 961}
    client, control = fake([asks(), writes(SILENCE)], tool_result=tool), Control()
    _stop_soon(control)
    with pytest.raises(AssistantError, match="stopped"):
        ask(control=control)
    before = client.calls
    assert len(before) == 2

    # Another question starts from the beginning, and it does not touch what is kept.
    client = fake([writes()])
    ask("Who loses?")
    assert len(client.calls[0]["messages"]) == 1

    client, events = fake([writes()]), []
    out = ask(events=events)
    assert [c["messages"] for c in client.calls] == [before[1]["messages"]]  # the same request as the one that was cut
    assert [d["status"] for e, d in events if e == "tool"] == ["ok"]  # the reader sees the finished step again
    assert out["turns"] == 2 and out["tool_calls"] == 1 and out["usage"]["input_tokens"] == 200
    assert out["grounding"]["figures_checked"] == out["grounding"]["figures_matched"] == 7

    client = fake([writes()])
    ask()
    assert len(client.calls[0]["messages"]) == 1  # what is kept is used once


def test_an_overloaded_service_does_not_cost_the_finished_steps(fake, ask):
    fake([asks(), service_error(anthropic.InternalServerError, 529)], tool_result={"rounds": 961})
    with pytest.raises(AssistantError, match="Try again"):
        ask()
    client = fake([writes()])
    ask()
    assert len(client.calls[0]["messages"]) == 3


def test_an_error_that_nobody_has_foreseen_does_not_cost_the_finished_steps(fake, ask):
    broken = RuntimeError("a fault in the app")
    fake([asks(), broken], tool_result={"rounds": 961})
    with pytest.raises(RuntimeError):
        ask()
    client = fake([broken])
    with pytest.raises(RuntimeError):
        ask()
    assert len(client.calls[0]["messages"]) == 3
    # It did not get one step further, so perhaps the steps are the reason. The next run does without them.
    client = fake([writes()])
    ask()
    assert len(client.calls[0]["messages"]) == 1


def test_a_new_click_waits_for_the_steps_of_the_run_that_was_just_stopped(fake, ask, monkeypatch):
    """The stopped run still reads data. If the new one did not wait for it, the reader would pay for its steps twice."""
    client, stopped, reads = fake([asks(), writes()]), Control(), threading.Event()

    def slow_tool(*_):
        reads.set()
        time.sleep(0.4)
        return {"rounds": 961}, None, None

    def first():
        with pytest.raises(AssistantError, match="stopped"):
            ask(control=stopped)
        stopped.over.set()

    monkeypatch.setattr(claude, "run_tool", slow_tool)
    thread = threading.Thread(target=first)
    thread.start()
    assert reads.wait(5)
    stopped.stop.set()
    ask()
    thread.join()
    assert [len(c["messages"]) for c in client.calls] == [1, 3] and service._latest == {}


def test_a_step_counts_as_a_whole_or_not_at_all(fake, monkeypatch):
    """The model asks for two things, and the database goes away in between."""
    answers = [({"rounds": 961}, None, None), AssistantError(claude.NO_DATA, retryable=True)]

    def run_tool(*_):
        answer = answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    fake([asks("t1", "t2")])
    monkeypatch.setattr(claude, "run_tool", run_tool)
    steps = Steps([{"role": "user", "content": "Scout team X"}])
    with pytest.raises(AssistantError, match="database"):
        _run(steps=steps)
    assert (len(steps.messages), steps.turns, steps.shown, steps.ledger) == (1, 0, [], [])


@pytest.mark.parametrize(("words", "text"), [
    ("You have reached your specified API usage limits. You will regain access on 2027-01-01.", "spend limit"),
    ("Your credit balance is too low to access the API.", "no credit left"),
])
def test_an_empty_account_does_not_cost_the_finished_steps(fake, ask, words, text):
    """The service calls it a bad request, but the finished steps are fine, and they are paid for."""
    refused = service_error(anthropic.BadRequestError, 400, {"type": "error", "error": {"message": words}})
    fake([asks(), refused], tool_result={"rounds": 961})
    with pytest.raises(AssistantError, match=text) as error:
        ask()
    assert error.value.owner
    client = fake([writes()])
    ask()
    assert len(client.calls[0]["messages"]) == 3


def test_a_rejected_request_is_not_sent_again(fake, ask):
    for reason in (service_error(anthropic.BadRequestError, 400), reply("refusal")):
        fake([asks(), reason], tool_result={"rounds": 961})
        with pytest.raises(AssistantError, match="rejected|declined"):
            ask()
        client = fake([writes()])
        ask()
        assert len(client.calls[0]["messages"]) == 1


def test_a_run_can_be_paused_through_the_api(monkeypatch):
    from fastapi.testclient import TestClient

    from app.main import app
    api, seen = TestClient(app), []
    assert api.post("/api/v1/assistant/runs/unknown/pause", json={"paused": True}).status_code == 404

    def execute(_db, _req, emit, control):
        run_id = next(iter(service._running))
        for paused in (True, False):
            assert api.post(f"/api/v1/assistant/runs/{run_id}/pause", json={"paused": paused}).status_code == 204
            seen.append((run_id, control.pause.is_set()))
        raise AssistantError("The end.")

    monkeypatch.setattr(service, "execute", execute)
    monkeypatch.setattr(service, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    body = api.post("/api/v1/assistant/run", json={"kind": "question", "question": "Who wins?"}).text
    run_id = json.loads(body.split("data: ")[1].split("\n")[0])["id"]
    assert body.startswith("event: run\n") and seen == [(run_id, True), (run_id, False)]
    assert "The end." in body and body.endswith("event: done\ndata: {}\n\n") and service._running == {}


def test_a_run_can_be_stopped_through_the_api(monkeypatch):
    """Where the server cannot see that the browser has closed the connection, this ends the run."""
    from fastapi.testclient import TestClient

    from app.main import app
    api = TestClient(app)
    assert api.post("/api/v1/assistant/runs/unknown/stop").status_code == 204  # it is over, as the reader wants

    def execute(_db, _req, _emit, control):
        assert api.post(f"/api/v1/assistant/runs/{control.id}/stop").status_code == 204
        raise AssistantError("It has stopped." if control.stop.is_set() else "It goes on.")

    monkeypatch.setattr(service, "execute", execute)
    monkeypatch.setattr(service, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    assert "It has stopped." in api.post("/api/v1/assistant/run", json={"kind": "question", "question": "Who wins?"}).text


def test_a_lost_database_does_not_keep_a_run_from_its_end(monkeypatch):
    from fastapi.testclient import TestClient

    from app.main import app

    def lost(*_):
        raise OperationalError("SELECT secret", {}, Exception("the connection is closed"))

    monkeypatch.setattr(service, "execute", lost)
    monkeypatch.setattr(service, "SessionLocal", lambda: SimpleNamespace(close=lost))
    body = TestClient(app).post("/api/v1/assistant/run", json={"kind": "question", "question": "Who wins?"}).text
    assert claude.NO_DATA in body and "secret" not in body
    assert body.endswith("event: done\ndata: {}\n\n") and service._running == {}


def test_the_reader_sees_the_report_while_it_is_written(fake, monkeypatch):
    monkeypatch.setattr(claude, "DRAFT_EVERY_S", 0)
    text = json.dumps(REPORT)
    msg = reply("end_turn", says(text))
    msg.events = [SimpleNamespace(type="thinking", thinking="Hm"),
                  *(SimpleNamespace(type="text", text="", snapshot=text[:n]) for n in range(1, len(text) + 1))]
    fake([msg])
    events = []
    _run(events)
    drafts = [d for e, d in events if e == "draft"]
    assert [d["characters"] for d in drafts] == sorted(d["characters"] for d in drafts)
    assert drafts[-1]["characters"] == len(text) and drafts[-1]["title"] == REPORT["title"]
    assert drafts[-1]["sections"] == [{"heading": "Overall", "findings": 2}]
    steps = [d["step"] for d in drafts]
    assert list(dict.fromkeys(steps)) == ["summary", "sections", "review", "gaps"]
    seen = {(d["kind"], d["text"]) for d in drafts}
    for item in REPORT["sections"][0]["items"]:
        assert (item["kind"], item["text"]) in seen


def test_words_that_are_no_report_are_not_shown_as_one():
    for text in ("", "Let me look at the data", "[1, 2", "{", '{"tit', '{"title": ""', "3"):
        assert draft_of(text) is None


@pytest.mark.parametrize(("make", "text", "retryable"), [
    (lambda: service_error(anthropic.AuthenticationError, 401), "rejected the credentials", False),
    (lambda: service_error(anthropic.PaymentRequiredError, 402), "no credit left", False),
    (lambda: service_error(anthropic.RateLimitError, 429), "Try again in a minute", True),
    (lambda: service_error(anthropic.InternalServerError, 500), "Try again", True),
    (lambda: anthropic.AnthropicError("profile expired"), "Sign in again", False),
])
def test_api_errors_tell_the_user_what_to_do(make, text, retryable):
    error = claude._api_error(make())
    assert text in str(error) and error.retryable is retryable
    assert not re.search("claude|anthropic", str(error), re.IGNORECASE)  # the app only says "AI"


def test_unparseable_stream_is_retried(fake):
    client = fake([ValueError("bad partial json"), reply("end_turn", says(json.dumps(REPORT)))])
    report, meta, _ = _run()
    assert report.summary and len(client.calls) == 2


def test_invalid_tool_input_returns_error_result(fake):
    client = fake([reply("tool_use", tool_use("t1", "find_teams", {"query": ""})),
                   reply("end_turn", says(json.dumps(REPORT)))])
    _run()
    result = client.calls[1]["messages"][-1]["content"][0]
    assert result["is_error"] is True and "INVALID_JSON" in result["content"]


def test_unknown_tool_and_bad_report():
    assert run_tool(None, "drop_tables", {})[1] == "Unknown tool 'drop_tables'."


def _tool_that(monkeypatch, *ends):
    """The data request ends one way after the other: with an error, or with data."""
    script = list(ends)

    def run(_ctx, _args):
        end = script.pop(0)
        if isinstance(end, Exception):
            raise end
        return end

    monkeypatch.setitem(TOOLS, "find_teams", replace(TOOLS["find_teams"], run=run))
    released = []
    ctx = ToolContext(db=SimpleNamespace(rollback=lambda: released.append(True)), scope=Scope())
    return lambda: (run_tool(ctx, "find_teams", {"query": "a"})[:2], len(released))


def test_a_data_request_that_fails_tells_no_secrets(monkeypatch):
    request = _tool_that(monkeypatch, KeyError("SELECT secret"), NotFound("Team", "7"))
    assert request() == ((None, "Tool failed: This data could not be read."), 1)
    assert request() == ((None, "Tool failed: Team '7' not found"), 1)  # the model can react to this one


def test_a_lost_connection_to_the_database_gets_a_second_try(monkeypatch):
    lost = OperationalError("SELECT secret", {}, Exception("the connection is closed"))
    request = _tool_that(monkeypatch, lost, {"teams": []}, lost, lost)
    assert request() == (({"teams": []}, None), 1)
    with pytest.raises(AssistantError, match="database does not answer") as error:  # no step of the AI without data
        request()
    assert error.value.retryable


def test_bad_final_json_is_an_error(fake):
    fake([reply("end_turn", says('{"title": "x"}'))])
    with pytest.raises(AssistantError, match="format"):
        _run()


def test_schemas_are_structured_output_safe():
    def walk(s):
        if s.get("type") == "object":
            assert s["additionalProperties"] is False
            assert set(s["required"]) == set(s["properties"])
            for v in s["properties"].values():
                walk(v)
        if s.get("type") == "array":
            walk(s["items"])
    walk(REPORT_SCHEMA)
    for t in api_tool_definitions():
        assert t["input_schema"]["additionalProperties"] is False


def test_grounding_rounding_and_signs():
    known = collect_numbers([{"gap_pp": -18.9, "rate_pct": 52.34, "date": "2025-08-30"}])
    rep = ScoutingReport.model_validate({**REPORT, "summary": "Ahead by 18.9 points; 52% and 52.3%; in 2025; 77.7%."})
    g = ground(rep, [{"gap_pp": -18.9, "rate_pct": 52.34, "date": "2025-08-30", "round_win_pct": 52.3,
                      "rounds": 961}])
    assert 18.9 in known
    assert g["unmatched"] == ["77.7"]


def test_dates_of_the_chosen_scope_count_as_known():
    rep = ScoutingReport.model_validate({**REPORT, "summary": "Scope: 2025-07-15 to 2025-08-31."})
    tools = [{"round_win_pct": 52.3, "rounds": 961}]
    assert ground(rep, tools)["unmatched"] == ["15", "31", "2025"]
    assert ground(rep, tools, "all circuits, 2025-07-15 to 2025-08-31")["unmatched"] == []


def test_evidence_check_catches_a_figure_from_the_wrong_row():
    """Both numbers exist in the tool output, but not together: the figure check alone cannot see it."""
    tools = [{"maps": [{"map": "Haven", "win_pct": 42.9, "maps": 7}, {"map": "Lotus", "win_pct": 54.5, "maps": 11}]}]
    right = Evidence(label="Lotus map win rate", value="54.5%", sample="11 maps")
    swapped = Evidence(label="Lotus map win rate", value="42.9%", sample="11 maps")
    words = Evidence(label="Trend", value="rising", sample="all maps")
    assert check_evidence([right, words], tools) == (1, [])
    assert check_evidence([right, swapped], tools) == (2, ["Lotus map win rate: 42.9% (11 maps)"])


def test_the_score_of_one_map_is_checked_with_the_name_of_the_map():
    """The row of a map holds its score but not the words "1 map"."""
    tools = [{"recent_form": [{"date": "2025-08-31", "map": "Bind", "score": "11-13", "won": False},
                              {"date": "2025-08-31", "map": "Lotus", "score": "8-13", "won": False}]},
             {"head_to_head": [{"date": "2025-01-18", "score": "NRG 0-2 Cloud9", "maps": ["Fracture 12-14"]}]}]
    right = Evidence(label="NRG vs G2 Bind", value="11-13", sample="1 map")
    other_side = Evidence(label="Cloud9 vs NRG, Fracture", value="14-12", sample="1 map")
    other_map = Evidence(label="NRG vs G2 Bind", value="8-13", sample="1 map")
    assert check_evidence([right, other_side], tools) == (2, [])
    assert check_evidence([right, other_map], tools) == (2, ["NRG vs G2 Bind: 8-13 (1 map)"])


def test_a_misspelled_filter_is_rejected():
    with pytest.raises(ValueError):
        RunRequest(kind="team", team_id="79", scope={"mapp": "haven"})
    assert RunRequest(kind="team", team_id="79", scope={"map": "Haven"}).scope.map == "haven"


def test_closing_the_page_stops_the_run(monkeypatch):
    """Drives the real app like the web server does, and closes the connection after the first event."""
    from app.main import app

    seen, stopped, times = threading.Event(), threading.Event(), []

    def execute(_db, _req, emit, control):
        emit("status", {"message": "Starting"})
        time.sleep(0.2)  # the server waits for the next event now
        times.append(time.monotonic())
        seen.set()
        if control.stop.wait(10):
            times.append(time.monotonic())
            stopped.set()
        raise AssistantError("Run stopped.")

    monkeypatch.setattr(service, "execute", execute)
    monkeypatch.setattr(service, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    body = json.dumps({"kind": "team", "team_id": "79", "mode": "template"}).encode()

    async def main():
        requests = [{"type": "http.request", "body": body, "more_body": False}]

        async def receive():
            if requests:
                return requests.pop()
            while not seen.is_set():
                await asyncio.sleep(0.02)
            return {"type": "http.disconnect"}

        async def send(_message):
            pass

        await app({"type": "http", "asgi": {"version": "3.0", "spec_version": "2.3"}, "http_version": "1.1",
                   "method": "POST", "path": "/api/v1/assistant/run", "raw_path": b"/api/v1/assistant/run",
                   "query_string": b"", "scheme": "http", "root_path": "", "client": ("127.0.0.1", 1), "server": ("127.0.0.1", 80),
                   "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]},
                  receive, send)

    asyncio.run(asyncio.wait_for(main(), 10))
    assert stopped.wait(3)
    assert times[1] - times[0] < 0.5


def test_run_request_validation():
    with pytest.raises(ValueError):
        RunRequest(kind="compare", team_id="79")
    with pytest.raises(ValueError):
        RunRequest(kind="compare", team_id="79", team_b_id="79")
    with pytest.raises(ValueError):
        RunRequest(kind="question", question="   ")
    assert RunRequest(kind="team", team_id="79").mode == "auto"


# ───────────────────────── template mode (needs the local database) ─────────────────────────
@pytest.fixture(scope="module")
def db():
    from sqlalchemy import text

    from app.db import SessionLocal
    s = SessionLocal()
    try:
        s.execute(text("SELECT 1 FROM game LIMIT 1"))
    except Exception:
        s.close()
        pytest.skip("local database not reachable")
    yield s
    s.close()


def _top_teams(db, circuit: str) -> list[str]:
    from sqlalchemy import text
    return db.execute(text("""SELECT gt.team_id FROM game_team gt JOIN game g ON g.id = gt.game_id
                              JOIN series s ON s.id = g.series_id WHERE g.valid AND s.circuit = :c
                              GROUP BY gt.team_id ORDER BY count(*) DESC, gt.team_id LIMIT 2"""), {"c": circuit}).scalars().all()


def _reports(db):
    from sqlalchemy import text
    player = db.execute(text("""SELECT player_id FROM game_player GROUP BY 1 ORDER BY sum(rounds) DESC, 1 LIMIT 1""")).scalar()
    (a, b), (c, d) = _top_teams(db, "vct"), _top_teams(db, "gc")
    recent = Scope(circuit="gc", date_from="2026-01-01", date_to="2026-12-31")
    return [RunRequest(kind="team", team_id=a, mode="template"),
            RunRequest(kind="team", team_id=c, mode="template", scope=recent),
            RunRequest(kind="player", player_id=player, mode="template"),
            RunRequest(kind="compare", team_id=a, team_b_id=b, mode="template"),
            RunRequest(kind="compare", team_id=a, team_b_id=d, mode="template")]


def test_a_run_survives_the_end_of_its_connection_to_the_database(db, fake):
    """The database ends it while the AI thinks, before every step. So the first try of every data request fails."""
    from sqlalchemy import text

    from app.db import SessionLocal

    client, events = fake([asks("t1"), asks("t2"), writes()]), []
    with SessionLocal() as own:
        def emit(event, data):
            events.append((event, data))
            if event == "status":
                pid = own.scalar(text("SELECT pg_backend_pid()"))
                assert db.scalar(text("SELECT pg_terminate_backend(:pid)"), {"pid": pid})

        run_claude(ToolContext(db=own, scope=Scope()), Steps([{"role": "user", "content": "Scout team X"}]),
                   model="claude-opus-5-5", effort="high", api_key="test", emit=emit, control=Control())
        claude._let_go(own)
    assert len(client.calls) == 3
    assert [d["status"] for e, d in events if e == "tool"] == ["running", "ok"] * 2


def test_template_reports_are_fully_grounded(db):
    from app.assistant.service import execute
    for req in _reports(db):
        out = execute(db, req, lambda e, d: None, Control())
        g = out["grounding"]
        assert out["source"] == "template" and g["figures_checked"] > 10
        assert g["figures_matched"] == g["figures_checked"], g["unmatched"]
        assert g["evidence_checked"] > 5 and g["evidence_confirmed"] == g["evidence_checked"], g["evidence_unconfirmed"]
        assert g["hypotheses"] >= 1 and g["observations"] >= 3
        assert g["observations_without_evidence"] == 0
        assert "None%" not in out["markdown"] and "null" not in out["markdown"]


def test_nothing_stands_out_is_also_shown_with_evidence(db):
    """Small samples lead to sentences such as "no clear difference". They need evidence like every other observation."""
    from sqlalchemy import text

    from app.assistant.service import execute
    from app.routes.analytics import get_operator
    small = db.execute(text("""SELECT gt.team_id FROM game_team gt JOIN game g ON g.id = gt.game_id WHERE g.valid
                               GROUP BY gt.team_id ORDER BY count(*), gt.team_id LIMIT 4""")).scalars().all()
    snipers = sorted(get_operator(db=db, scope=Scope(), team=None, min_op_rounds=20)["players"], key=lambda p: p["op_rounds"])
    pairs = [(_top_teams(db, "vct")[0], _top_teams(db, "gc")[0]), (small[0], small[1])]
    written = ""
    for req in ([RunRequest(kind="team", team_id=t, mode="template") for t in small]
                + [RunRequest(kind="player", player_id=p["player_id"], mode="template") for p in snipers[:4]]
                + [RunRequest(kind="compare", team_id=a, team_b_id=b, mode="template") for a, b in pairs]):
        out = execute(db, req, lambda e, d: None, Control())
        bare = [f["text"] for s in out["report"]["sections"] for f in s["items"] if f["kind"] == "observation" and not f["evidence"]]
        assert not bare, bare
        assert out["grounding"]["evidence_unconfirmed"] == []
        written += out["markdown"]
    for sentence in ("No round metric differs", "No single zone", "different circuits", "have not met", "cannot be judged"):
        assert sentence in written, f"the test no longer reaches: {sentence}"


@pytest.mark.parametrize("flagged, even, thin, text", [
    (0, 10, 0, "None of the ten situations shows a clear edge: neither team is clearly above or below its league average in any."),
    (0, 0, 10, "None of the ten situations can be judged, because at least one team has too few rounds in each of them."),
    (2, 8, 0, "8 more situations show no clear edge."),
    (0, 6, 4, "6 situations show no clear edge. 4 cannot be judged, because at least one team has too few rounds there."),
    (8, 1, 1, "1 more situation shows no clear edge. 1 cannot be judged, because at least one team has too few rounds there."),
    (9, 0, 1, "1 more situation cannot be judged, because at least one team has too few rounds there."),
])
def test_too_few_rounds_are_not_called_even(flagged, even, thin, text):
    from app.assistant.template import _open_situations
    finding = _open_situations({"matchups_compared": 10, "matchups_with_flag": flagged, "matchups_without_clear_edge": even,
                                "matchups_with_too_few_rounds": thin})
    assert finding.text == text and finding.evidence


def test_long_counts_are_written_as_in_the_rest_of_the_app():
    from app.assistant.template import _commas
    assert _commas("134 of 1026 rounds, last on 2025-08-30") == "134 of 1,026 rounds, last on 2025-08-30"
    assert _commas("1026 Operator rounds of Gold (2025), 13 of 1026.") == "1,026 Operator rounds of Gold (2025), 13 of 1,026."


def test_a_report_without_maps_says_so(db):
    from app.assistant.service import execute
    team = _top_teams(db, "vct")[0]
    with pytest.raises(AssistantError, match="no maps in this scope|No maps|no maps"):
        execute(db, RunRequest(kind="team", team_id=team, mode="template", scope=Scope(date_from="2031-01-01")),
                lambda e, d: None, Control())


def test_map_and_league_tools_can_look_at_one_circuit(db):
    from app.assistant.tools import LeagueArgs, league_overview
    ctx = ToolContext(db=db, scope=Scope())
    every = league_overview(ctx, LeagueArgs())
    vct = league_overview(ctx, LeagueArgs(circuit="vct"))
    assert every["circuits"] == "all circuits" and vct["circuits"] == "VCT"
    assert vct["totals"]["rounds"] < every["totals"]["rounds"]
    assert {t["circuit"] for t in vct["teams"]} == {"VCT"}
    # The user's own filter wins over the one in the tool call.
    gc = league_overview(ToolContext(db=db, scope=Scope(circuit="gc")), LeagueArgs(circuit="vct"))
    assert gc["circuits"] == "Game Changers"


def test_filters_are_described_in_words():
    from datetime import date

    from app.assistant.tools import describe_scope
    assert describe_scope(Scope()) == "all circuits, valid games only"
    text = describe_scope(Scope(circuit="vct", map="haven", date_from=date(2025, 7, 1)))
    assert "VCT Americas and Masters" in text and "Haven" in text and "(" not in text


def test_every_rate_has_its_own_sample(db):
    from app.assistant.tools import TeamArgs, team_report
    out = team_report(ToolContext(db=db, scope=Scope()), TeamArgs(team_id=_top_teams(db, "vct")[0]))
    for m in out["maps"]:
        assert m["atk_rounds"] + m["def_rounds"] == m["rounds_played"], m["map"]
        assert m["maps_won"] + m["maps_lost"] == m["maps"]
    recent = [c["recent"] for c in out["compositions"]]
    assert recent == sorted(recent, reverse=True)
