"""Small rules that decide what a coach reads. No database: all values are invented."""
import re
from pathlib import Path

import numpy as np
import pytest

from app.assistant.tools import readable
from app.services.matches import counts_a_replay
from app.services.overview import _insights
from app.services.prep import CLASH_READS, MATCHUPS, READS, TITLES, lean
from app.services.rounds import METRIC_LABELS
from app.services.tendencies import COLUMNS, compare_with_role
from pipeline.derive import MAX_ZONE_DISTANCE, nearest_names


def _maps(first_kills: list[int], rounds: int = 20) -> list[dict]:
    return [{**dict.fromkeys(COLUMNS, 0), "rounds": rounds, "first_kills": k, "opening_duels": k} for k in first_kills]


PEERS = {**dict.fromkeys(COLUMNS, 0), "rounds": 10_000, "first_kills": 1_000, "opening_duels": 2_000}


@pytest.mark.parametrize(("first_kills", "direction"), [
    ([4, 4, 5, 4, 4, 5], "higher"),    # about twice the role average on every map
    ([0, 1, 0, 0, 1, 0], "lower"),
    ([2, 2, 2, 2, 2, 2], "similar"),   # exactly the average
    ([0, 0, 0, 0, 0, 15], "unclear"),  # 25% above the average, but from one map
])
def test_tendency_needs_a_gap_and_a_clear_interval(first_kills, direction):
    row = next(t for t in compare_with_role(_maps(first_kills), PEERS, "Duelist") if t["metric"] == "fkpr")
    assert row["direction"] == direction
    assert row["n"] == 120 and row["unit"] == "rounds" and row["peer_value"] == 0.1


def test_tendencies_need_100_rounds():
    assert compare_with_role(_maps([4, 4, 5, 4]), PEERS, "Duelist") == []
    assert compare_with_role(_maps([4] * 6), None, "Duelist") == []


@pytest.mark.parametrize(("ours", "theirs", "points_to"), [
    ("above", "below", "us"), ("above", "inconclusive", "us"), ("inconclusive", "below", "us"),
    ("below", "above", "them"), ("inconclusive", "above", "them"),
    ("above", "above", "clash"), ("below", "below", "clash"),
    ("inconclusive", "inconclusive", "even"),
    # A sample that is too small says nothing, also not "average".
    ("insufficient", "above", "unknown"), ("insufficient", "inconclusive", "unknown"),
    ("insufficient", "insufficient", "unknown"),
])
def test_lean(ours, theirs, points_to):
    assert lean(ours, theirs) == points_to


def test_every_matchup_has_a_title_and_a_read_for_both_sides():
    keys = [m[0] for m in MATCHUPS]
    assert set(keys) == set(TITLES) == set(READS)
    assert all(m in METRIC_LABELS for _, *pair in MATCHUPS for m in pair)
    for ours, theirs in READS.values():
        assert "{us}" in ours + theirs or "{them}" in ours + theirs
    assert set(CLASH_READS) == {"above", "below"}


@pytest.mark.parametrize(("a", "b", "valid", "expected"), [
    (13, 11, True, False), (5, 13, True, False), (14, 12, True, False), (18, 16, True, False),
    (14, 3, True, True), (13, 12, True, True), (15, 12, True, True),
    (7, 2, False, False), (None, None, True, False),
])
def test_scores_with_a_replayed_round(a, b, valid, expected):
    assert counts_a_replay(a, b, valid) is expected


def test_far_away_positions_get_no_zone():
    anchors, names = np.array([[0.0, 0.0], [10_000.0, 0.0]]), ["A Main", "B Main"]
    points = np.array([[100.0, 50.0], [9_000.0, 0.0], [50_000.0, 0.0], [np.nan, np.nan]])
    assert nearest_names(points, anchors, names) == ["A Main", "B Main", None, None]
    assert 2_500 < MAX_ZONE_DISTANCE < 40_000


def _map(name, games, rate, rounds=1_000):
    return {"map": name, "games": games, "rounds": rounds, "atk_round_win_rate": rate}


def _agent(name, picks, wins):
    return {"name": name, "picks": picks, "wins": wins, "pick_rate": picks / 1_000, "win_rate": wins / picks}


def test_overview_insights_do_not_claim_a_winner_without_a_contest():
    agents = [_agent("Omen", 500, 260), _agent("Jett", 400, 190), _agent("Sova", 300, 200), _agent("Sage", 40, 39)]
    kpis = {"games": 500}
    titles = [i["title"] for i in _insights(kpis, [_map("haven", 200, 0.6), _map("lotus", 180, 0.5), _map("bind", 90, 0.49)],
                                            agents, [], 1_000, {})]
    assert titles == ["Haven is the most played map", "Haven is the most attack-sided map", "Omen is the most picked agent",
                      "Sova has the best map win rate among common picks"]  # Sage is not a common pick
    one_map = [i["title"] for i in _insights(kpis, [_map("haven", 200, 0.6)], agents[:2], [], 1_000, {})]
    assert one_map == ["Omen is the most picked agent"]


def test_feed_names_are_readable():
    assert readable("recon-bolt") == "Recon Bolt" and readable("haven") == "Haven" and readable(None) is None


def test_metric_names_match_the_website():
    source = (Path(__file__).parents[2] / "frontend/src/lib/metrics.ts").read_text(encoding="utf-8")
    block = source[source.index("ROUND_METRICS"):source.index("export const METRIC_LABEL:")]
    assert dict(re.findall(r'key: "(\w+)", label: "([^"]+)"', block)) == METRIC_LABELS


def test_template_texts_use_labels_that_exist():
    from app.assistant import template
    from app.services.rounds import METRIC_LABELS
    from app.services.tendencies import METRICS

    metrics, tendencies = set(METRIC_LABELS.values()), {m.label for m in METRICS.values()}
    for texts in (template.WEAKNESS_READS, template.STRENGTH_READS, template.FOCUS):
        assert set(texts) <= metrics
    assert {label for label, _ in template.TENDENCY_READS} <= tendencies
