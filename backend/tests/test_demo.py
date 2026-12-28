"""The public demo: no AI without the code of its owner, nothing can be saved or deleted, and never a real match."""
import json
import os
import re
import subprocess
import sys
import threading
import time
import tomllib
from urllib.parse import quote

import anthropic
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.exc import OperationalError

from app.assistant import claude, gate, service
from app.assistant.claude import AssistantError
from app.assistant.service import RunRequest, assistant_status, execute
from app.config import BACKEND_DIR, Settings, get_settings
from app.db import SessionLocal
from app.models import DemoRun
from pipeline import demo
from tests.scripted_ai import SILENCE, asks, service_error, writes


@pytest.fixture
def public_demo(monkeypatch):
    monkeypatch.setattr(get_settings(), "public_demo", True)
    monkeypatch.setattr(get_settings(), "anthropic_api_key", "a key that was left there by mistake")


@pytest.mark.parametrize("given", ["postgres://u:p@host/db?sslmode=require", "postgresql://u:p@host/db?sslmode=require",
                                   "postgresql+psycopg://u:p@host/db?sslmode=require"])
def test_every_form_of_a_database_address_works(given):
    settings = Settings(database_url=given)
    assert settings.database_url == "postgresql+psycopg://u:p@host/db?sslmode=require"
    assert settings.psycopg_dsn == "postgresql://u:p@host/db?sslmode=require"


def test_the_demo_never_uses_the_ai_by_itself(public_demo):
    status = assistant_status()
    assert (status["mode"], status["credential_source"], status["needs_code"]) == ("template", None, False)
    with pytest.raises(Exception, match="No AI is connected"):
        execute(None, RunRequest(kind="team", team_id="sample-t01", mode="claude"), None, None)
    with pytest.raises(Exception, match="need the AI"):
        execute(None, RunRequest(kind="question", question="Who plays best?"), None, None)


# ───────────────────────── the AI of the demo ─────────────────────────
CODE = "a-code-for-tests"
QUESTION = {"kind": "question", "question": "Who wins the most rounds?", "mode": "claude"}


@pytest.mark.parametrize("change", [{"anthropic_api_key": None}, {"demo_ai_code": None}, {"demo_ai_code": "short"},
                                    {"demo_ai_reports": 0}])
def test_the_ai_is_off_until_the_owner_has_set_everything(public_demo, monkeypatch, change):
    s = get_settings()
    monkeypatch.setattr(s, "demo_ai_code", CODE)
    monkeypatch.setattr(s, "demo_ai_reports", 5)
    status = assistant_status()
    assert (status["mode"], status["needs_code"]) == ("claude", True) and gate.missing() == []
    [(name, value)] = change.items()
    monkeypatch.setattr(s, name, value)
    status = assistant_status()
    assert (status["mode"], status["needs_code"]) == ("template", False)
    assert [m.split()[0] for m in gate.missing()] == [name.upper()]
    assert name.upper() in demo._about_the_ai()  # the owner reads it in the log of the build


def test_a_slip_in_the_settings_does_not_end_the_demo():
    for given, reports in (("30", 30), (" 30\n", 30), ("thirty", 0), ("-1", 0), ("", 0), ("3.5", 0)):
        assert Settings(demo_ai_reports=given).demo_ai_reports == reports
    settings = Settings(demo_ai_code=f" {CODE}\n", anthropic_api_key=" ke\r\ny \n")
    assert (settings.demo_ai_code, settings.anthropic_api_key) == (CODE, "key")
    assert Settings(anthropic_api_key="  ").anthropic_api_key is None


@pytest.fixture
def visitor(public_demo, monkeypatch):
    """Somebody in a demo with AI. Its owner allows two reports more than are counted already."""
    from app.main import app

    try:
        with SessionLocal() as db:
            before = list(db.scalars(select(DemoRun.id)))
    except OperationalError:
        pytest.skip("local database not reachable")
    s = get_settings()
    for name, value in {"demo_ai_code": CODE, "demo_ai_reports": len(before) + 2, "prewarm_cache": False}.items():
        monkeypatch.setattr(s, name, value)
    monkeypatch.setattr(gate, "LOOK_EVERY_S", 0.02)
    monkeypatch.setattr(service, "_kept", type(service._kept)())
    yield TestClient(app)
    with SessionLocal() as db:
        db.execute(delete(DemoRun).where(DemoRun.id.not_in(before)))
        db.commit()


def _left(visitor):
    return visitor.post("/api/v1/assistant/access", headers={"Access-Code": CODE}).json()["reports_left"]


def _ask(visitor, code=CODE):
    return visitor.post("/api/v1/assistant/run", json=QUESTION, headers={"Access-Code": code} if code else {})


