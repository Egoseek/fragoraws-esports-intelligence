"""Reconcile the database against meta/games.csv and internal invariants.

    python -m pipeline.validate
Exits non-zero if any check fails, so it can run in CI or after every ingest. The fictional sample
has no games.csv of GRID to compare with, so only the invariants are checked there.
"""
from __future__ import annotations

import csv
import sys

import psycopg

from app.config import get_settings
from pipeline.sample import stored_kinds

CHECKS = {
    "every game has exactly 2 team rows":
        "SELECT count(*) FROM game g WHERE (SELECT count(*) FROM game_team gt WHERE gt.game_id = g.id) <> 2",
    "every round has 10 player rows (valid games)":
        """SELECT count(*) FROM round r JOIN game g ON g.id = r.game_id WHERE g.valid AND
           (SELECT count(*) FROM round_player rp WHERE rp.game_id = r.game_id AND rp.round_number = r.round_number) <> 10""",
    "kill events == GRID player kill totals per game":
        """SELECT count(*) FROM (SELECT gp.game_id, sum(gp.kills) AS k FROM game_player gp GROUP BY gp.game_id) a
           LEFT JOIN (SELECT game_id, count(*) AS k FROM kill GROUP BY game_id) b USING (game_id)
           WHERE a.k <> coalesce(b.k, 0)""",
    "rounds_played == score sum (valid games)":
        """SELECT count(*) FROM game g WHERE g.valid AND g.rounds_played <>
           (SELECT sum(score) FROM game_team gt WHERE gt.game_id = g.id)""",
    "atk + def rounds == rounds_played":
        """SELECT count(*) FROM game_team gt JOIN game g ON g.id = gt.game_id
           WHERE gt.atk_rounds_played + gt.def_rounds_played <> g.rounds_played""",
    "every defused or detonated spike was planted (valid games)":
        """SELECT count(*) FROM round r JOIN game g ON g.id = r.game_id
           WHERE g.valid AND NOT r.planted AND r.win_type IN ('bombDefused', 'bombExploded')""",
    "no plant after the round was won":
        "SELECT count(*) FROM round WHERE planted AND (decided_ms IS NULL OR plant_ms > decided_ms)",
    "every valid round has a winner":
        "SELECT count(*) FROM round r JOIN game g ON g.id = r.game_id WHERE g.valid AND r.winner_team_id IS NULL",
}


def main() -> int:
    s = get_settings()
    failures = 0
    with psycopg.connect(s.psycopg_dsn) as conn, conn.cursor() as cur:
        for name, sql in CHECKS.items():
            cur.execute(sql)
            bad = cur.fetchone()[0]
            failures += bad > 0
            print(f"{'OK  ' if bad == 0 else 'FAIL'} {name}" + (f"  ({bad} violations)" if bad else ""))

        if "sample" in stored_kinds(conn):
            print("skipped: comparison with meta/games.csv (this is the fictional sample)")
            return 1 if failures else 0
        with open(s.stl_data_dir / "meta" / "games.csv", newline="", encoding="utf-8") as f:
            meta = {r["game_id"]: r for r in csv.DictReader(f) if r["title"] == "val"}
        cur.execute("""SELECT g.id, g.winner_team_id, gt.team_id, gt.score, gt.won
                       FROM game g JOIN game_team gt ON gt.game_id = g.id""")
        score_mismatch, winner_mismatch, missing = 0, 0, set(meta)
        for gid, _winner, team, score, won in cur.fetchall():
            m = meta.get(gid)
            if not m:
                continue
            missing.discard(gid)
            expected = {m["team1_id"]: int(m["team1_score"]), m["team2_id"]: int(m["team2_score"])}
            if expected.get(team) != score:
                score_mismatch += 1
            if won and m["winner_team_id"] and team != m["winner_team_id"]:
                winner_mismatch += 1
        for name, bad in (("scores match meta/games.csv", score_mismatch),
                          ("winners match meta/games.csv", winner_mismatch),
                          ("every meta game ingested", len(missing))):
            failures += bad > 0
            print(f"{'OK  ' if bad == 0 else 'FAIL'} {name}" + (f"  ({bad} violations)" if bad else ""))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
