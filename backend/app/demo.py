"""The app as a public demo on the internet: `app.demo:app` instead of `app.main:app`.

Everybody can open it. So it holds only the fictional sample (the GRID data must not be published), and nobody can save
or delete anything. Its AI is off until the owner sets a key, an access code and a number of reports, because every AI
report costs money (app/assistant/gate.py). `python -m pipeline demo` fills its database.
"""
import os

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

# Fixed here and not in the settings of the hosting service, where one of them could be forgotten.
os.environ["PUBLIC_DEMO"] = "true"
os.environ["PREWARM_CACHE"] = "false"  # a function on demand starts often, and must be ready at once
# Neon gives two addresses. The shared one refuses the settings that app/db.py asks for, the direct one takes them.
if direct := os.environ.get("DATABASE_URL_UNPOOLED"):
    os.environ["DATABASE_URL"] = direct

from app.main import app  # noqa: E402

DAY = 86_400


class KeepAnswers:
    """The matches of the demo never change, so the network in front of it may give the same answer again.

    A stored answer comes at once, also while the function or its database still wakes up.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        # The next version of the demo can have the AI on or off, and a browser should see it at once.
        in_browser = 0 if scope.get("path", "").endswith("/assistant/status") else 300

        async def with_age(message: Message) -> None:
            if message["type"] == "http.response.start" and message["status"] == 200:
                MutableHeaders(scope=message).setdefault(
                    "Cache-Control", f"public, max-age={in_browser}, s-maxage={DAY}, stale-while-revalidate={30 * DAY}")
            await send(message)

        question = scope["type"] == "http" and scope["method"] == "GET" and scope["path"].startswith("/api/")
        await self.app(scope, receive, with_age if question else send)


app.add_middleware(KeepAnswers)
