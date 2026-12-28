"""Render a Match Prep plan as a Markdown download."""
from __future__ import annotations

import math

TAG_LABELS = {
    "opener": "most first kills",
    "first_to_die": "first to die most often",
    "damage": "most damage",
    "operator": "main Operator",
}
EDGE_READS = {
    "us": "{us} stronger",
    "them": "{them} stronger",
    "even": "no clear difference",
    "unknown": "too few maps",
}
LICENSED_ORIGIN = "Made from licensed GRID data: do not publish."
SAMPLE_ORIGIN = "Fictional sample: all teams, players and results are invented."


def _escape(text: str) -> str:
    for char in "*_`":
        text = text.replace(char, f"\\{char}")
    return text


def _row(*cells: str) -> str:
    return "| " + " | ".join(_escape(cell).replace("|", "\\|") for cell in cells) + " |"


def _number(value: object) -> float | None:
    """A value that is missing or not finite counts as missing."""
    if value is None:
        return None
    number = float(value)
    return number if math.isfinite(number) else None


def _percent(value: object) -> str | None:
    number = _number(value)
    return None if number is None else f"{number * 100:.1f}%"


def _record(team: dict) -> str:
    name = _escape(team["name"])
    if not team["maps"]:
        return f"{name}: no maps in this selection"
    return f"{name}: won {team['maps_won']} of {team['maps']} maps, last match {str(team['last_played'])[:10]}"


def _matchup_side(name: str, side: dict) -> str:
    text = f"{_percent(side['rate'])} of {side['n']} rounds" if side["n"] else "no rounds"
    average = _percent(side["league"])
    if average:
        text += f" (circuit average {average})"
    return f"  - {name}: {text}"


def _matchup(matchup: dict, us: str, them: str) -> list[str]:
    """One listed matchup with its sub-points. `us` and `them` are the escaped names."""
    helped = {"us": us, "them": them}.get(matchup["lean"])
    # In a clash both teams have the same verdict: "above" or "below".
    note = f"helps {helped}" if helped else f"both {matchup['us']['verdict']} average"
    return [
        f"- **{_escape(matchup['title'])}** ({note})",
        _matchup_side(us, matchup["us"]),
        _matchup_side(them, matchup["them"]),
        f"  - Hypothesis: {_escape(matchup['read'])}",
    ]


def _map_side(side: dict | None) -> str:
    if not side:
        return "not played"
    record = f"{side['maps_won']}–{side['maps'] - side['maps_won']} maps"
    rate = _percent(side["round_win_rate"])
    return f"{record}, {rate} of {side['rounds_played']} rounds" if rate else f"{record}, no rounds"


def _player(player: dict) -> str:
    name = _escape(player["name"])
    if not player["rounds"]:
        return f"- {name}: no rounds"
    numbers = [f"{player['rounds']} rounds"]
    adr, kd = _number(player["adr"]), _number(player["kd"])
    if adr is not None:
        numbers.append(f"{adr:.1f} ADR")
    if kd is not None:
        numbers.append(f"{kd:.2f} K/D")
    labels = ", ".join(TAG_LABELS[tag] for tag in player["tags"])
    return f"- {name}: {', '.join(numbers)}" + (f" ({labels})" if labels else "")


def plan_markdown(plan: dict, filters: str, sample: bool = False) -> str:
    """Render the cached Match Prep result without changing it."""
    us, them = plan["us"], plan["them"]
    us_name, them_name = _escape(us["name"]), _escape(them["name"])
    blocks = [f"# Match plan: {us_name} against {them_name}", f"_{_record(us)}. {_record(them)}._"]
    if filters:
        blocks.append(f"_Filters: {_escape(filters)}._")

    matchups = plan["matchups"]
    listed = [line for item in matchups if item["lean"] in ("us", "them", "clash")
              for line in _matchup(item, us_name, them_name)]
    even = ", ".join(_escape(item["title"]) for item in matchups if item["lean"] == "even")
    unknown = ", ".join(_escape(item["title"]) for item in matchups if item["lean"] == "unknown")
    habits = []
    if listed:
        habits.append("\n".join(listed))
    if even:
        habits.append(f"No clear edge: {even}.")
    if unknown:
        habits.append(f"Too few rounds to judge: {unknown}.")
    if habits:
        blocks += ["## Where the habits meet", *habits]

    maps = [item for item in plan["maps"] if item["in_rotation"]]
    if maps:
        table = [_row("Map", us["name"], them["name"], "Read"), "|---|---|---|---|"]
        for item in maps:
            read = EDGE_READS[item["edge"]].format(us=us["name"], them=them["name"])
            name = item["map"][:1].upper() + item["map"][1:]
            table.append(_row(name, _map_side(item["us"]), _map_side(item["them"]), read))
        blocks += ["## Maps", "\n".join(table)]

    if them["lineup"]:
        blocks += [f"## Players of {them_name}", "\n".join(_player(player) for player in them["lineup"])]

    origin = SAMPLE_ORIGIN if sample else LICENSED_ORIGIN
    blocks.append(f"_Match plan from Fragora WS. Rates are observations, reads are hypotheses to check on video. {origin}_")
    return "\n\n".join(blocks) + "\n"