def _works(monkeypatch, work):
    """`work` stands for the AI. A run ends with the words that it returns."""
    def execute(_db, _req, emit, control):
        raise AssistantError(work(emit, control))
    monkeypatch.setattr(service, "execute", execute)


def _answers(_emit, control):
    control.costs = True
    return "The end."


class Page:
    """The page of a visitor whose run goes on in another thread. It can speak to the run in the meantime."""

    def __init__(self, visitor):
        self.visitor, self.text = visitor, ""
        self.thread = threading.Thread(target=self._ask)
        self.thread.start()
        self.address = f"/api/v1/assistant/runs/{_soon(lambda: next(iter(service._running), None))}"

    def _ask(self):
        self.text = _ask(self.visitor).text

    def is_open(self, paused=False):
        assert self.visitor.post(f"{self.address}/pause", json={"paused": paused}).status_code == 204

    def stops(self):
        assert self.visitor.post(f"{self.address}/stop").status_code == 204

    def end(self):
        self.thread.join(10)
        assert service._running == {}
        return self.text


def _soon(what):
    """Waits until there is something, and returns it."""
    until = time.monotonic() + 5
    while not (found := what()):
        assert time.monotonic() < until, "it never came"
        time.sleep(0.01)
    return found


def test_only_the_code_opens_the_ai(visitor, monkeypatch):
    _works(monkeypatch, lambda *_: pytest.fail("nobody has the code"))
    for code in (None, "", "another-code", CODE + "x", "ключ-от-демо".encode()):
        answers = [_ask(visitor, code), visitor.post("/api/v1/assistant/access", headers={"Access-Code": code or ""})]
        assert [a.status_code for a in answers] == [403, 403] and answers[0].json()["detail"] == gate.WRONG_CODE
    assert _left(visitor) == 2


def test_a_code_can_have_letters_of_any_alphabet(visitor, monkeypatch):
    """The website sends it like a part of an address, because a header takes only plain letters."""
    monkeypatch.setattr(get_settings(), "demo_ai_code", "ключ 100%")
    for given, status in ((quote(" ключ 100% "), 200), (quote("ключ 100"), 403)):
        assert visitor.post("/api/v1/assistant/access", headers={"Access-Code": given}).status_code == status


def test_the_ai_of_the_demo_must_be_asked_for(visitor):
    """Without the code there is no way around it, and nobody gets the AI who has not chosen it."""
    with pytest.raises(AssistantError, match="needs an access code"):
        execute(None, RunRequest(**QUESTION), None, service.Control())
    with pytest.raises(AssistantError, match="need the AI"):
        execute(None, RunRequest(**{**QUESTION, "mode": "auto"}), None, service.Control())


def test_the_owner_never_pays_for_more_reports_than_the_number(visitor, monkeypatch):
    _works(monkeypatch, _answers)
    seen = []
    for _ in range(2):
        assert "The end." in _ask(visitor).text
        seen.append(_left(visitor))
    third = _ask(visitor)
    assert seen == [1, 0] and third.status_code == 429 and third.json()["detail"] == gate.USED_UP


def test_a_run_that_never_asks_the_ai_does_not_count(visitor, monkeypatch):
    _works(monkeypatch, lambda _emit, control: f"counted: {_left(visitor)}")
    assert "counted: 1" in _ask(visitor).text  # while it runs, it keeps its place
    assert _left(visitor) == 2


def test_the_ai_is_not_asked_before_the_page_shows_that_it_is_open(visitor, fake):
    """A page can be closed before it has heard the name of its run. Then nobody could stop the AI any more."""
    client = fake([asks(), writes()], tool_result={"rounds": 961})
    page = Page(visitor)
    time.sleep(0.4)
    assert client.calls == [] and "waits" not in page.text
    page.is_open()
    assert '"source":"ai"' in page.end() and len(client.calls) == 2
    assert _left(visitor) == 1


def test_a_run_whose_page_never_shows_itself_ends_without_cost(visitor, fake, monkeypatch):
    monkeypatch.setattr(gate, "FIRST_SIGN_S", 0.2)
    client = fake([])
    assert gate.SILENT in _ask(visitor).text
    assert client.calls == [] and _left(visitor) == 2


@pytest.mark.parametrize("stays", [True, False])
def test_a_run_ends_when_its_page_falls_silent(visitor, fake, monkeypatch, stays):
    """Not every closed page can still say that it closes."""
    monkeypatch.setattr(gate, "SILENCE_S", 0.4)
    client = fake([writes("first event", 1.2 if stays else SILENCE)])
    page = Page(visitor)
    page.is_open()
    while stays and page.thread.is_alive():
        time.sleep(0.1)
        page.is_open()
    text = page.end()
    assert ('"source":"ai"' in text, gate.SILENT in text) == (stays, not stays)
    assert client.streams[0].closed and _left(visitor) == 1


