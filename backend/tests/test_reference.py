import numpy as np

from pipeline.derive import callout_site_labels, default_site_labels, kmeans
from pipeline.feed import iso_duration_ms
from pipeline.reference import buy_type, circuit_for_event, primary_weapon


def test_buy_type_thresholds():
    assert buy_type(25_000, 1) == "pistol"
    assert buy_type(25_000, 13) == "pistol"
    assert buy_type(4_999, 2) == "eco"
    assert buy_type(5_000, 2) == "semi-eco"
    assert buy_type(15_000, 2) == "semi-buy"
    assert buy_type(20_000, 2) == "full-buy"
    assert buy_type(None, 5) is None


def test_primary_weapon():
    assert primary_weapon(["melee", "classic", "operator"]) == "operator"
    assert primary_weapon(["classic", "sheriff"]) == "sheriff"
    assert primary_weapon(["melee"]) is None


def test_circuit():
    assert circuit_for_event("Game Changers NA - Split 2 2026") == "gc"
    assert circuit_for_event("VCT Americas - Stage 1 2025") == "vct"
    assert circuit_for_event("VALORANT Masters - Masters Toronto") == "vct"


def test_iso_duration():
    assert iso_duration_ms("PT1H9M52.439S") == 4_192_439
    assert iso_duration_ms("PT21S") == 21_000
    assert iso_duration_ms(None) is None
    assert iso_duration_ms("garbage") is None


def test_kmeans_recovers_clusters():
    rng = np.random.default_rng(0)
    a = rng.normal((0, 0), 50, (40, 2))
    b = rng.normal((5000, 5000), 50, (40, 2))
    centroids, labels = kmeans(np.vstack([a, b]), 2)
    assert sorted(np.round(centroids[:, 0], -2)) == [0, 5000]
    assert len(set(labels[:40])) == 1 and len(set(labels[40:])) == 1
    names, source = default_site_labels("x", centroids)
    assert sorted(names) == ["S1", "S2"] and source == "positional"


# Synthetic callouts (invented coordinates).
CALLOUTS = {"m": [("A", "Site", 0.0, 0.0), ("B", "Site", 5000.0, 5000.0), ("Mid", "Courtyard", 2500.0, 2500.0)]}


def test_callout_site_labels_one_to_one():
    label = callout_site_labels(CALLOUTS)
    names, source = label("m", np.array([[4900.0, 5100.0], [100.0, -50.0]]))
    assert names == ["B", "A"] and source == "callout"


def test_callout_site_labels_falls_back_when_far_or_ambiguous():
    label = callout_site_labels(CALLOUTS)
    # Too far from any site callout -> positional labels.
    names, source = label("m", np.array([[0.0, 0.0], [20000.0, 20000.0]]))
    assert source == "positional" and sorted(names) == ["S1", "S2"]
    # Both clusters nearest to the same site callout -> not one-to-one -> positional.
    names, source = label("m", np.array([[0.0, 100.0], [100.0, 0.0]]))
    assert source == "positional"
    # Unknown map -> positional.
    assert label("other", np.array([[0.0, 0.0], [1.0, 1.0]]))[1] == "positional"
