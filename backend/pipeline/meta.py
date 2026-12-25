"""Load the reference tables (teams, players, agents, series, games) from meta/*.csv."""
from __future__ import annotations

import csv
import re
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

from sqlalchemy import Connection
from sqlalchemy.dialects.postgresql import insert

from app.models import Agent, Game, Player, Series, Team
from pipeline.reference import AGENT_ROLES, circuit_for_event

AGENT_DISPLAY = {"kay/o": "KAY/O"}


def _read(path: Path, title: str | None = "val") -> list[dict]:
    with open(path, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    return [r for r in rows if title is None or r.get("title") == title]


def _dt(v: str | None) -> datetime | None:
    return datetime.fromisoformat(v) if v else None


def _names(v: str | None) -> list[str]:
    return [x.strip() for x in (v or "").split(";") if x.strip()]


def clean_team_name(name: str) -> str:
    """'MIBR (1)' -> 'MIBR'. GRID numbers teams that share a name; the app tells them apart by circuit (or year)."""
    return re.sub(r"\s+\(\d\)$", "", name)


def _other_names(row: dict) -> list[str]:
    """Other names from the metadata, plus GRID's own spelling when the display name differs from it."""
    names = _names(row["other_names"])
    return names if clean_team_name(row["name"]) == row["name"] else [row["name"], *names]


def _add_year_to_same_names(teams: list[dict]) -> None:
    """GRID gave one team a second ID in its circuit: the year it last played tells the two apart."""
    same = Counter((t["name"], t["circuit"]) for t in teams)
    for t in teams:
        if same[t["name"], t["circuit"]] > 1 and t["last_seen"]:
            t["name"] += f" ({t['last_seen'].year})"


def _upsert(conn: Connection, model, rows: list[dict], key: list[str]) -> None:
    if not rows:
        return
    for i in range(0, len(rows), 1000):
        chunk = rows[i:i + 1000]
        stmt = insert(model).values(chunk)
        update = {c: stmt.excluded[c] for c in chunk[0] if c not in key}
        conn.execute(stmt.on_conflict_do_update(index_elements=key, set_=update))


def load_meta(conn: Connection, data_dir: Path) -> dict[str, int]:
    meta = data_dir / "meta"
    teams = _read(meta / "teams.csv")
    players = _read(meta / "players.csv")
    chars = _read(meta / "characters.csv")
    games = _read(meta / "games.csv")
    series_rows = _read(data_dir / "val" / "series.csv", title=None)

    _upsert(conn, Agent, [
        {"id": c["character_id"], "name": AGENT_DISPLAY.get(c["name"], c["name"].title()),
         "role": AGENT_ROLES.get(c["character_id"])}
        for c in chars
    ], ["id"])

    team_rows = [
        {
            "id": t["team_id"], "name": clean_team_name(t["name"]), "other_names": _other_names(t),
            "circuit": Counter(circuit_for_event(e) for e in _names(t["events"])).most_common(1)[0][0]
            if t["events"] else None,
            "series_count": int(t["series_count"] or 0),
            "first_seen": _dt(t["first_seen"]), "last_seen": _dt(t["last_seen"]),
        }
        for t in teams
    ]
    _add_year_to_same_names(team_rows)
    _upsert(conn, Team, team_rows, ["id"])

    _upsert(conn, Player, [
        {
            "id": p["player_id"], "name": p["name"], "other_names": _names(p["other_names"]),
            "latest_team_id": p["latest_team_id"] or None, "series_count": int(p["series_count"] or 0),
            "first_seen": _dt(p["first_seen"]), "last_seen": _dt(p["last_seen"]),
        }
        for p in players
    ], ["id"])

    games_by_series: dict[str, list[dict]] = defaultdict(list)
    for g in games:
        games_by_series[g["series_id"]].append(g)

    series_out = []
    for s in series_rows:
        gs = sorted(games_by_series.get(s["series_id"], []), key=lambda g: (int(g["session"]), int(g["game_number"])))
        valid_games = [g for g in gs if g["session_valid"] == "True"]
        counted = valid_games or gs
        wins = Counter(g["winner_team_id"] for g in counted if g["winner_team_id"])
        t1 = gs[0]["team1_id"] if gs else None
        t2 = gs[0]["team2_id"] if gs else None
        valid = bool(gs) and len(valid_games) == len(gs)
        winner = None
        if valid and t1 and t2 and wins[t1] != wins[t2]:
            winner = t1 if wins[t1] > wins[t2] else t2
        series_out.append({
            "id": s["series_id"], "event": s["event"], "stage": s["stage"] or None,
            "circuit": circuit_for_event(s["event"]), "scheduled_start": _dt(s["scheduled_start"]),
            "valid": valid, "team1_id": t1, "team2_id": t2,
            "team1_score": wins[t1] if t1 else 0, "team2_score": wins[t2] if t2 else 0,
            "winner_team_id": winner, "has_supplement": bool(s["ability_supplement"]),
        })
    _upsert(conn, Series, series_out, ["id"])

    _upsert(conn, Game, [
        {
            "id": g["game_id"], "series_id": g["series_id"], "game_number": int(g["game_number"]),
            "session": int(g["session"] or 1), "map": g["map"], "patch": g["patch"] or None,
            "started_at": _dt(g["started_at"]), "winner_team_id": g["winner_team_id"] or None,
            "valid": g["session_valid"] == "True",
        }
        for g in games
    ], ["id"])

    return {"agents": len(chars), "teams": len(teams), "players": len(players),
            "series": len(series_out), "games": len(games)}