@pytest.mark.parametrize("wish", [{"paused": True}, {"stopped": True}])
def test_no_step_begins_after_the_demo_has_confirmed_a_pause_or_a_stop(visitor, fake, monkeypatch, wish):
    """Nobody looks once a second here: the run itself must look right before the step."""
    control, messages = service.Control(), []
    gate.admit(control)
    assert gate.tell(control.id, paused=False)
    client = fake([asks(), writes()])

    def run_tool(*_):
        gate.tell(control.id, **wish)
        return {"rounds": 961}, None, None

    def emit(_event, data):
        messages.append(data.get("message"))
        if data.get("waits"):
            control.stop.set()

    monkeypatch.setattr(claude, "run_tool", run_tool)
    with SessionLocal() as db, pytest.raises(AssistantError, match="stopped"):
        execute(db, RunRequest(**QUESTION), emit, control)
    assert len(client.calls) == 1
    assert ("Paused: the AI waits" in messages) == ("paused" in wish)


def test_a_run_can_begin_with_a_pause(visitor, fake):
    client = fake([writes()])
    page = Page(visitor)
    page.is_open(paused=True)
    time.sleep(0.2)
    assert client.calls == []
    page.is_open()
    text = page.end()
    assert text.index("Paused: the AI waits") < text.index("The AI is planning the report") and '"source":"ai"' in text


def test_a_request_that_was_under_way_counts(visitor, fake):
    """The visitor stops before the AI says a word. The AI service may have read the request already, and bills that."""
    client = fake([writes(SILENCE)])
    page = Page(visitor)
    page.is_open()
    _soon(lambda: client.streams)
    page.stops()
    assert "Run stopped." in page.end() and _left(visitor) == 1


def test_a_request_that_the_ai_service_refuses_does_not_count(visitor, fake):
    fake([service_error(anthropic.AuthenticationError, 401)])
    page = Page(visitor)
    page.is_open()
    assert "not available at the moment" in page.end() and _left(visitor) == 2


def test_a_lost_database_does_not_take_a_report_away(visitor, monkeypatch):
    """The connection of the run is gone, and closing it fails. The end must come, and the report is given back."""
    def lost():
        raise OperationalError("SELECT", {}, Exception("the connection is closed"))

    class Lost:
        close = staticmethod(lost)

    _works(monkeypatch, lambda *_: "The end.")
    monkeypatch.setattr(service, "SessionLocal", Lost)
    text = _ask(visitor).text
    assert "The end." in text and text.endswith("event: done\ndata: {}\n\n") and _left(visitor) == 2


def test_a_database_that_does_not_answer_for_a_moment_changes_nothing(visitor, monkeypatch):
    """The run goes on. But if it stays like this, nobody can stop the run any more, so it ends."""
    control = service.Control()
    gate.admit(control)
    gate.tell(control.id, paused=True)

    def lost():
        raise OperationalError("SELECT", {}, Exception("the connection is closed"))

    control.look()
    monkeypatch.setattr(gate, "SessionLocal", lost)
    control.look()
    assert control.here and control.pause.is_set() and not control.stop.is_set()
    monkeypatch.setattr(gate, "SILENCE_S", 0.1)
    gate.follow(control)
    assert control.stop.is_set() and control.why == gate.SILENT


def test_a_pause_and_a_stop_reach_a_run_in_another_function(visitor, monkeypatch):
    def work(_emit, control):
        service._running.pop(control.id)  # the next requests reach a function that does not know the run
        order, seen = f"/api/v1/assistant/runs/{control.id}", []
        for path, body, state in (("pause", {"paused": True}, control.pause.is_set),
                                  ("pause", {"paused": False}, lambda: not control.pause.is_set()),
                                  ("stop", None, control.stop.is_set)):
            assert visitor.post(f"{order}/{path}", json=body).status_code == 204
            seen.append(any(state() or control.over.wait(0.02) for _ in range(150)))
        service._running[control.id] = control
        return f"seen: {seen}"

    _works(monkeypatch, work)
    assert "seen: [True, True, True]" in _ask(visitor).text
    assert visitor.post("/api/v1/assistant/runs/unknown/pause", json={"paused": True}).status_code == 404
    assert visitor.post("/api/v1/assistant/runs/unknown/stop").status_code == 204


def test_a_run_ends_before_the_hosting_service_cuts_it_off(visitor, monkeypatch):
    monkeypatch.setattr(gate, "TIME_LIMIT_S", 0.1)
    _works(monkeypatch, lambda _emit, control: control.why if control.stop.wait(3) else "It went on.")
    assert "about five minutes" in _ask(visitor).text


@pytest.mark.parametrize("on_a_pc", [False, True])
def test_visitors_do_not_read_about_the_account_of_the_owner(visitor, monkeypatch, on_a_pc):
    def execute(_db, _req, _emit, _control):
        raise AssistantError("no credit left", owner=True)

    monkeypatch.setattr(service, "execute", execute)
    monkeypatch.setattr(get_settings(), "public_demo", not on_a_pc)
    text = _ask(visitor).text
    assert ("no credit left" in text, "not available at the moment" in text) == (on_a_pc, not on_a_pc)


