"""A stand-in for the AI service: no internet, no credentials, no costs.

`FakeClient` takes the place of the client of the SDK and plays a script: a list of replies and errors. `small_service`
is a server on this computer, for what only the real client can show.
"""
import asyncio
import contextlib
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from types import SimpleNamespace

import httpx

REPORT = {
    "title": "Scouting report: Test", "summary": "Won 52.3% of 961 rounds.",
    "sections": [{"heading": "Overall", "items": [
        {"kind": "observation", "text": "Round win rate 52.3% over 961 rounds.",
         "evidence": [{"label": "Round win rate", "value": "52.3%", "sample": "961 rounds"}]},
        {"kind": "hypothesis", "text": "Likely comfortable on attack.", "evidence": []}]}],
    "review_areas": [{"focus": "Attack", "why": "52% of rounds won."}],
    "data_gaps": ["No comms."],
}
SILENCE = 60.0  # a number among the events: the model thinks for so many seconds, and nothing arrives


def reply(stop, *blocks, model="claude-opus-5-5"):
    usage = SimpleNamespace(input_tokens=100, output_tokens=20, cache_read_input_tokens=0, cache_creation_input_tokens=0)
    return SimpleNamespace(stop_reason=stop, content=list(blocks), model=model, usage=usage)


def tool_use(i, name, inp):
    return SimpleNamespace(type="tool_use", id=i, name=name, input=inp)


def says(text):
    return SimpleNamespace(type="text", text=text)


def asks(*ids):
    """The model wants data, once for every id."""
    return reply("tool_use", *(tool_use(i, "find_teams", {"query": "cloud"}) for i in ids or ("t1",)))


def writes(*events):
    """The model writes the report. The events arrive before it is finished."""
    msg = reply("end_turn", says(json.dumps(REPORT)))
    msg.events = events
    return msg


def service_error(cls, status, body=None):
    request = httpx.Request("POST", "https://example.invalid")
    return cls("message", response=httpx.Response(status, request=request), body=body)


class _Stream:
    def __init__(self, item):
        self.item = item
        self.closed = False

    async def __aenter__(self):
        if isinstance(self.item, Exception):
            raise self.item
        return self

    async def __aexit__(self, *exc):
        self.closed = True

    async def __aiter__(self):
        for event in getattr(self.item, "events", ()):
            if isinstance(event, float):
                await asyncio.sleep(event)
            else:
                yield event

    async def get_final_message(self):
        return self.item


class FakeClient:
    def __init__(self, script):
        self.script, self.calls, self.streams = list(script), [], []
        self.beta = SimpleNamespace(messages=SimpleNamespace(stream=self._stream))

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        pass

    def _stream(self, **kw):
        self.calls.append({**kw, "messages": list(kw["messages"])})
        self.streams.append(_Stream(self.script.pop(0)))
        return self.streams[-1]


@contextlib.contextmanager
def small_service(answer):
    """Gives the address of a server. `answer(handler)` writes what the client gets, after the first line of the status."""

    class Service(BaseHTTPRequestHandler):
        def do_POST(self):
            self.rfile.read(int(self.headers["content-length"]))
            answer(self)

        def log_message(self, *_):
            pass

    server = HTTPServer(("127.0.0.1", 0), Service)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        server.server_close()
