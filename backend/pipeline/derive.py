"""Derived analytics computed after ingestion.

Bomb sites: GRID does not label plant sites, so we cluster plant positions per map
with k-means (k = the map's number of sites). Each cluster is then named after the
nearest public "<letter> Site" callout when that assignment is one-to-one and close;
otherwise it keeps a neutral positional label (S1, S2, ...).

Zones: every kill (killer and victim position) and positioned ability cast gets the
name of its nearest public callout ("A Main", "Mid Courtyard"). Callouts are label
points, so a zone is the Voronoi cell around a label: an approximation of the area.
See docs/METHODOLOGY.md.
"""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable

import numpy as np
import psycopg

from pipeline.callouts import load_by_map, zone_name
from pipeline.reference import DEFAULT_SITE_COUNT, MAP_SITE_COUNT

# A plant cluster centroid farther than this from its matched "Site" callout is not
# trusted to carry that name (world units ~ cm; site callout points sit inside sites).
MAX_SITE_CALLOUT_DIST = 2500.0

LabelFn = Callable[[str, np.ndarray], tuple[list[str], str]]


def kmeans(points: np.ndarray, k: int, seed: int = 7, restarts: int = 8, iters: int = 100) -> tuple[np.ndarray, np.ndarray]:
    """Plain Lloyd's k-means with k-means++ init and restarts. Returns (centroids, labels)."""
    rng = np.random.default_rng(seed)
    best: tuple[float, np.ndarray, np.ndarray] | None = None
    for _ in range(restarts):
        centroids = [points[rng.integers(len(points))]]
        for _ in range(1, k):
            d2 = np.min(((points[:, None, :] - np.array(centroids)[None]) ** 2).sum(-1), axis=1)
            centroids.append(points[rng.choice(len(points), p=d2 / d2.sum())])
        c = np.array(centroids, dtype=float)
        for _ in range(iters):
            labels = np.argmin(((points[:, None, :] - c[None]) ** 2).sum(-1), axis=1)
            new_c = np.array([points[labels == j].mean(0) if np.any(labels == j) else c[j] for j in range(k)])
            if np.allclose(new_c, c):
                break
            c = new_c
        inertia = float(((points - c[labels]) ** 2).sum())
        if best is None or inertia < best[0]:
            best = (inertia, c, labels)
    assert best is not None
    return best[1], best[2]


def default_site_labels(_map_name: str, centroids: np.ndarray) -> tuple[list[str], str]:
    """Neutral, deterministic labels ordered by world x then y: S1, S2, S3."""
    order = np.lexsort((centroids[:, 1], centroids[:, 0]))
    labels = [""] * len(centroids)
    for rank, idx in enumerate(order, 1):
        labels[idx] = f"S{rank}"
    return labels, "positional"


def callout_site_labels(callouts: dict[str, list[tuple[str, str, float, float]]]) -> LabelFn:
    """Name clusters after the nearest '<letter> Site' callout if the match is one-to-one and close."""

    def label(map_name: str, centroids: np.ndarray) -> tuple[list[str], str]:
        sites = [(sup, x, y) for sup, reg, x, y in callouts.get(map_name, []) if reg.lower() == "site"]
        if len(sites) < len(centroids):
            return default_site_labels(map_name, centroids)
        pts = np.array([(x, y) for _, x, y in sites])
        names = []
        for c in centroids:
            d = np.sqrt(((pts - c) ** 2).sum(1))
            j = int(np.argmin(d))
            if d[j] > MAX_SITE_CALLOUT_DIST:
                return default_site_labels(map_name, centroids)
            names.append(sites[j][0])
        if len(set(names)) != len(names):
            return default_site_labels(map_name, centroids)
        return names, "callout"

    return label


def derive_sites(conn: psycopg.Connection, label_fn: LabelFn | None = None) -> dict[str, str]:
    """Cluster plants per map, label clusters, write map_site and round.site. Returns {map: label_source}."""
    if label_fn is None:
        callouts = load_by_map(conn)
        label_fn = callout_site_labels(callouts) if callouts else default_site_labels
    with conn.cursor() as cur:
        cur.execute(
            """SELECT g.map, r.game_id, r.round_number, r.plant_x, r.plant_y, g.valid
               FROM round r JOIN game g ON g.id = r.game_id
               WHERE r.planted AND r.plant_x IS NOT NULL"""
        )
        by_map: dict[str, list[tuple]] = defaultdict(list)
        for row in cur.fetchall():
            by_map[row[0]].append(row[1:])

        # Compute everything first. No other statement may run on this connection
        # while a COPY is open (psycopg holds the connection lock -> deadlock).
        summary: dict[str, str] = {}
        site_rows: list[tuple] = []
        round_sites: list[tuple] = []
        for map_name, rows in by_map.items():
            k = MAP_SITE_COUNT.get(map_name, DEFAULT_SITE_COUNT)
            fit = np.array([(x, y) for _, _, x, y, valid in rows if valid], dtype=float)
            if len(fit) < k * 5:
                continue
            centroids, _ = kmeans(fit, k)
            labels, source = label_fn(map_name, centroids)
            allpts = np.array([(x, y) for _, _, x, y, _ in rows], dtype=float)
            assign = np.argmin(((allpts[:, None, :] - centroids[None]) ** 2).sum(-1), axis=1)
            round_sites.extend((gid, rn, labels[a]) for (gid, rn, *_), a in zip(rows, assign, strict=True))
            counts = np.bincount(assign, minlength=k)
            site_rows.extend(
                (map_name, labels[j], float(centroids[j, 0]), float(centroids[j, 1]), int(counts[j]), source)
                for j in range(k)
            )
            summary[map_name] = source

        cur.execute("DELETE FROM map_site")
        cur.executemany(
            "INSERT INTO map_site (map, site, centroid_x, centroid_y, n_plants, label_source) VALUES (%s,%s,%s,%s,%s,%s)",
            site_rows,
        )
        cur.execute("UPDATE round SET site = NULL WHERE site IS NOT NULL")
        cur.execute("CREATE TEMP TABLE tmp_site (game_id text, round_number smallint, site text) ON COMMIT DROP")
        with cur.copy("COPY tmp_site (game_id, round_number, site) FROM STDIN") as cp:
            for row in round_sites:
                cp.write_row(row)
        cur.execute(
            """UPDATE round r SET site = t.site FROM tmp_site t
               WHERE r.game_id = t.game_id AND r.round_number = t.round_number"""
        )
    return summary