def test_the_build_tells_the_owner_whether_the_key_works(visitor, monkeypatch):
    for problem, text in ((None, "The AI service accepts the key."), ("The key is wrong.", "does not work yet: The key is wrong.")):
        monkeypatch.setattr(demo, "ask_for_the_model", lambda problem=problem: problem)
        assert demo._about_the_ai().startswith("on, 2 of ") and text in demo._about_the_ai()


def test_nothing_can_be_saved_or_deleted_in_the_demo(public_demo, monkeypatch):
    from app.main import app

    monkeypatch.setattr(get_settings(), "prewarm_cache", False)
    client = TestClient(app)
    for answer in (client.post("/api/v1/reports", json={}), client.delete("/api/v1/reports/1")):
        assert answer.status_code == 403
        assert "cannot be saved or deleted" in answer.json()["detail"]


def test_the_demo_chooses_its_own_settings():
    """In a process of its own, because it changes the environment. The addresses lead nowhere on purpose."""
    script = """
import json
from fastapi.testclient import TestClient
from app.config import get_settings
from app.demo import app
s, c = get_settings(), TestClient(app)
answers = {path: c.get(path) for path in ("/api/v1/assistant/status", "/api/v1/status", "/health")}
print(json.dumps({"demo": s.public_demo, "prewarm": s.prewarm_cache, "database": s.database_url,
                  "answers": {p: [a.status_code, a.headers.get("cache-control"), a.text] for p, a in answers.items()}}))
"""
    env = {**os.environ, "PUBLIC_DEMO": "false", "PREWARM_CACHE": "true", "ANTHROPIC_API_KEY": "left by mistake",
           "DATABASE_URL": "postgres://shared@127.0.0.1:1/x", "DATABASE_URL_UNPOOLED": "postgres://direct@127.0.0.1:1/x"}
    out = subprocess.run([sys.executable, "-c", script], cwd=BACKEND_DIR, env=env, capture_output=True, text=True,
                         timeout=60)
    assert out.returncode == 0, out.stderr
    seen = json.loads(out.stdout.splitlines()[-1])
    assert (seen["demo"], seen["prewarm"]) == (True, False)
    assert seen["database"] == "postgresql+psycopg://direct@127.0.0.1:1/x"
    code, keep, text = seen["answers"]["/api/v1/assistant/status"]
    assert code == 200 and "max-age=0, s-maxage=86400" in keep and json.loads(text)["mode"] == "template"
    # An error must be asked again, and it must not tell strangers how to start a database on a PC.
    code, keep, text = seen["answers"]["/api/v1/status"]
    assert code == 503 and keep is None and "scripts" not in text
    assert seen["answers"]["/health"][1] is None


def test_real_matches_are_refused_before_anything_is_changed(monkeypatch, capsys):
    def never(*_args, **_kwargs):
        raise AssertionError("the command must stop before this")

    for name in ("write_sample", "_write_examples"):
        monkeypatch.setattr(demo, name, never)
    monkeypatch.setattr(demo.command, "upgrade", never)
    for kinds in ({"real"}, {"real", "sample"}):
        monkeypatch.setattr(demo, "_stored", lambda _dsn, kinds=kinds: kinds)
        assert demo.prepare() == 2
        assert "real matches" in capsys.readouterr().err


def test_the_demo_runs_with_the_tested_versions():
    """The hosting service installs uv.lock. The tests run with constraints.txt."""
    def plain(name: str) -> str:
        return re.sub(r"[-_.]+", "-", name).lower()

    lock = tomllib.loads((BACKEND_DIR / "uv.lock").read_text(encoding="utf-8"))
    locked = {plain(package["name"]): package["version"] for package in lock["package"]}
    lines = (BACKEND_DIR / "constraints.txt").read_text(encoding="utf-8").splitlines()
    tested = dict(line.split("#")[0].strip().split("==") for line in lines if line and not line.startswith("#"))
    assert len(tested) > 40
    assert {name: locked.get(plain(name)) for name in tested} == tested


def test_a_demo_that_is_ready_stays_as_it_is(monkeypatch, capsys):
    monkeypatch.setattr(demo, "_stored", lambda _dsn: {"sample"})
    monkeypatch.setattr(demo.command, "upgrade", lambda *_: None)
    monkeypatch.setattr(demo, "write_sample", lambda *_: pytest.fail("the matches are there already"))
    monkeypatch.setattr(demo, "_write_examples", lambda: 0)
    assert demo.prepare() == 0
    out = capsys.readouterr().out
    assert out.count("there already") == 2 and "AI: off." in out
