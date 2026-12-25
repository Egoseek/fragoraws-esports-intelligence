"""Unit tests for clutch detection with invented roster ids, and a second calculation over the database."""
from collections import Counter

import pytest

from app.services.clutch import find_clutches, load_rounds

TEAM_A = {f"a{i}" for i in range(1, 6)}
TEAM_B = {f"b{i}" for i in range(1, 6)}


@pytest.mark.parametrize(("teams", "deaths", "winner", "expected"), [
    ({"A": TEAM_A, "B": TEAM_B}, ["a1", "b1", "a2", "b2", "a3"], "A", []),
    ({"A": TEAM_A, "B": TEAM_B}, ["b1", "b2", "b3", "a1", "a2", "a3", "a4"], "A",
     [("a5", 2, True)]),
    ({"A": TEAM_A, "B": TEAM_B}, ["b1", "b2", "b3", "a1", "a2", "a3", "a4"], "B",
     [("a5", 2, False)]),
    ({"A": TEAM_A, "B": TEAM_B}, ["b1", "b2", "a1", "a2", "a3", "a4", "b3", "b4", "b5"], "A",
     [("a5", 3, True), ("b5", 1, False)]),
    ({"A": TEAM_A, "B": TEAM_B}, ["a1", "a2", "a3", "a4", "a5"], "B", [("a5", 5, False)]),
    ({"A": TEAM_A, "B": TEAM_B}, ["b1", "b2", "b3", "a1", "a2", "a3", "b4", "b5", "a4"], "A",
     [("b5", 2, False)]),
    ({"A": TEAM_A, "B": TEAM_B}, ["a1", "a1", "a2", "a3"], "B", []),
    ({"A": TEAM_A, "B": TEAM_B}, ["x9", "a1", "a2", "a3"], "B", []),
    ({"A": TEAM_A, "B": TEAM_B}, ["b1", "b2", "b3", "a1", "a2", "a3", "a4", "a5"], "A",
     [("a5", 2, True)]),
    ({"A": {"a1", "a2", "a3", "a4"}, "B": TEAM_B}, ["a1", "a2", "a3"], "B", []),
    ({"A": TEAM_A, "B": TEAM_B}, ["a1", "a2", "a3", "a4"], None, []),
], ids=[
    "nobody-left-alone", "won-1v2", "lost-1v2", "both-teams-and-fixed-x", "lost-1v5",
    "no-opponents-left", "repeat-death", "off-roster-victim", "team-wins-after-player-dies",
    "incomplete-roster", "no-winner",
])
def test_find_clutches(teams, deaths, winner, expected):
    situations = find_clutches(teams, deaths, winner)
    assert [(s["player_id"], s["opponents"], s["won"]) for s in situations] == expected


# The same rule written as set operations instead of a replay, so a mistake in one of the two shows up.
# Numbering the kill feed gives every player the position of their first death. The fourth death of a team
# leaves its fifth player alone; the opponents who are alive then have not died yet, or die later.
SECOND_CALCULATION = """
WITH feed AS (
    SELECT k.game_id, k.round_number, k.victim_id,
           row_number() OVER (PARTITION BY k.game_id, k.round_number ORDER BY k.occurred_at, k.id) AS pos
    FROM kill k JOIN round r USING (game_id, round_number)
    WHERE k.t_ms <= r.decided_ms OR k.t_ms IS NULL OR r.decided_ms IS NULL
), first_death AS (
    SELECT game_id, round_number, victim_id AS player_id, min(pos) AS died FROM feed GROUP BY 1, 2, 3
), team AS MATERIALIZED (
    SELECT rp.game_id, rp.round_number, rp.team_id, r.winner_team_id,
           array_agg(d.died ORDER BY d.died) AS deaths, array_agg(rp.player_id ORDER BY d.died) AS players
    FROM round_player rp
    JOIN round r USING (game_id, round_number)
    JOIN game g ON g.id = rp.game_id
    LEFT JOIN first_death d USING (game_id, round_number, player_id)
    WHERE g.valid AND r.winner_team_id IS NOT NULL
    GROUP BY 1, 2, 3, 4 HAVING count(*) = 5
)
SELECT own.players[5], x.opponents, own.team_id = own.winner_team_id, count(*)
FROM team own
JOIN team opp USING (game_id, round_number)
CROSS JOIN LATERAL (
    SELECT count(*) AS opponents FROM unnest(opp.deaths) AS died WHERE died IS NULL OR died > own.deaths[4]) x
WHERE own.team_id <> opp.team_id AND own.deaths[4] IS NOT NULL AND x.opponents > 0
GROUP BY 1, 2, 3
"""


def test_every_player_matches_a_second_calculation():
    from sqlalchemy import text
    from sqlalchemy.exc import OperationalError

    from app.db import SessionLocal
    from app.scope import Scope

    with SessionLocal() as db:
        try:
            expected = {(p, x, won): n for p, x, won, n in db.execute(text(SECOND_CALCULATION))}
        except OperationalError:
            pytest.skip("local database not reachable")
        if not expected:
            pytest.skip("database is empty: run the pipeline first")
        found = Counter((s["player_id"], s["opponents"], s["won"])
                        for r in load_rounds(db, Scope())
                        for s in find_clutches(r["teams"], r["deaths"], r["winner_team_id"]))
    assert found == expected
