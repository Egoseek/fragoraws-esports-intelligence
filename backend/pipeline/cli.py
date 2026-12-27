"""Pipeline command line.

    python -m pipeline ingest                 # meta + every series (parallel)
    python -m pipeline ingest --series 2748746 2972877
    python -m pipeline derive                 # bomb-site clustering + callout zones
    python -m pipeline callouts               # fetch public callouts, then derive
    python -m pipeline sample                 # fictional matches for an empty database, no GRID data needed
    python -m pipeline demo                   # everything the database of the public demo needs
    python -m pipeline status
"""
from __future__ import annotations

import argparse
import csv
import os
import sys
import time
import traceback
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

import psycopg

from app.config import get_settings


def _extract_job(args: tuple[str, str, str | None, int]) -> tuple[str, dict | None, str | None, float]:
    """Worker entry point (top-level so it pickles on Windows)."""
    from pipeline.extract import extract_series

    series_id, feed, supp, window = args
    t0 = time.perf_counter()
    try:
        rows = extract_series(Path(feed), Path(supp) if supp else None, trade_window_ms=window)
        return series_id, rows, None, time.perf_counter() - t0
    except Exception:  # noqa: BLE001 - report per-series failures, keep going
        return series_id, None, traceback.format_exc(limit=4), time.perf_counter() - t0


def _series_index(data_dir: Path) -> list[dict]:
    with open(data_dir / "val" / "series.csv", newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def _refuses(kind: str, reason: str) -> bool:
    """True, with a message, if the database holds this kind of data: real and sample rows are never mixed."""
    from pipeline.sample import stored_kinds

    try:
        with psycopg.connect(get_settings().psycopg_dsn) as conn:
            if kind not in stored_kinds(conn):
                return False
    except psycopg.errors.UndefinedTable:
        print("The database has no tables yet. Create them first: alembic upgrade head", file=sys.stderr)
        return True
    print(f"{reason} Nothing was changed.\nUse another database, or empty this one first: "
          "alembic downgrade base, then alembic upgrade head. That deletes everything in it.", file=sys.stderr)
    return True


def cmd_ingest(args: argparse.Namespace) -> int:
    from sqlalchemy import create_engine

    from pipeline.load import load_series
    from pipeline.meta import load_meta

    settings = get_settings()
    data_dir = settings.stl_data_dir
    if not (data_dir / "val" / "series.csv").exists():
        print(f"GRID data not found at {data_dir}. Set STL_DATA_DIR or run scripts/fetch_grid_data.py.\n"
              "Without the data: python -m pipeline sample fills an empty database with fictional matches.",
              file=sys.stderr)
        return 2
    if _refuses("sample", "This database holds the fictional sample."):
        return 2

    engine = create_engine(settings.database_url)
    with engine.begin() as conn:
        print("meta:", load_meta(conn, data_dir))
    engine.dispose()

    index = _series_index(data_dir)
    if args.series:
        wanted = set(args.series)
        index = [s for s in index if s["series_id"] in wanted]
    if args.limit:
        index = index[: args.limit]

    jobs = []
    for s in index:
        supp = data_dir / s["ability_supplement"] if s["ability_supplement"] else None
        jobs.append((s["series_id"], str(data_dir / s["file"]), str(supp) if supp and supp.exists() else None,
                     settings.trade_window_ms))

    ok = failed = 0
    totals: dict[str, int] = {}
    rolled_back: list[str] = []
    t0 = time.perf_counter()
    with psycopg.connect(settings.psycopg_dsn) as conn:
        with conn.cursor() as cur:
            # A run still marked 'running' here was interrupted.
            cur.execute("UPDATE ingest_run SET status = 'aborted' WHERE status = 'running'")
            cur.execute("INSERT INTO ingest_run (status, series_ok, series_failed) VALUES ('running', 0, 0) RETURNING id")
            run_id = cur.fetchone()[0]
        conn.commit()
        workers = args.workers or max(1, (os.cpu_count() or 2) - 1)
        with ProcessPoolExecutor(max_workers=workers) as pool:
            futures = [pool.submit(_extract_job, j) for j in jobs]
            for i, fut in enumerate(as_completed(futures), 1):
                sid, rows, err, secs = fut.result()
                if err:
                    failed += 1
                    print(f"[{i}/{len(jobs)}] {sid} FAILED\n{err}", file=sys.stderr)
                    continue
                try:
                    with conn.transaction():
                        counts = load_series(conn, sid, rows)
                    ok += 1
                    for k, v in counts.items():
                        totals[k] = totals.get(k, 0) + v
                    if rows["series"]["rolled_back"]:
                        rolled_back.append(f'{sid}:{",".join(g[:8] for g in rows["series"]["rolled_back"])}')
                except Exception:  # noqa: BLE001
                    failed += 1
                    print(f"[{i}/{len(jobs)}] {sid} LOAD FAILED\n{traceback.format_exc(limit=4)}", file=sys.stderr)
                if i % 50 == 0 or i == len(jobs):
                    print(f"[{i}/{len(jobs)}] ok={ok} failed={failed} {time.perf_counter() - t0:.0f}s", flush=True)
        notes = f"rows={totals}; rolled_back={rolled_back}"
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE ingest_run SET finished_at=now(), series_ok=%s, series_failed=%s, status=%s, notes=%s "
                "WHERE id=%s",
                (ok, failed, "ok" if failed == 0 else "partial", notes, run_id),
            )
        conn.commit()
    print(f"done: ok={ok} failed={failed} in {time.perf_counter() - t0:.0f}s")
    print("rows:", totals)
    if rolled_back:
        print("rolled-back games dropped:", rolled_back)
    if not args.skip_derive:
        cmd_derive(args)
    return 0 if failed == 0 else 1


