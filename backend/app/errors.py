"""Consistent JSON error responses."""
from fastapi import FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError

from app.config import get_settings


class NotFound(HTTPException):
    def __init__(self, what: str, ident: str):
        super().__init__(status_code=404, detail=f"{what} '{ident}' not found")


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        # Errors raised in model validators carry the exception object in `ctx`; keep only JSON-safe fields.
        detail = [{k: v for k, v in e.items() if k in ("type", "loc", "msg", "input")} for e in exc.errors()]
        return JSONResponse(status_code=422, content=jsonable_encoder({"error": "invalid_request", "detail": detail}))

    @app.exception_handler(OperationalError)
    async def _db_down(_: Request, __: OperationalError):
        detail = ("The database of this demo does not answer. Please try again in a minute."
                  if get_settings().public_demo else "PostgreSQL is not reachable. Start it with scripts/db.ps1 start.")
        return JSONResponse(status_code=503, content={"error": "database_unavailable", "detail": detail})

    @app.exception_handler(HTTPException)
    async def _http(_: Request, exc: HTTPException):
        return JSONResponse(status_code=exc.status_code, content={"error": "http_error", "detail": exc.detail})