# The feed logs a few positions tens of thousands of units outside the map; they belong to no zone.
MAX_ZONE_DISTANCE = 5_000.0


def nearest_names(points: np.ndarray, anchors: np.ndarray, names: list[str], chunk: int = 200_000) -> list[str | None]:
    """Name of the closest anchor for each point; None for missing or far-away points."""
    out: list[str | None] = []
    for i in range(0, len(points), chunk):
        p = points[i:i + chunk]
        d = ((p[:, None, :] - anchors[None]) ** 2).sum(-1)
        best = np.argmin(np.nan_to_num(d, nan=np.inf), axis=1)
        near = d[np.arange(len(p)), best] <= MAX_ZONE_DISTANCE ** 2
        out.extend(names[b] if ok else None for b, ok in zip(best, near, strict=True))
    return out


def derive_zones(conn: psycopg.Connection) -> dict[str, int]:
    """Assign nearest-callout zones to kill (killer/victim) and ability_cast positions."""
    callouts = load_by_map(conn)
    if not callouts:
        return {"kills": 0, "casts": 0}
    anchors = {m: (np.array([(x, y) for _, _, x, y in cs], dtype=float), [zone_name(s, r) for s, r, _, _ in cs])
               for m, cs in callouts.items()}
    n_kills = n_casts = 0
    with conn.cursor() as cur:
        cur.execute("UPDATE kill SET killer_zone = NULL, victim_zone = NULL WHERE killer_zone IS NOT NULL OR victim_zone IS NOT NULL")
        cur.execute("UPDATE ability_cast SET zone = NULL WHERE zone IS NOT NULL")
        cur.execute("CREATE TEMP TABLE tmp_kz (id text, kz text, vz text) ON COMMIT DROP")
        cur.execute("CREATE TEMP TABLE tmp_cz (id text, z text) ON COMMIT DROP")
        for map_name, (pts, names) in anchors.items():
            cur.execute(
                """SELECT k.id, k.killer_x, k.killer_y, k.victim_x, k.victim_y FROM kill k JOIN game g ON g.id = k.game_id
                   WHERE g.map = %s AND (k.killer_x IS NOT NULL OR k.victim_x IS NOT NULL)""",
                (map_name,),
            )
            kills = cur.fetchall()
            kz_rows = []
            if kills:
                kp = np.array([(r[1] if r[1] is not None else np.nan, r[2] if r[2] is not None else np.nan) for r in kills])
                vp = np.array([(r[3] if r[3] is not None else np.nan, r[4] if r[4] is not None else np.nan) for r in kills])
                kz, vz = nearest_names(kp, pts, names), nearest_names(vp, pts, names)
                kz_rows = [(r[0], kz[i], vz[i]) for i, r in enumerate(kills)]
            cur.execute(
                """SELECT c.id, c.x, c.y FROM ability_cast c JOIN game g ON g.id = c.game_id
                   WHERE g.map = %s AND c.x IS NOT NULL""",
                (map_name,),
            )
            casts = cur.fetchall()
            cz_rows = []
            if casts:
                cz = nearest_names(np.array([(r[1], r[2]) for r in casts], dtype=float), pts, names)
                cz_rows = [(r[0], cz[i]) for i, r in enumerate(casts)]
            with cur.copy("COPY tmp_kz (id, kz, vz) FROM STDIN") as cp:
                for row in kz_rows:
                    cp.write_row(row)
            with cur.copy("COPY tmp_cz (id, z) FROM STDIN") as cp:
                for row in cz_rows:
                    cp.write_row(row)
            n_kills += len(kz_rows)
            n_casts += len(cz_rows)
        cur.execute("CREATE INDEX ON tmp_kz (id)")
        cur.execute("CREATE INDEX ON tmp_cz (id)")
        cur.execute("ANALYZE tmp_kz")
        cur.execute("ANALYZE tmp_cz")
        cur.execute("UPDATE kill k SET killer_zone = t.kz, victim_zone = t.vz FROM tmp_kz t WHERE k.id = t.id")
        cur.execute("UPDATE ability_cast c SET zone = t.z FROM tmp_cz t WHERE c.id = t.id")
    return {"kills": n_kills, "casts": n_casts}
