"""Fixtures that several test files share."""
import pytest

from app.assistant import claude
from tests.scripted_ai import FakeClient


@pytest.fixture
def fake(monkeypatch):
    """Puts a scripted AI in the place of the real one. With `tool_result`, every data request gets this answer."""
    def install(script, tool_result=None):
        client = FakeClient(script)
        monkeypatch.setattr(claude, "make_client", lambda api_key: client)
        if tool_result is not None:
            monkeypatch.setattr(claude, "run_tool", lambda ctx, name, inp: (tool_result, None, None))
        return client
    return install
