"""Markdown export rules, using invented Match Prep values and no database."""
import re
from copy import deepcopy
from datetime import datetime

from app.services.prep_export import plan_markdown


def _matchup(title, lean, us_verdict="above", them_verdict="below", read="Review the rounds."):
    return {
        "title": title,
        "lean": lean,
        "read": read if lean in ("us", "them", "clash") else None,
        "us": {"rate": 0.5432, "n": 497, "league": 0.5, "verdict": us_verdict},
        "them": {"rate": 0.4821, "n": 501, "league": 0.5, "verdict": them_verdict},
    }


def _plan():
    matchups = [
        _matchup("Alpha opening", "us"),
        _matchup("Both teams struggle", "clash", "below", "below"),
        *[_matchup(f"Even habit {i}", "even") for i in range(1, 8)],
        _matchup("Not enough rounds", "unknown"),
    ]
    return {
        "us": {
            "name": "Alpha",
            "maps": 5,
            "maps_won": 3,
            "last_played": datetime(2025, 8, 31, 12, 0),
        },
        "them": {
            "name": "Beta",
            "maps": 4,
            "maps_won": 2,
            "last_played": "2025-08-29T10:30:00",
            "lineup": [
                {"name": "Player One", "rounds": 150, "adr": 130.25, "kd": 1.234, "tags": ["opener", "operator"]},
                {"name": "Player Two", "rounds": 120, "adr": 98.76, "kd": 0.98, "tags": []},
            ],
        },
        "matchups": matchups,
        "maps": [
            {
                "map": "ascent",
                "in_rotation": True,
                "edge": "us",
                "us": {"maps": 3, "maps_won": 2, "round_win_rate": 0.5432, "rounds_played": 150},
                "them": {"maps": 2, "maps_won": 1, "round_win_rate": 0.48, "rounds_played": 100},
            },
            {
                "map": "breeze",
                "in_rotation": True,
                "edge": "unknown",
                "us": {"maps": 2, "maps_won": 1, "round_win_rate": 0.51, "rounds_played": 80},
                "them": None,
            },
            {
                "map": "bind",
                "in_rotation": False,
                "edge": "even",
                "us": {"maps": 1, "maps_won": 1, "round_win_rate": 0.55, "rounds_played": 60},
                "them": {"maps": 1, "maps_won": 0, "round_win_rate": 0.45, "rounds_played": 60},
            },
        ],
    }


def test_habits_show_two_featured_matchups_and_group_even_and_unknown():
    text = plan_markdown(_plan(), "all circuits, valid games only")
    assert text.count("- **") == 2
    assert text.count("- Hypothesis:") == 2
    assert "No clear edge: " + ", ".join(f"Even habit {i}" for i in range(1, 8)) + "." in text
    assert "Too few rounds to judge: Not enough rounds." in text
    assert "helps Alpha" in text and "both below average" in text


def test_percentages_use_one_decimal_and_round_counts():
    text = plan_markdown(_plan(), "all circuits")
    assert "54.3% of 497 rounds" in text


def test_matchup_with_zero_rounds_and_missing_rate_has_no_none():
    plan = _plan()
    plan["matchups"][0]["us"].update(n=0, rate=None)
    text = plan_markdown(plan, "all circuits")
    assert "- Alpha: no rounds (circuit average 50.0%)" in text
    assert "None" not in text


def test_maps_out_of_rotation_are_omitted():
    text = plan_markdown(_plan(), "all circuits")
    assert "Ascent" in text and "Breeze" in text
    assert "Bind" not in text


def test_map_played_by_only_one_team_and_unknown_edge_are_explained():
    text = plan_markdown(_plan(), "all circuits")
    assert "not played" in text
    assert "too few maps" in text


def test_player_tags_are_labeled_and_empty_tags_are_omitted():
    text = plan_markdown(_plan(), "all circuits")
    assert "(most first kills, main Operator)" in text
    assert "Player Two: 120 rounds, 98.8 ADR, 0.98 K/D" in text
    assert "()" not in text


def test_table_cells_escape_pipe_without_changing_the_four_column_shape():
    plan = _plan()
    plan["us"]["name"] = "A|B_c"
    text = plan_markdown(plan, "all circuits")
    table_lines = [line for line in text.splitlines() if line.startswith("|")]
    assert table_lines
    assert all(len(re.findall(r"(?<!\\)\|", line)) == 5 for line in table_lines)
    assert "A\\|B\\_c" in text


def test_default_origin_is_the_licensed_data_notice():
    last_line = plan_markdown(_plan(), "all circuits").splitlines()[-1]
    assert last_line.startswith("_Match plan from Fragora WS")
    assert "licensed GRID data" in last_line


def test_sample_origin_does_not_name_grid():
    last_line = plan_markdown(_plan(), "all circuits", sample=True).splitlines()[-1]
    assert "Fictional sample" in last_line
    assert "GRID" not in last_line


def test_filters_are_italicized_and_escaped():
    text = plan_markdown(_plan(), "all circuits, valid games only")
    assert "_Filters: all circuits, valid games only._" in text


def test_no_maps_and_no_player_rounds_are_written_without_none():
    plan = _plan()
    plan["us"].update(maps=0, maps_won=0, last_played=None)
    plan["them"]["lineup"][0].update(rounds=0, adr=None, kd=None)
    text = plan_markdown(plan, "all circuits")
    assert "Alpha: no maps in this selection" in text
    assert "Player One: no rounds" in text
    assert "None" not in text and "nan" not in text


