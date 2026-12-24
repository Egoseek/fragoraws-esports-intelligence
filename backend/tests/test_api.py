"""API contract tests over the real local database (skipped when it is not reachable).

They check status codes and response models, plus invariants that must hold for any data:
rates within [0, 1], successes never above the sample, significance flags only with n >= 20,
round and kill counts that agree across endpoints, and scope filters that partition the data.
No ids are hard-coded: each test discovers its subjects through the list endpoints.
"""
import json

import pytest

pytest.importorskip("httpx")
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

API = "/api/v1"


@pytest.fixture(scope="module")
def client():
    from sqlalchemy import text

    from app.db import SessionLocal

    s = SessionLocal()
    try:
        if not s.execute(text("SELECT 1 FROM game LIMIT 1")).first():
            pytest.skip("database is empty: run the pipeline first")
    except Exception:
        pytest.skip("local database not reachable")
    finally:
        s.close()
    with TestClient(app) as c:
        yield c


def get(client, path, **params):
    r = client.get(API + path, params=params)
    assert r.status_code == 200, f"{path}: {r.status_code} {r.text[:300]}"
    return r.json()


def check_metric(m, name=""):
    assert 0 <= m["successes"] <= m["n"], name
    if m["n"]:
        assert m["rate"] == pytest.approx(m["successes"] / m["n"], abs=1e-4), name
    else:
        assert m["rate"] is None, name


@pytest.fixture(scope="module")
def teams(client):
    rows = get(client, "/teams", min_maps=10)
    assert len(rows) >= 2
    return sorted(rows, key=lambda t: -t["maps"])


@pytest.fixture(scope="module")
def series(client, teams):
    page = get(client, "/matches", team=teams[0]["team_id"], limit=5)
    assert page["items"]
    return page["items"][0]


# ───────────────────────── meta ─────────────────────────
def test_health_status_filters(client):
    assert client.get("/health").status_code == 200
    st = get(client, "/status")
    assert st["counts"]["series"] > 0 and st["counts"]["game"] > 0
    f = get(client, "/filters")
    assert f["teams"] and f["maps"] and f["players"]


def test_scope_circuits_partition_the_data(client):
    """Every series is VCT or Game Changers, so the two circuit scopes add up to 'all'."""
    k_all = get(client, "/overview")["kpis"]
    k_vct = get(client, "/overview", circuit="vct")["kpis"]
    k_gc = get(client, "/overview", circuit="gc")["kpis"]
    for key in ("series", "games", "rounds", "kills"):
        assert k_vct[key] + k_gc[key] == k_all[key], key


def test_date_scope_narrows(client):
    k_all = get(client, "/overview")["kpis"]
    k_2025 = get(client, "/overview", date_from="2025-01-01", date_to="2025-12-31")["kpis"]
    assert 0 < k_2025["series"] < k_all["series"]


# ───────────────────────── teams ─────────────────────────
def test_team_profile_metrics_and_flags(client, teams):
    p = get(client, f"/teams/{teams[0]['team_id']}")
    for name, m in p["round_metrics"].items():
        check_metric(m, name)
    for flag in p["strengths_weaknesses"]:
        assert flag["n"] >= 20
        assert (flag["delta"] > 0) == (flag["verdict"] == "strength")


def test_team_compare(client, teams):
    a, b = teams[0]["team_id"], teams[1]["team_id"]
    d = get(client, "/teams/compare", a=a, b=b)
    assert [t["team_id"] for t in d["teams"]] == [a, b]
    for t in d["teams"]:
        for name, m in t["round_metrics"].items():
            check_metric(m, name)


def test_unknown_ids_return_404(client):
    for path in ("/teams/no-such-team", "/players/no-such-player", "/games/no-such-game",
                 "/matches/no-such-series", "/operator/players/no-such-player", "/reports/999999999"):
        r = client.get(API + path)
        assert r.status_code == 404, path
        assert "detail" in r.json()


