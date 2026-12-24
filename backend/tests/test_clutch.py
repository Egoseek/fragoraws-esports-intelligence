"""Unit tests for clutch detection, using only invented roster ids."""
import pytest

from app.services.clutch import find_clutches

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