def test_missing_values_drop_their_phrases_and_non_finite_numbers():
    plan = _plan()
    plan["matchups"][0]["us"]["league"] = None
    plan["matchups"] = plan["matchups"][:1]
    plan["them"]["lineup"][0].update(adr=float("nan"), kd=float("inf"))
    text = plan_markdown(plan, "all circuits")
    assert "Alpha: 54.3% of 497 rounds (circuit average" not in text
    assert "Player One: 150 rounds (most first kills, main Operator)" in text
    assert "nan" not in text and "inf" not in text


def test_dates_accept_datetime_and_iso_string_and_plan_is_unchanged():
    plan = _plan()
    original = deepcopy(plan)
    text = plan_markdown(plan, "all circuits")
    assert "last match 2025-08-31" in text
    assert "last match 2025-08-29" in text
    assert plan == original


def test_empty_habits_maps_and_lineup_leave_out_their_sections():
    plan = _plan()
    plan.update(matchups=[], maps=[])
    plan["them"]["lineup"] = []
    text = plan_markdown(plan, "")
    assert "## Where the habits meet" not in text
    assert "## Maps" not in text
    assert "## Players of Beta" not in text
    assert "_Filters:" not in text
    assert text.endswith("_\n")


def test_names_and_reads_escape_markdown_characters():
    plan = _plan()
    plan["us"]["name"] = "Alpha_*`"
    plan["matchups"][0]["title"] = "Alpha_*` opening"
    plan["matchups"][0]["read"] = "Review Alpha_*` rounds."
    plan["them"]["lineup"][0]["name"] = "Player_*`"
    text = plan_markdown(plan, "event_*` selection")
    assert r"Alpha\_\*\`" in text
    assert r"**Alpha\_\*\` opening**" in text
    assert r"Review Alpha\_\*\` rounds." in text
    assert r"Player\_\*\`" in text
    assert r"event\_\*\` selection" in text


def _map(name, edge, us, them):
    sides = [side and dict(zip(("maps", "maps_won", "round_win_rate", "rounds_played"), side, strict=True))
             for side in (us, them)]
    return {"map": name, "in_rotation": True, "edge": edge, "us": sides[0], "them": sides[1]}


def test_whole_text_of_a_small_plan():
    plan = _plan()
    clash = _matchup("Pistol rounds", "clash", "below", "below", read="Compare the pistol rounds of both teams.")
    clash["us"].update(rate=0.41, n=300)
    clash["them"].update(rate=0.437, n=320)
    plan["matchups"] = [
        _matchup("Alpha attack against Beta defence", "us", read="Alpha can take space early."),
        clash,
        _matchup("Eco rounds", "even"),
        _matchup("Retakes", "unknown"),
    ]
    plan["maps"] = [
        _map("ascent", "us", (5, 4, 0.561, 110), (5, 2, 0.475, 120)),
        _map("bind", "them", (4, 1, 0.444, 90), (4, 3, 0.556, 90)),
        _map("haven", "even", (4, 2, 0.505, 95), (3, 2, 0.512, 82)),
        _map("breeze", "unknown", (2, 1, 0.51, 49), None),
    ]
    plan["them"]["lineup"] = [
        {"name": "Player One", "rounds": 150, "adr": 141.26, "kd": 1.234, "tags": ["opener", "operator"]},
        {"name": "Player Two", "rounds": 120, "adr": 98.76, "kd": 0.98, "tags": []},
    ]
    expected = [
        "# Match plan: Alpha against Beta",
        "",
        "_Alpha: won 3 of 5 maps, last match 2025-08-31. Beta: won 2 of 4 maps, last match 2025-08-29._",
        "",
        "_Filters: all circuits, valid games only._",
        "",
        "## Where the habits meet",
        "",
        "- **Alpha attack against Beta defence** (helps Alpha)",
        "  - Alpha: 54.3% of 497 rounds (circuit average 50.0%)",
        "  - Beta: 48.2% of 501 rounds (circuit average 50.0%)",
        "  - Hypothesis: Alpha can take space early.",
        "- **Pistol rounds** (both below average)",
        "  - Alpha: 41.0% of 300 rounds (circuit average 50.0%)",
        "  - Beta: 43.7% of 320 rounds (circuit average 50.0%)",
        "  - Hypothesis: Compare the pistol rounds of both teams.",
        "",
        "No clear edge: Eco rounds.",
        "",
        "Too few rounds to judge: Retakes.",
        "",
        "## Maps",
        "",
        "| Map | Alpha | Beta | Read |",
        "|---|---|---|---|",
        "| Ascent | 4–1 maps, 56.1% of 110 rounds | 2–3 maps, 47.5% of 120 rounds | Alpha stronger |",
        "| Bind | 1–3 maps, 44.4% of 90 rounds | 3–1 maps, 55.6% of 90 rounds | Beta stronger |",
        "| Haven | 2–2 maps, 50.5% of 95 rounds | 2–1 maps, 51.2% of 82 rounds | no clear difference |",
        "| Breeze | 1–1 maps, 51.0% of 49 rounds | not played | too few maps |",
        "",
        "## Players of Beta",
        "",
        "- Player One: 150 rounds, 141.3 ADR, 1.23 K/D (most first kills, main Operator)",
        "- Player Two: 120 rounds, 98.8 ADR, 0.98 K/D",
        "",
        "_Match plan from Fragora WS. Rates are observations, reads are hypotheses to check on video. "
        "Made from licensed GRID data: do not publish._",
        "",
    ]
    assert plan_markdown(plan, "all circuits, valid games only").split("\n") == expected