def cmd_derive(_args: argparse.Namespace) -> int:
    from pipeline.derive import derive_sites, derive_zones

    t0 = time.perf_counter()
    with psycopg.connect(get_settings().psycopg_dsn) as conn:
        sites = derive_sites(conn)
        print("sites:", sites)
        zones = derive_zones(conn)
        print("zones:", zones)
        with conn.cursor() as cur:
            # Recorded as a run so the API's response cache (keyed on runs) refreshes.
            cur.execute(
                "INSERT INTO ingest_run (status, series_ok, series_failed, finished_at, notes) "
                "VALUES ('derived', 0, 0, now(), %s)",
                (f"sites={sites}; zones={zones}",),
            )
    print(f"derive done in {time.perf_counter() - t0:.0f}s")
    return 0


def cmd_callouts(args: argparse.Namespace) -> int:
    from pipeline import callouts

    if _refuses("sample", "This database holds the fictional sample, and its maps have their own callouts."):
        return 2
    if not args.offline:
        print("downloading public map callouts from", callouts.URL)
        callouts.fetch()
    if not callouts.CACHE.exists():
        print(f"no callout file at {callouts.CACHE}; run without --offline first", file=sys.stderr)
        return 2
    with psycopg.connect(get_settings().psycopg_dsn) as conn:
        print("callouts:", callouts.load(conn))
    return 0 if args.skip_derive else cmd_derive(args)


def cmd_sample(args: argparse.Namespace) -> int:
    from pipeline.sample import write_sample

    if _refuses("real", "This database holds real matches. The fictional sample needs an empty database."):
        return 2
    settings = get_settings()
    t0 = time.perf_counter()
    print("rows:", write_sample(settings.database_url, args.seed, settings.trade_window_ms))
    print(f"fictional sample written in {time.perf_counter() - t0:.0f}s: teams, players, events and maps are invented")
    return 0


def cmd_demo(_args: argparse.Namespace) -> int:
    import app.demo  # noqa: F401  first, because it chooses the settings of the demo
    from pipeline.demo import prepare

    return prepare()


def cmd_status(_args: argparse.Namespace) -> int:
    with psycopg.connect(get_settings().psycopg_dsn) as conn, conn.cursor() as cur:
        for table in ("team", "player", "agent", "series", "game", "game_team", "game_player", "round",
                      "round_player", "kill", "ability_cast", "map_site"):
            cur.execute(f'SELECT count(*) FROM "{table}"')
            print(f"{table:14s} {cur.fetchone()[0]:>10,}")
        cur.execute("SELECT id, started_at, finished_at, series_ok, series_failed, status FROM ingest_run "
                    "ORDER BY id DESC LIMIT 3")
        for row in cur.fetchall():
            print("run", row)
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("ingest", help="load meta and parse series feeds into PostgreSQL")
    p.add_argument("--series", nargs="*", help="only these series ids")
    p.add_argument("--limit", type=int, help="only the first N series (for testing)")
    p.add_argument("--workers", type=int, help="worker processes (default: CPUs - 1)")
    p.add_argument("--skip-derive", action="store_true")
    p.set_defaults(func=cmd_ingest)
    sub.add_parser("derive", help="recompute derived tables (sites, zones)").set_defaults(func=cmd_derive)
    p = sub.add_parser("callouts", help="fetch public map callouts (valorant-api.com), load, re-derive")
    p.add_argument("--offline", action="store_true", help="reuse the cached .local/valorant_api_maps.json")
    p.add_argument("--skip-derive", action="store_true")
    p.set_defaults(func=cmd_callouts)
    p = sub.add_parser("sample", help="fill an empty database with fictional matches (no GRID data needed)")
    p.add_argument("--seed", type=int, default=7, help="another number gives other matches (default: 7)")
    p.set_defaults(func=cmd_sample)
    sub.add_parser("demo", help="prepare the database of the public demo (tables, fictional matches, example reports)"
                   ).set_defaults(func=cmd_demo)
    sub.add_parser("status", help="row counts and recent runs").set_defaults(func=cmd_status)
    args = ap.parse_args(argv)
    return args.func(args)
