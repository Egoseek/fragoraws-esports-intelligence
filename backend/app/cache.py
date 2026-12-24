"""In-process response cache for the read-only analytics endpoints.

The data only changes when an ingest run finishes, so every cache key includes the
data version (latest successful ingest run). A re-ingest therefore invalidates all
entries automatically; no manual flush or TTL is needed.
"""
from __future__ import annotations

import functools
import json
import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from typing import Any

from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.sql import one

MAX_ENTRIES = 512
VERSION_CHECK_S = 5.0

_lock = threading.Lock()
_store: OrderedDict[str, Any] = OrderedDict()
_version: dict[str, Any] = {"value": None, "checked": 0.0}
stats = {"hits": 0, "misses": 0}


def data_version(db: Session) -> str:
    """Latest successful ingest run (re-read at most every few seconds)."""
    now = time.monotonic()
    if _version["value"] is None or now - _version["checked"] > VERSION_CHECK_S:
        r = one(db, """SELECT coalesce(max(id), 0) AS v, max(finished_at) AS f FROM ingest_run
                       WHERE status IN ('ok', 'partial', 'derived')""")
        _version["value"] = f"{r['v']}:{r['f']}"
        _version["checked"] = now
    return _version["value"]


def _norm(v: Any) -> Any:
    return v.model_dump(mode="json") if isinstance(v, BaseModel) else v


def cached(fn: Callable) -> Callable:
    """Cache a route handler's result by (handler, data version, non-db kwargs).

    Handlers are called by FastAPI with keyword arguments; `db` is excluded from the key.
    functools.wraps keeps the signature visible to FastAPI's dependency injection.
    """

    @functools.wraps(fn)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        db: Session = kwargs["db"]
        key = json.dumps(
            [fn.__qualname__, data_version(db), {k: _norm(v) for k, v in sorted(kwargs.items()) if k != "db"}],
            default=str,
        )
        with _lock:
            if key in _store:
                _store.move_to_end(key)
                stats["hits"] += 1
                return _store[key]
        result = fn(*args, **kwargs)
        with _lock:
            stats["misses"] += 1
            _store[key] = result
            while len(_store) > MAX_ENTRIES:
                _store.popitem(last=False)
        return result

    return wrapper


def clear() -> None:
    with _lock:
        _store.clear()
    _version["value"] = None
