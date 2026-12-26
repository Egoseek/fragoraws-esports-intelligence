"""FastAPI application entry point.

    uvicorn app.main:app --reload --port 8000
"""
import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.config import get_settings
from app.errors import install_error_handlers
from app.routes import analytics, assistant

log = logging.getLogger("c9intel")
settings = get_settings()


def _prewarm() -> None:
    """Fill the response cache for the heaviest default-scope views (best effort)."""
    from app.db import SessionLocal
    from app.scope import Scope
    from app.services.clutch import league_result
    from app.services.maps import map_outlines
    from app.services.reliability import design_effects
    from app.services.rounds import baseline_metrics
    from app.services.simulation import past_check

    db = SessionLocal()
    try:
        scope = Scope()
        design_effects(db)
        map_outlines(db)
        for circuit in ("vct", "gc"):
            baseline_metrics(db, Scope(circuit=circuit))
            league_result(db, Scope(circuit=circuit))
        analytics.get_overview(db=db, scope=scope)
        analytics.get_operator(db=db, scope=scope, team=None, min_op_rounds=20)
        analytics.get_utility(db=db, scope=scope, team=None, player=None, agent=None, side=None)
        analytics.get_maps(db=db, scope=scope)
        for circuit in ("vct", "gc"):  # one click away from the start page, and slow without the cache
            analytics.get_utility(db=db, scope=Scope(circuit=circuit), team=None, player=None, agent=None, side=None)
        past_check(db)
        log.info("response cache pre-warmed")
    except Exception as exc:  # database down or empty: the API still serves errors normally
        log.warning("cache pre-warm skipped: %s", exc)
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_: FastAPI):
    if settings.prewarm_cache:
        threading.Thread(target=_prewarm, name="prewarm", daemon=True).start()
    yield


app = FastAPI(
    title="Cloud9 Esports Intelligence API",
    version="0.1.0",
    description="VALORANT scouting and tactical analytics built on GRID match data. "
    "Every rate carries its sample size; unsupported metrics are reported as unavailable.",
    lifespan=lifespan,
)
app.add_middleware(GZipMiddleware, minimum_size=2048)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["*"],
)
install_error_handlers(app)
app.include_router(analytics.router, prefix="/api/v1")
app.include_router(assistant.router, prefix="/api/v1")


@app.get("/health", tags=["meta"])
def health() -> dict:
    return {"status": "ok"}
