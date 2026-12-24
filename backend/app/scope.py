"""Common analysis scope (circuit, dates, event, map, validity) shared by every endpoint.

Every analytics query joins `game g JOIN series s` and appends `scope.where()`.
"""
from __future__ import annotations

from datetime import date
from typing import Annotated, Literal

from fastapi import Query
from pydantic import BaseModel


class Scope(BaseModel):
    circuit: Literal["all", "vct", "gc"] = "all"
    date_from: date | None = None
    date_to: date | None = None
    event: str | None = None
    map: str | None = None
    include_invalid: bool = False

    def where(self, g: str = "g", s: str = "s") -> tuple[str, dict]:
        """SQL predicate (without leading AND) + bind params."""
        clauses = ["TRUE"]
        params: dict = {}
        if not self.include_invalid:
            clauses.append(f"{g}.valid")
        if self.circuit != "all":
            clauses.append(f"{s}.circuit = :circuit")
            params["circuit"] = self.circuit
        if self.date_from:
            clauses.append(f"{s}.scheduled_start >= :date_from")
            params["date_from"] = self.date_from
        if self.date_to:
            clauses.append(f"{s}.scheduled_start < (:date_to + INTERVAL '1 day')")
            params["date_to"] = self.date_to
        if self.event:
            clauses.append(f"{s}.event = :event")
            params["event"] = self.event
        if self.map:
            clauses.append(f"{g}.map = :map")
            params["map"] = self.map
        return " AND ".join(clauses), params


def scope_params(
    circuit: Annotated[Literal["all", "vct", "gc"], Query(description="all | vct (VCT Americas + Masters) | gc (Game Changers)")] = "all",
    date_from: Annotated[date | None, Query()] = None,
    date_to: Annotated[date | None, Query()] = None,
    event: Annotated[str | None, Query(max_length=120)] = None,
    map: Annotated[str | None, Query(max_length=24)] = None,
    include_invalid: Annotated[bool, Query(description="include games GRID marked invalid")] = False,
) -> Scope:
    return Scope(circuit=circuit, date_from=date_from, date_to=date_to, event=event, map=map,
                 include_invalid=include_invalid)
