"""Assistant tests. The Claude loop runs against a scripted fake client (no network, no credentials);
template-mode tests use the local database and are skipped when it is not reachable."""
import json
import threading
from types import SimpleNamespace

import pytest

from app.assistant import claude
from app.assistant.claude import AssistantError, run_claude, run_tool
from app.assistant.report import REPORT_SCHEMA, ScoutingReport, collect_numbers, ground
from app.assistant.service import RunRequest
from app.assistant.tools import ToolContext, api_tool_definitions
from app.scope import Scope

REPORT = {
    "title": "Scouting report: Test", "summary": "Won 52.3% of 961 rounds.",
    "sections": [{"heading": "Overall", "items": [
        {"kind": "observation", "text": "Round win rate 52.3% over 961 rounds.",
         "evidence": [{"label": "Round win rate", "value": "52.3%", "sample": "961 rounds"}]},
        {"kind": "hypothesis", "text": "Likely comfortable on attack.", "evidence": []}]}],
    "review_areas": [{"focus": "Attack", "why": "52% of rounds won."}],
    "data_gaps": ["No comms."],
}


# ───────────────────────── fake Messages API ─────────────────────────
def _msg(stop, *blocks, model="claude-opus-5-5"):
    usage = SimpleNamespace(input_tokens=100, output_tokens=20, cache_read_input_tokens=0, cache_creation_input_tokens=0)
    return SimpleNamespace(stop_reason=stop, content=list(blocks), model=model, usage=usage)


def _tool_use(i, name, inp):
    return SimpleNamespace(type="tool_use", id=i, name=name, input=inp)


def _text(t):
    return SimpleNamespace(type="text", text=t)


class _Stream:
    def __init__(self, item):
        self.item = item

    def __enter__(self):
        if isinstance(self.item, Exception):
            raise self.item
        return self

    def __exit__(self, *exc):
        return False

    def get_final_message(self):
        return self.item


class FakeClient:
    def __init__(self, script):
        self.script, self.calls = list(script), []
        self.beta = SimpleNamespace(messages=SimpleNamespace(stream=self._stream))

    def _stream(self, **kw):
        self.calls.append({**kw, "messages": list(kw["messages"])})
        return _Stream(self.script.pop(0))


@pytest.fixture
def fake(monkeypatch):
    def install(script, tool_result=None):
        client = FakeClient(script)
        monkeypatch.setattr(claude, "make_client", lambda api_key: client)
        if tool_result is not None:
            monkeypatch.setattr(claude, "run_tool", lambda ctx, name, inp: (tool_result, None, None))
        return client
    return install


def _run(events=None):
    ledger = []
    ctx = ToolContext(db=None, scope=Scope())
    report, meta = run_claude(ctx, "Scout team X", model="claude-opus-5-5", effort="high", api_key="test",
                              emit=lambda e, d: (events if events is not None else []).append((e, d)),
                              cancel=threading.Event(), ledger=ledger)
    return report, meta, ledger


# ───────────────────────── tests ─────────────────────────
def test_loop_runs_tools_then_returns_report(fake):
    client = fake([_msg("tool_use", _tool_use("t1", "find_teams", {"query": "cloud"})),
                   _msg("end_turn", _text(json.dumps(REPORT)))], tool_result={"round_win_pct": 52.3, "rounds": 961})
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


def test_refusal_and_truncation_stop_without_running_tools(fake):
    fake([_msg("refusal")])
    with pytest.raises(AssistantError, match="declined"):
        _run()
    calls = []
    fake([_msg("max_tokens", _tool_use("t1", "find_teams", {"query": "clo"}))])
    claude_run_tool = claude.run_tool
    claude.run_tool = lambda *a: calls.append(a)
    try:
        with pytest.raises(AssistantError, match="output limit"):
            _run()
    finally:
        claude.run_tool = claude_run_tool
    assert calls == []


def test_unparseable_stream_is_retried(fake):
    client = fake([ValueError("bad partial json"), _msg("end_turn", _text(json.dumps(REPORT)))])
    report, meta, _ = _run()
    assert report.summary and len(client.calls) == 2


def test_invalid_tool_input_returns_error_result(fake):
    client = fake([_msg("tool_use", _tool_use("t1", "find_teams", {"query": ""})),
                   _msg("end_turn", _text(json.dumps(REPORT)))])
    _run()
    result = client.calls[1]["messages"][-1]["content"][0]
    assert result["is_error"] is True and "INVALID_JSON" in result["content"]


def test_unknown_tool_and_bad_report():
    assert run_tool(None, "drop_tables", {})[1] == "Unknown tool 'drop_tables'."


def test_bad_final_json_is_an_error(fake):
    fake([_msg("end_turn", _text('{"title": "x"}'))])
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


def _first_team(db):
    from sqlalchemy import text
    return db.execute(text("""SELECT gt.team_id FROM game_team gt JOIN game g ON g.id = gt.game_id WHERE g.valid
                              GROUP BY gt.team_id ORDER BY count(*) DESC LIMIT 2""")).scalars().all()


def test_template_reports_are_fully_grounded(db):
    from app.assistant.service import execute
    a, b = _first_team(db)
    for req in (RunRequest(kind="team", team_id=a, mode="template"),
                RunRequest(kind="compare", team_id=a, team_b_id=b, mode="template")):
        out = execute(db, req, lambda e, d: None, threading.Event())
        g = out["grounding"]
        assert out["source"] == "template" and g["figures_checked"] > 10
        assert g["figures_matched"] == g["figures_checked"], g["unmatched"]
        assert g["hypotheses"] >= 1 and g["observations"] >= 3