def test_invalid_parameters_return_422(client):
    for path, params in (("/overview", {"circuit": "nope"}), ("/players", {"sort": "nope"}),
                         ("/matches", {"limit": 0}), ("/utility", {"side": "middle"})):
        r = client.get(API + path, params=params)
        assert r.status_code == 422, (path, params)
        json.dumps(r.json())  # the error body is plain JSON


# ───────────────────────── players ─────────────────────────
def test_player_leaderboard_and_profile(client):
    board = get(client, "/players", sort="adr", min_rounds=200, limit=20)
    adrs = [p["adr"] for p in board]
    assert adrs == sorted(adrs, reverse=True)
    assert all(p["rounds"] >= 200 for p in board)
    prof = get(client, f"/players/{board[0]['player_id']}")
    t = prof["totals"]
    assert t["kills"] == sum(a["kills"] for a in prof["agents"])
    assert 0 <= t["kast"] <= 1 and 0 <= t["hs_kill_pct"] <= 1
    # Tendencies require at least 100 rounds and use a ±15% band.
    for td in prof["tendencies"]:
        assert td["n_rounds"] >= 100
        if td["direction"] == "similar":
            assert abs(td["relative_diff"]) < 0.15 + 1e-3


def test_player_clutch_metrics_and_scope_partition(client):
    board = get(client, "/players", min_rounds=20, limit=1)
    player_id = board[0]["player_id"]
    profiles = {
        circuit: get(client, f"/players/{player_id}", **({} if circuit == "all" else {"circuit": circuit}))
        for circuit in ("all", "vct", "gc")
    }

    for profile in profiles.values():
        clutch = profile["clutch"]
        assert len(clutch) == 5
        assert [row["opponents"] for row in clutch] == [1, 2, 3, 4, 5]
        assert sum(row["player"]["n"] for row in clutch) <= profile["totals"]["rounds"]
        for row in clutch:
            check_metric(row["player"], f"player 1v{row['opponents']}")
            check_metric(row["league"], f"league 1v{row['opponents']}")
            assert row["player"]["n"] <= row["league"]["n"]
            assert row["player"]["successes"] <= row["league"]["successes"]
            if row["player"]["n"] < 20:
                assert row["verdict"] == "insufficient"

    for all_row, vct_row, gc_row in zip(
        profiles["all"]["clutch"], profiles["vct"]["clutch"], profiles["gc"]["clutch"], strict=True,
    ):
        for metric in ("player", "league"):
            assert vct_row[metric]["n"] + gc_row[metric]["n"] == all_row[metric]["n"]
            assert vct_row[metric]["successes"] + gc_row[metric]["successes"] == all_row[metric]["successes"]


def test_player_clutch_empty_scope(client):
    board = get(client, "/players", min_rounds=20, limit=1)
    profile = get(client, f"/players/{board[0]['player_id']}", map="__no_such_map__")
    assert len(profile["clutch"]) == 5
    for row in profile["clutch"]:
        assert row["player"]["n"] == 0
        assert row["player"]["rate"] is None


# ───────────────────────── matches ─────────────────────────
def test_series_and_game_detail_agree(client, series):
    s = get(client, f"/matches/{series['id']}")
    game_id = next(m["game_id"] for m in s["maps"] if m["valid"])
    g = get(client, f"/games/{game_id}")
    assert len(g["rounds"]) == g["rounds_played"] == sum(t["score"] for t in g["teams"])
    # Each team's kills in the box score match the kill feed.
    for team in g["teams"]:
        feed = sum(1 for k in g["kills"] if k["killer_team_id"] == team["team_id"])
        box = sum(p["kills"] for p in g["players"] if p["team_id"] == team["team_id"])
        assert feed == box == team["kills"]
    # At most one first kill per round.
    firsts = [k["round_number"] for k in g["kills"] if k["is_first_kill"]]
    assert len(firsts) == len(set(firsts))


