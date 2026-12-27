"""The public demo: no AI, nothing can be saved or deleted, and never a real match."""
import json
import os
import re
import subprocess
import sys
import tomllib

import pytest
from fastapi.testclient import TestClient

from app.assistant.service import RunRequest, assistant_status, execute
from app.config import BACKEND_DIR, Settings, get_settings
from pipeline import demo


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


def test_the_demo_never_uses_the_ai(public_demo):
    status = assistant_status()
    assert (status["mode"], status["credential_source"]) == ("template", None)
    with pytest.raises(Exception, match="No AI is connected"):
        execute(None, RunRequest(kind="team", team_id="sample-t01", mode="claude"), None, None)
    with pytest.raises(Exception, match="need the AI"):
        execute(None, RunRequest(kind="question", question="Who plays best?"), None, None)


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
    assert code == 200 and "s-maxage=86400" in keep and json.loads(text)["mode"] == "template"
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
    assert capsys.readouterr().out.count("there already") == 2
