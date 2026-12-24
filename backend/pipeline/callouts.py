"""Public map callouts and minimap transforms from valorant-api.com.

GRID does not label positions. valorant-api.com publishes callout labels (e.g. "A Main")
as points in the same world frame that GRID positions use; docs/METHODOLOGY.md records
the validation (every inferred plant cluster on all 13 maps maps one-to-one onto a
distinct "<letter> Site" callout). This module downloads that public file into the
git-ignored .local/ directory and loads it into map_callout / map_geometry.
"""
from __future__ import annotations

import json
import urllib.request
from pathlib import Path

import psycopg

from app.config import PROJECT_ROOT

URL = "https://valorant-api.com/v1/maps"
CACHE = PROJECT_ROOT / ".local" / "valorant_api_maps.json"


def fetch(dest: Path = CACHE, timeout: int = 60) -> Path:
    """Download the public maps file (no credentials, no project data sent)."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(URL, headers={"User-Agent": "c9intel-pipeline"})
    with urllib.request.urlopen(req, timeout=timeout) as r:  # noqa: S310 - fixed https URL
        body = r.read()
    json.loads(body)  # validate before replacing the cached copy
    dest.write_bytes(body)
    return dest


def load(conn: psycopg.Connection, path: Path = CACHE) -> dict[str, int]:
    """Upsert callouts + geometry for every map that has callouts. Returns callouts per map."""
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    maps = data["data"] if isinstance(data, dict) else data
    counts: dict[str, int] = {}
    with conn.cursor() as cur:
        cur.execute("DELETE FROM map_callout")
        cur.execute("DELETE FROM map_geometry")
        for m in maps:
            callouts = m.get("callouts") or []
            if not callouts:
                continue  # range / menu maps
            name = m["displayName"].strip().lower()
            cur.execute(
                """INSERT INTO map_geometry (map, display_name, minimap_url, x_multiplier, y_multiplier,
                                             x_scalar_add, y_scalar_add)
                   VALUES (%s,%s,%s,%s,%s,%s,%s)""",
                (name, m["displayName"], m.get("displayIcon"), m.get("xMultiplier"), m.get("yMultiplier"),
                 m.get("xScalarToAdd"), m.get("yScalarToAdd")),
            )
            seen = set()
            for c in callouts:
                key = (c["superRegionName"].strip(), c["regionName"].strip())
                if key in seen:
                    continue
                seen.add(key)
                cur.execute(
                    "INSERT INTO map_callout (map, super_region, region, x, y) VALUES (%s,%s,%s,%s,%s)",
                    (name, *key, float(c["location"]["x"]), float(c["location"]["y"])),
                )
            counts[name] = len(seen)
    return counts


def load_by_map(conn: psycopg.Connection) -> dict[str, list[tuple[str, str, float, float]]]:
    """{map: [(super_region, region, x, y), ...]} from the database."""
    out: dict[str, list[tuple[str, str, float, float]]] = {}
    with conn.cursor() as cur:
        cur.execute("SELECT map, super_region, region, x, y FROM map_callout")
        for m, sup, reg, x, y in cur.fetchall():
            out.setdefault(m, []).append((sup, reg, x, y))
    return out


def zone_name(super_region: str, region: str) -> str:
    """'A' + 'Main' -> 'A Main'; 'Mid' + 'Courtyard' -> 'Mid Courtyard'."""
    return f"{super_region} {region}".strip()