def test_match_paging(client, teams):
    first = get(client, "/matches", team=teams[0]["team_id"], limit=2, offset=0)
    second = get(client, "/matches", team=teams[0]["team_id"], limit=2, offset=2)
    assert first["total"] == second["total"] >= len(first["items"])
    assert not {m["id"] for m in first["items"]} & {m["id"] for m in second["items"]}


# ───────────────────────── maps, utility, operator ─────────────────────────
def test_maps(client):
    pool = get(client, "/maps")
    assert pool
    name = pool[0]["map"]
    d = get(client, f"/maps/{name}")
    assert d["summary"]["games"] == pool[0]["games"]
    geo = get(client, f"/maps/{name}/geometry")
    assert geo["map"] == name


def test_utility(client, teams):
    u = get(client, "/utility", team=teams[0]["team_id"])
    assert u["abilities"]
    for a in u["abilities"]:
        assert a["buy"] + a["live"] + a["post_plant"] + a["between"] == a["casts"]
    name = get(client, "/maps")[0]["map"]
    pos = get(client, "/utility/positions", map_name=name, team=teams[0]["team_id"])
    assert pos["count"] <= pos["total"]


def test_operator(client):
    board = get(client, "/operator")
    assert all(p["op_rounds"] >= board["min_op_rounds"] for p in board["players"])
    if board["players"]:
        prof = get(client, f"/operator/players/{board['players'][0]['player_id']}")
        s = prof["summary"]
        assert s["op_rounds"] <= s["rounds"]
    name = get(client, "/maps")[0]["map"]
    assert isinstance(get(client, "/operator/kills", map_name=name), list)


# ───────────────────────── assistant + reports (template mode, no network) ─────────────────────────
def _sse_events(response) -> list[tuple[str, dict | None]]:
    events, name = [], None
    for line in response.iter_lines():
        if line.startswith("event:"):
            name = line.split(":", 1)[1].strip()
        elif line.startswith("data:") and name:
            raw = line.split(":", 1)[1].strip()
            events.append((name, json.loads(raw) if raw else None))
            name = None
    return events


def test_assistant_template_report_round_trip(client, teams):
    assert get(client, "/assistant/status")["model"]
    body = {"kind": "team", "team_id": teams[0]["team_id"], "mode": "template"}
    with client.stream("POST", API + "/assistant/run", json=body) as r:
        assert r.status_code == 200
        events = _sse_events(r)
    names = [e for e, _ in events]
    assert "report" in names and names[-1] == "done", names
    result = next(d for e, d in events if e == "report")
    g = result["grounding"]
    assert result["source"] == "template"
    assert g["figures_checked"] > 0 and g["figures_matched"] == g["figures_checked"]

    created = client.post(API + "/reports", json={
        "title": result["report"]["title"], "kind": result["kind"], "subject_id": result["subject_id"],
        "params": result["params"], "report": result["report"], "grounding": g,
        "source": result["source"], "model": result["model"], "scope_text": result["scope_text"]})
    assert created.status_code == 201, created.text[:300]
    rid = created.json()["id"]
    try:
        assert any(x["id"] == rid for x in get(client, "/reports"))
        md = client.get(f"{API}/reports/{rid}/markdown")
        assert md.status_code == 200 and "attachment" in md.headers["content-disposition"]
        assert "_Grounding check:" in md.text
    finally:
        assert client.delete(f"{API}/reports/{rid}").status_code == 204
    assert client.get(f"{API}/reports/{rid}").status_code == 404


def test_assistant_rejects_bad_requests(client, teams):
    t = teams[0]["team_id"]
    for body in ({"kind": "compare", "team_id": t, "mode": "template"},           # missing team_b_id
                 {"kind": "compare", "team_id": t, "team_b_id": t, "mode": "template"},  # same team twice
                 {"kind": "team", "mode": "template"},                              # missing team_id
                 {"kind": "team", "team_id": t, "mode": "template", "extra": 1}):   # unknown field
        assert client.post(API + "/assistant/run", json=body).status_code == 422, body
