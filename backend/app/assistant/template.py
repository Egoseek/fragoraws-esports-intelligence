"""Template mode ("Offline rules" on the website): deterministic reports from the same tools, with no AI and no network calls.

Every sentence is assembled from tool output, so every figure is traceable by construction.
Interpretations are fixed rules (labeled as hypotheses), not judgment: they only use what the
tools flag as a strength, a weakness or a clear difference, and they say so when nothing is clear.
"""
from __future__ import annotations

import re
import time
from collections.abc import Callable
from typing import Any

from app.assistant.claude import AssistantError, run_tool
from app.assistant.report import Evidence, Finding, ReviewArea, ScoutingReport, Section
from app.assistant.tools import DATA_LIMITS, MIN_REGULAR_ROUNDS, TOOLS, ToolContext
from app.services.tendencies import MIN_ROUNDS

Emit = Callable[[str, dict], None]

MIN_DUELS = 20
MIN_RECORD_MAPS = 4
MIN_SITE_PLANTS = 10
MIN_ZONE_KILLS = 5
MIN_BUY_ROUNDS = 20
MIN_SHARED_MAPS = 3
FEW_MAPS = 3  # a report on this many maps or fewer starts with a warning
MAX_CLEAR = 6


def _call(ctx: ToolContext, name: str, args: dict, emit: Emit, ledger: list[Any]) -> dict:
    tool = TOOLS[name]
    call_id = f"tpl_{name}_{len(ledger)}"
    label = tool.label(tool.args.model_validate(args))
    emit("tool", {"id": call_id, "name": name, "label": label, "input": args, "status": "running"})
    t0 = time.perf_counter()
    result, error, _ = run_tool(ctx, name, args)
    ms = round((time.perf_counter() - t0) * 1000)
    if error:
        emit("tool", {"id": call_id, "name": name, "label": label, "status": "error", "ms": ms, "error": error[:300]})
        raise AssistantError(error.removeprefix("Tool failed: "))
    ledger.append(result)
    emit("tool", {"id": call_id, "name": name, "label": label, "status": "ok", "ms": ms})
    return result


def ev(label: str, value: Any, sample: str) -> Evidence:
    return Evidence(label=label, value=f"{value:,}" if isinstance(value, int) else str(value), sample=sample)


def obs(text: str, *evidence: Evidence) -> Finding:
    return Finding(kind="observation", text=text, evidence=list(evidence))


def hyp(text: str, *evidence: Evidence) -> Finding:
    return Finding(kind="hypothesis", text=text, evidence=list(evidence))


def _has(d: dict, *keys: str) -> bool:
    return all(d.get(k) is not None for k in keys)


def _join(parts: list[str]) -> str:
    return ", ".join(parts[:-1]) + (" and " if len(parts) > 1 else "") + parts[-1] if parts else ""


def _n(count: int, word: str) -> str:
    """'1 map', '3 maps'."""
    return f"{count} {word}{'' if count == 1 else 's'}"


# A long count, as in "134 of 1026" or "1026 rounds". Not a date, and not the year in a team name.
_LONG_COUNT = re.compile(r"(?<=\bof )\d{4,}\b(?!-)|\b\d{4,}(?= (?:\w+ )?(?:rounds|maps|kills|plants|picks|duels|situations)\b)")


def _commas(text: str) -> str:
    """'1026 rounds' reads '1,026 rounds', as everywhere else in the app."""
    return _LONG_COUNT.sub(lambda m: f"{int(m[0]):,}", text)


def _finish(title: str, summary: str, sections: list[Section], review: list[ReviewArea], gaps: list[str]) -> ScoutingReport:
    for finding in (f for s in sections for f in s.items):
        finding.text = _commas(finding.text)
        for e in finding.evidence:
            e.sample = _commas(e.sample)
    return ScoutingReport(title=title, summary=_commas(summary), sections=sections, data_gaps=gaps,
                          review_areas=[ReviewArea(focus=r.focus, why=_commas(r.why)) for r in review[:6]])


def _lower(label: str) -> str:
    """Metric label inside a sentence; keeps abbreviations such as KAST."""
    return label if label[:2].isupper() else label[:1].lower() + label[1:]


PLAYER_GAPS = DATA_LIMITS + [
    "The feed has no map picks or bans, so nothing here says which maps will be played.",
    "This report applies fixed rules to the statistics; it does not watch VODs or weigh context such as patch changes.",
]
TEAM_GAPS = PLAYER_GAPS + [
    "13 round metrics are tested per team at 90% confidence, so about one flag per team can be chance.",
]


# ───────────────────────── team ─────────────────────────
WEAKNESS_READS = {
    "Attack round win rate": "Their attack struggles more than most; a patient defense that gives up little early may be enough.",
    "Defense round win rate": "Their defense gives up more rounds than most; review how other teams opened their sites.",
    "Pistol win rate": "Pistol rounds look like a chance to start halves ahead; review their pistol setups for patterns.",
    "Low-buy win rate": "They rarely win rounds on low buys; standard, low-risk play may be enough when they are saving. "
                        "Review the ones they did win.",
    "Anti-eco win rate": "They drop more full-buy rounds to low buys than most; a planned low-buy round may be worth more "
                         "against them.",
    "Post-plant win rate": "They lose more rounds after planting than most; prepare retakes for their most common sites.",
    "Retake win rate": "They win fewer retakes than most; getting the spike down may matter more than usual.",
    "Win rate after first death": "They struggle to recover after losing the first player; early pressure may decide rounds.",
    "Win rate after first kill": "They let rounds slip after getting the first kill; keep playing for trades when a player down.",
    "First-kill share": "They lose the opening exchange more often than most; contesting early space may pay off.",
    "Plant rate on attack": "They plant less often than most; holding ground early may run down their clock.",
}
STRENGTH_READS = {
    "Attack round win rate": "Their attack is better than most; expect to need more than one defensive setup.",
    "Defense round win rate": "Their defense holds more often than most; prepare more than one way onto each site.",
    "Pistol win rate": "They win more pistols than most; plan the rounds that follow a lost pistol.",
    "Low-buy win rate": "Their low buys win more rounds than most; do not relax when they save, and keep distance from close "
                        "angles.",
    "Anti-eco win rate": "They rarely drop rounds to low buys; weigh saving for a full buy over forcing.",
    "Post-plant win rate": "They close out rounds after planting; stopping the plant may matter more than the retake.",
    "Retake win rate": "They retake better than most; prepare post-plant positions, not only the entry.",
    "Win rate after first death": "They often come back after losing the first player; keep trading after an opening kill.",
    "Win rate after first kill": "They convert first kills well; avoid giving them clean early duels.",
    "First-kill share": "They win the opening exchange more often than most; avoid dry early duels.",
    "Plant rate on attack": "They get the spike down more often than most; early site presence and retakes matter.",
}
# What to review, in words that finish "Test ..." or "Prepare for ...".
FOCUS = {
    "Attack round win rate": "their attack",
    "Defense round win rate": "their defense",
    "Pistol win rate": "their pistol rounds",
    "Low-buy win rate": "their low buys",
    "Full-buy win rate": "their full buys",
    "Anti-eco win rate": "their full buys against low buys",
    "Post-plant win rate": "their post-plant play",
    "Retake win rate": "their retakes",
    "Win rate after first death": "their rounds after losing the first player",
    "Win rate after first kill": "their rounds with the first kill",
    "First-kill share": "their opening duels",
    "Plant rate on attack": "how they get the spike down",
}


def _against_league(d: dict, items: list[Finding], review: list[ReviewArea]) -> list[dict]:
    metrics = d["round_metrics_vs_league"]
    flagged = [m for m in metrics if m.get("flag")]
    average = f"{d['team']['circuit']} average"
    whose = f"the {average}"
    for m in flagged:
        items.append(obs(f"{m['metric']}: {m['team_pct']}% ({m['successes']} of {m['n']} rounds) against {whose} of "
                         f"{m['league_pct']}%; flagged as a {m['flag']} at 90% confidence.",
                         ev(m["metric"], f"{m['team_pct']}%", f"{m['n']} rounds"),
                         ev(average, f"{m['league_pct']}%", "all teams in the current filters")))
    for flag, reads in (("weakness", WEAKNESS_READS), ("strength", STRENGTH_READS)):
        for m in [m for m in flagged if m["flag"] == flag and m["metric"] in reads][:2]:
            items.append(hyp(reads[m["metric"]], ev(m["metric"], f"{m['team_pct']}%", f"{m['n']} rounds")))
    if not flagged:
        gaps = sorted([m for m in metrics if m.get("diff_pp") is not None and m["n"] >= 50], key=lambda m: -abs(m["diff_pp"]))[:3]
        items.append(obs(f"No round metric differs from {whose} with 90% confidence under the current filters"
                         + ("; the largest gaps below are not established strengths or weaknesses." if gaps else "."),
                         ev("Round metrics with a flag", d["round_metrics_with_flag"], f"{d['round_metrics_compared']} compared")))
        for m in gaps:
            items.append(obs(f"{m['metric']}: {m['team_pct']}% ({m['n']} rounds) against {m['league_pct']}%; not a clear "
                             f"difference.", ev(m["metric"], f"{m['team_pct']}%", f"{m['n']} rounds")))
    for flag, verb in (("weakness", "Test"), ("strength", "Prepare for")):
        for m in [m for m in flagged if m["flag"] == flag and m["metric"] in FOCUS][:2]:
            review.append(ReviewArea(focus=f"{verb} {FOCUS[m['metric']]}",
                                     why=f"{m['team_pct']}% ({m['successes']} of {m['n']} rounds) against {whose} of "
                                         f"{m['league_pct']}%."))
    return flagged


def _map_pool(maps: list[dict], items: list[Finding], review: list[ReviewArea]) -> None:
    items.append(obs("Most played maps: " + _join([f"{m['map']} (won {m['maps_won']} of {m['maps']})" for m in maps[:3]])
                     + ".", *[ev(f"{m['map']} map win rate", f"{m['map_win_pct']}%", _n(m["maps"], "map"))
                              for m in maps[:3] if m.get("map_win_pct") is not None]))
    solid = [m for m in maps if m["maps"] >= MIN_RECORD_MAPS and m.get("map_win_pct") is not None]
    if len(solid) >= 2:
        best, worst = max(solid, key=lambda m: m["map_win_pct"]), min(solid, key=lambda m: m["map_win_pct"])
        if best["map_win_pct"] > worst["map_win_pct"]:
            items.append(obs(f"Best record ({MIN_RECORD_MAPS}+ maps): {best['map']}, won {best['maps_won']} of "
                             f"{best['maps']}; weakest: {worst['map']}, won {worst['maps_won']} of {worst['maps']}. Map "
                             f"samples this small swing a lot from one series to the next.",
                             ev(f"{best['map']} map win rate", f"{best['map_win_pct']}%", _n(best["maps"], "map")),
                             ev(f"{worst['map']} map win rate", f"{worst['map_win_pct']}%", _n(worst["maps"], "map"))))
            most_played = [m["map"] for m in maps[:3]]
            comfort = max((m for m in solid if m["map_win_pct"] > 50 and m["map"] in most_played and m["in_current_rotation"]),
                          key=lambda m: m["map_win_pct"], default=None)
            avoid = worst if worst["map_win_pct"] < 50 and worst["map"] not in most_played else None
            if comfort:
                items.append(hyp(f"{comfort['map']} looks like a comfort map: among their most played, with a winning record"
                                 + (f". {avoid['map']} may be one they would rather avoid" if avoid else "")
                                 + "; check it against their recent vetoes, which are not in the feed.",
                                 ev(f"{comfort['map']} map win rate", f"{comfort['map_win_pct']}%",
                                    _n(comfort["maps"], "map"))))
    current = next((m for m in maps if m["in_current_rotation"]), None)  # maps come most played first
    if current and current["maps"] >= MIN_SHARED_MAPS:
        review.append(ReviewArea(focus=f"Prepare {current['map']}",
                                 why=f"Their most played map in the current rotation: won {current['maps_won']} of "
                                     f"{current['maps']}, last played {current['last_played']}."))


def _key_players(d: dict, items: list[Finding], review: list[ReviewArea]) -> None:
    regulars = [r for r in d["roster"] if r["recent_maps"] and r.get("rounds", 0) >= MIN_REGULAR_ROUNDS]
    if regulars:
        top = max(regulars, key=lambda r: r.get("adr") or 0)
        among = f"Among current players with {MIN_REGULAR_ROUNDS}+ rounds"
        items.append(obs(f"{among}, {top['name']} deals the most damage: {top.get('adr')} per round and K/D "
                         f"{top.get('kd')} over {top['rounds']} rounds.",
                         ev(f"{top['name']} damage per round", top.get("adr"), f"{top['rounds']} rounds")))
        entry = max(regulars, key=lambda r: r.get("fkpr") or 0)
        evidence = [ev(f"{entry['name']} first kills per round", entry.get("fkpr"), f"{entry['rounds']} rounds")]
        text = f"{among}, {entry['name']} gets the most first kills ({entry.get('fkpr')} per round over {entry['rounds']} rounds)"
        if entry["opening_duels"] >= MIN_DUELS:
            text += f" and wins {entry['opening_win_pct']}% of {entry['opening_duels']} opening duels"
            evidence.append(ev(f"{entry['name']} opening duel win rate", f"{entry['opening_win_pct']}%",
                               f"{entry['opening_duels']} opening duels"))
        items.append(obs(text + ".", *evidence))
        items.append(hyp(f"{entry['name']} is likely their main entry threat; expect early contact on their side of the map.",
                         evidence[0]))
        review.append(ReviewArea(focus=f"Plan for {entry['name']}'s opening duels",
                                 why=f"{entry.get('fkpr')} first kills per round over {entry['rounds']} rounds."))
        sniper = max(regulars, key=lambda r: r.get("operator_rounds") or 0)
        if (sniper.get("operator_rounds") or 0) >= 20:
            items.append(obs(f"{sniper['name']} had the Operator in {sniper['operator_rounds']} of {sniper['rounds']} rounds.",
                             ev(f"{sniper['name']} Operator rounds", sniper["operator_rounds"], f"{sniper['rounds']} rounds")))
    left = [r for r in d["roster"] if not r["recent_maps"] and r.get("rounds", 0) >= MIN_REGULAR_ROUNDS]
    gone = left[:3]
    if gone:
        names = [f"{r['name']} (last played {r['last_played']})" for r in gone]
        if len(left) > len(gone):
            names.append(_n(len(left) - len(gone), "other"))
        items.append(obs("Not in the team's latest maps: " + _join(names) + ". Their rounds are part of the team "
                         "figures above.", *[ev(f"{r['name']} last map for the team", r["last_played"],
                                                f"{r['rounds']} rounds") for r in gone]))


def team_report(ctx: ToolContext, team_id: str, emit: Emit, ledger: list[Any], scope_text: str) -> ScoutingReport:
    d = _call(ctx, "get_team_report", {"team_id": team_id}, emit, ledger)
    t, s = d["team"], d["summary"]
    name = t["name"]
    if not s.get("maps"):
        raise AssistantError(f"{name} has no maps in the current filters. Widen them and try again.")
    one_map = ctx.scope.map is not None
    whose = f"the {t['circuit']} average"
    sections: list[Section] = []
    review: list[ReviewArea] = []

    # Overall
    record = f"series record {s.get('series_won', 0)}-{s.get('series_lost', 0)}"
    if one_map:
        record = f"series that included this map: {s.get('series_won', 0)}-{s.get('series_lost', 0)}"
    items = [obs(f"{name} won {s['maps_won']} of {_n(s['maps'], 'map')} ({s.get('map_win_pct')}%) and "
                 f"{s.get('round_win_pct')}% of {s['rounds_played']} rounds; {record}.",
                 ev("Map win rate", f"{s.get('map_win_pct')}%", _n(s["maps"], "map")),
                 ev("Round win rate", f"{s.get('round_win_pct')}%", f"{s['rounds_played']} rounds"))]
    if s["maps"] <= FEW_MAPS:
        items.insert(0, obs(f"Only {_n(s['maps'], 'map')} and {s['rounds_played']} rounds under the current filters: treat every "
                            f"figure as weak evidence.", ev("Rounds played", s["rounds_played"], _n(s["maps"], "map"))))
    side = d.get("sides")
    if side and _has(side, "attack_pct", "defense_pct"):
        better = side["clearly_better_side"]
        items.append(obs(f"Attack rounds won {side['attack_pct']}% ({side['attack_rounds']} rounds), defense rounds "
                         f"{side['defense_pct']}% ({side['defense_rounds']} rounds); "
                         + (f"{better} is clearly the better side." if better else "no clear difference between the sides."),
                         ev("Attack round win rate", f"{side['attack_pct']}%", f"{side['attack_rounds']} rounds"),
                         ev("Defense round win rate", f"{side['defense_pct']}%", f"{side['defense_rounds']} rounds")))
    if _has(s, "pistol_win_pct"):
        items.append(obs(f"Pistol rounds won: {s['pistol_win_pct']}% of {s['pistols_played']}.",
                         ev("Pistol win rate", f"{s['pistol_win_pct']}%", f"{s['pistols_played']} pistol rounds")))
    sections.append(Section(heading="Overall profile", items=items))

    items = []
    flagged = _against_league(d, items, review)
    sections.append(Section(heading=f"Against {whose}", items=items))

    if d["maps"] and not one_map:
        items = []
        _map_pool(d["maps"], items, review)
        sections.append(Section(heading="Map pool", items=items))

    # Economy and sites
    items = [obs(f"{e['buy'].capitalize()} rounds: won {e['won']} of {e['rounds']} ({e['win_pct']}%).",
                 ev(f"{e['buy']} win rate", f"{e['win_pct']}%", f"{e['rounds']} rounds"))
             for e in d["economy"] if e.get("buy") and e["rounds"] >= MIN_BUY_ROUNDS and e.get("win_pct") is not None]
    for x in [x for x in d["attack_plants_by_site"] if x["plants"] >= MIN_SITE_PLANTS][:3]:
        items.append(obs(f"{x['map']}, {x['site']} site: {x['plants']} plants, {x['rounds_won']} of those rounds won "
                         f"({x['post_plant_win_pct']}%).",
                         ev(f"{x['map']} {x['site']} post-plant win rate", f"{x['post_plant_win_pct']}%",
                            _n(x["plants"], "plant"))))
    if items:
        sections.append(Section(heading="Economy and site play", items=items))

    # Compositions and agents
    items = []
    for c in d["compositions"][:3]:
        items.append(obs(f"On {c['map']} they played {', '.join(c['agents'])} {_n(c['played'], 'time')} and won {c['won']} "
                         f"(last on {c['last_played']}).",
                         ev(f"{c['map']} composition", f"{c['won']} won", _n(c["played"], "map"))))
    if d["agents"]:
        items.append(obs("Most picked agents: " + _join([f"{a['agent']} ({_n(a['picks'], 'pick')})" for a in d["agents"][:5]])
                         + ".", *[ev(f"{a['agent']} picks", a["picks"], f"{a['wins']} won")
                                  for a in d["agents"][:3]]))
    if items:
        sections.append(Section(heading="Compositions and agents", items=items))
    if d["compositions"] and d["compositions"][0]["recent"] and d["compositions"][0]["played"] >= 2:
        c = d["compositions"][0]
        review.append(ReviewArea(focus=f"Their {c['map']} composition ({', '.join(c['agents'])})",
                                 why=f"Their most repeated composition of those still in use: {_n(c['played'], 'map')}, "
                                     f"{c['won']} won, last played {c['last_played']}."))

    items = []
    _key_players(d, items, review)
    if items:
        sections.append(Section(heading="Key players", items=items))

    # Form
    form = d["recent_form"][:6]
    if form:
        wins = sum(f["won"] for f in form)
        sections.append(Section(heading="Recent form", items=[obs(
            f"Latest {_n(len(form), 'map')}: {wins} won, {len(form) - wins} lost. "
            + "; ".join(f"{f['map']} {f['score']} against {f['opponent']} ({f['date']})" for f in form) + ".",
            *[ev(f"{f['map']} against {f['opponent']}", f["score"], f["date"]) for f in form[:3]])]))

    flags = _join([f"{_lower(m['metric'])} ({m['flag']})" for m in flagged])
    summary = (f"{name} ({scope_text}): {_n(s['maps'], 'map')}, {s.get('map_win_pct')}% map win rate, "
               f"{s.get('round_win_pct')}% of rounds. "
               + (f"Flagged against {whose}: {flags}." if flagged else
                  f"No round metric is clearly different from {whose}."))
    return _finish(f"Scouting report: {name}", summary, sections, review, TEAM_GAPS)


# ───────────────────────── player ─────────────────────────
TENDENCY_READS = {
    ("First kills per round", "higher"): "Looks for early duels more than role peers; expect early contact through their position.",
    ("First kills per round", "lower"): "Takes fewer first kills than role peers; may play a later or supporting part in rounds.",
    ("First deaths per round", "higher"): "Dies first more often than role peers; their early positions may be predictable or "
                                          "over-extended.",
    ("First deaths per round", "lower"): "Dies first less often than role peers; may be hard to catch early.",
    ("Opening duel win rate", "higher"): "Wins a larger share of their opening duels than role peers; avoid giving them clean "
                                         "first contact.",
    ("Opening duel win rate", "lower"): "Wins a smaller share of their opening duels than role peers; challenging them early "
                                        "may pay off.",
    ("Share of deaths that were traded", "lower"): "Their deaths are traded less often than those of role peers; they may play "
                                                   "isolated positions.",
    ("Share of deaths that were traded", "higher"): "Their deaths are traded more often than those of role peers; they may play "
                                                    "close to teammates, so expect a second player behind them.",
    ("Ability casts per round after the buy phase", "higher"): "Uses more utility than role peers; its timing may reveal the team's plans.",
    ("Ability casts per round after the buy phase", "lower"): "Uses less utility than role peers; may save it for retakes or late rounds.",
}


def _tendencies(d: dict, role: str, review: list[ReviewArea]) -> tuple[list[Finding], int]:
    items = []
    notable = [x for x in d["tendencies_vs_role"] if x["direction"] in ("higher", "lower")]
    unclear = [x for x in d["tendencies_vs_role"] if x["direction"] == "unclear"]
    similar = [x for x in d["tendencies_vs_role"] if x["direction"] == "similar"]

    def line(x: dict) -> Evidence:
        return ev(x["metric"], f"{x['player']}{'%' if x['unit'] == '%' else ''}", f"{x['n']} {x['n_unit']}")

    def gap(x: dict) -> str:
        # A relative gap next to two percentages reads like percentage points, so the line names the share.
        word = "above" if x["relative_diff_pct"] > 0 else "below"
        return f"{abs(x['relative_diff_pct'])}% {word} it" + (" in relative terms" if x["unit"] == "%" else "")

    for x in notable:
        unit = "%" if x["unit"] == "%" else ""
        items.append(obs(f"{x['metric']}: {x['player']}{unit} against the {role} average of {x['role_average']}{unit} "
                         f"({gap(x)}), over {x['n']} {x['n_unit']}.",
                         line(x),
                         ev(f"{role} average", f"{x['role_average']}{unit}", d["compared_with"])))
        read = TENDENCY_READS.get((x["metric"], x["direction"]))
        if read:
            items.append(hyp(read, line(x)))
    if not notable and d["tendencies_vs_role"]:
        items.append(obs(f"No tendency is clearly 15% or more away from the {role} average.",
                         *[line(x) for x in (similar or unclear)[:3]]))
    if unclear:
        items.append(obs(f"{_n(len(unclear), 'more gap' if notable else 'gap')} of 15% or more could not be confirmed with this "
                         f"sample, so treat {'it' if len(unclear) == 1 else 'them'} as open.", *[line(x) for x in unclear]))
    if notable:
        x = notable[0]
        unit = "%" if x["unit"] == "%" else ""
        review.append(ReviewArea(focus=x["metric"],
                                 why=f"{x['player']}{unit} against the {role} average of {x['role_average']}{unit} "
                                     f"({gap(x)})."))
    return items, len(notable)


def _operator(d: dict, review: list[ReviewArea]) -> list[Finding]:
    sm = d["summary"]
    items = [obs(f"Had the Operator in {sm.get('op_rounds')} of {sm.get('rounds')} rounds ({sm.get('op_round_share_pct')}%) for "
                 f"{_n(sm.get('op_kills') or 0, 'Operator kill')}; the team won {sm.get('op_round_win_pct')}% of those rounds.",
                 ev("Operator rounds", sm.get("op_rounds"), f"{sm.get('rounds')} rounds"),
                 ev("Win rate with the Operator", f"{sm.get('op_round_win_pct')}%", f"{sm.get('op_rounds')} Operator rounds"))]
    zones = [z for z in d["kill_zones"] if z["kills"] >= MIN_ZONE_KILLS][:3]
    for z in zones:
        items.append(obs(f"{z['map']} on {z['side']}: {z['kills']} Operator kills from {z['zone']} ({z.get('share_pct')}% of "
                         f"their Operator kills on that map and side).",
                         ev(f"Operator kills from {z['zone']}", z["kills"], f"{z.get('share_pct')}% of {z['map']}, {z['side']}")))
    if zones:
        z = zones[0]
        items.append(hyp(f"{z['zone']} on {z['map']} may be a favored Operator angle; check it in VOD and plan utility for it.",
                         ev(f"Operator kills from {z['zone']}", z["kills"], f"{z.get('share_pct')}% of {z['map']}, {z['side']}")))
        review.append(ReviewArea(focus=f"Operator angle: {z['map']}, {z['zone']}",
                                 why=f"{_n(z['kills'], 'Operator kill')} from there on {z['side']}."))
    else:
        items.append(obs(f"No single zone has {MIN_ZONE_KILLS} or more of their Operator kills under the current filters.",
                         ev("Operator kills", sm.get("op_kills"), f"{sm.get('op_rounds')} Operator rounds")))
    return items


def player_report(ctx: ToolContext, player_id: str, emit: Emit, ledger: list[Any], scope_text: str) -> ScoutingReport:
    d = _call(ctx, "get_player_report", {"player_id": player_id}, emit, ledger)
    p, tot = d["player"], d["totals"]
    name = p["name"]
    if not tot.get("rounds"):
        raise AssistantError(f"{name} has no rounds in the current filters. Widen them and try again.")
    sections: list[Section] = []
    review: list[ReviewArea] = []
    role = d.get("main_role")

    items = [obs(f"{name} ({p.get('team') or 'no current team'}) mainly plays {role or 'an unknown role'}: "
                 f"{_n(tot['maps'], 'map')} and {tot['rounds']} rounds, K/D {tot.get('kd')}, {tot.get('adr')} damage per round, "
                 f"KAST {tot.get('kast_pct')}%.",
                 ev("K/D", tot.get("kd"), f"{tot['rounds']} rounds"), ev("ADR", tot.get("adr"), f"{tot['rounds']} rounds"),
                 ev("KAST", f"{tot.get('kast_pct')}%", f"{tot['rounds']} rounds"))]
    if tot["opening_duels"] and tot.get("opening_win_pct") is not None:
        items.append(obs(f"Opening duels: {_n(tot['first_kills'], 'first kill')} and {_n(tot['first_deaths'], 'first death')}, "
                         f"so {tot['opening_win_pct']}% of {tot['opening_duels']} won.",
                         ev("Opening duel win rate", f"{tot['opening_win_pct']}%", f"{tot['opening_duels']} opening duels")))
    teams = d["teams_in_scope"]
    if len(teams) > 1:
        items.insert(1, obs(f"These figures cover {len(teams)} teams, latest first: "
                            + _join([f"{t['team']} ({t['rounds']} rounds)" for t in teams]) + ".",
                            *[ev(f"Last map for {t['team']}", t["last_played"], f"{t['rounds']} rounds") for t in teams[:3]]))
    sections.append(Section(heading="Profile", items=items))

    notable = 0
    if role:
        items, notable = _tendencies(d, role, review)
        if items:
            sections.append(Section(heading=f"Tendencies against other {role}s", items=items))

    items = []
    if d["agents"]:
        items.append(obs("Agent pool: " + _join([f"{a['agent']} ({_n(a['maps'], 'map')}, K/D {a.get('kd')})"
                                                 for a in d["agents"][:4]]) + ".",
                         *[ev(f"{a['agent']} K/D", a.get("kd"), f"{a.get('rounds')} rounds") for a in d["agents"][:2]]))
        review.append(ReviewArea(focus=f"Their {d['agents'][0]['agent']} play",
                                 why=f"Most played agent: {_n(d['agents'][0]['maps'], 'map')}."))
    solid = [m for m in d["maps"] if m.get("rounds", 0) >= 48 and m.get("adr") is not None]
    if len(solid) >= 2:
        best, worst = max(solid, key=lambda m: m["adr"]), min(solid, key=lambda m: m["adr"])
        items.append(obs(f"Most damage on {best['map']} ({best['adr']} per round over {best['rounds']} rounds), least on "
                         f"{worst['map']} ({worst['adr']} over {worst['rounds']}).",
                         ev(f"{best['map']} ADR", best["adr"], f"{best['rounds']} rounds"),
                         ev(f"{worst['map']} ADR", worst["adr"], f"{worst['rounds']} rounds")))
    sides = {x.get("side"): x for x in d["sides"]}
    if "attack" in sides and "defense" in sides:
        a, df = sides["attack"], sides["defense"]
        items.append(obs(f"Attack: K/D {a.get('kd')}, {a.get('adr')} damage per round over {a['rounds']} rounds. Defense: K/D "
                         f"{df.get('kd')}, {df.get('adr')} over {df['rounds']} rounds.",
                         ev("Attack ADR", a.get("adr"), f"{a['rounds']} rounds"),
                         ev("Defense ADR", df.get("adr"), f"{df['rounds']} rounds")))
    if items:
        sections.append(Section(heading="Agents, maps and sides", items=items))

    items = []
    everyone = d["compared_with"].removesuffix(" in the same role")
    for c in d["clutches"][:3]:
        if c["n"] < MIN_DUELS or c.get("league_pct") is None:
            continue
        verdict = {"strength": "above it at 90% confidence", "weakness": "below it at 90% confidence"}.get(
            c["flag"], "no clear difference")
        items.append(obs(f"{c['situation']}: won {c['won']} of {c['n']} ({c['win_pct']}%) against "
                         f"{c['league_pct']}% for all {everyone}; {verdict}.", ev(f"{c['situation']} win rate", f"{c['win_pct']}%",
                                                               _n(c["n"], "situation"))))
    if items:
        sections.append(Section(heading="Clutches (last player alive)", items=items))

    if (tot.get("operator_rounds") or 0) >= 20:
        op = _call(ctx, "get_operator_profile", {"player_id": player_id}, emit, ledger)
        sections.append(Section(heading="Operator", items=_operator(op, review)))

    if not role:
        stands_out = ""
    elif not d["tendencies_vs_role"]:
        stands_out = f"Too few rounds on {role} agents to compare them with other {role}s ({MIN_ROUNDS} needed)."
    elif not notable:
        stands_out = f"No tendency clearly stands out from other {role}s."
    else:
        stands_out = (f"{'1 tendency' if notable == 1 else f'{notable} tendencies'} clearly "
                      f"{'stands' if notable == 1 else 'stand'} out from other {role}s.")
    summary = (f"{name}, {role or 'unknown role'} for {p.get('team') or 'no current team'} ({scope_text}): "
               f"{tot['rounds']} rounds, K/D {tot.get('kd')}, {tot.get('adr')} damage per round. {stands_out}")
    return _finish(f"Player report: {name}", summary.strip(), sections, review, PLAYER_GAPS)


# ───────────────────────── matchup ─────────────────────────
def _side_text(name: str, m: dict) -> str:
    flag = f", a {m['flag']}" if m["flag"] else ""
    return f"{name} {_lower(m['metric'])} {m['pct']}% ({m['successes']} of {m['n']}, average {m['league_pct']}%{flag})"


def _open_situations(d: dict) -> Finding | None:
    """The situations that point to nobody: no clear edge, or too few rounds to tell."""
    even, thin, total = d["matchups_without_clear_edge"], d["matchups_with_too_few_rounds"], d["matchups_compared"]
    more = " more" if d["matchups_with_flag"] else ""
    why = "because at least one team has too few rounds"
    if thin == total:
        text = f"None of the ten situations can be judged, {why} in each of them."
    elif even == total:
        text = "None of the ten situations shows a clear edge: neither team is clearly above or below its league average in any."
    else:
        parts = []
        if even:
            parts.append(f"{even}{more} situation{' shows' if even == 1 else 's show'} no clear edge.")
        if thin:
            parts.append(f"{thin}{'' if even else f'{more} situation' + ('' if thin == 1 else 's')} cannot be judged, {why} there.")
        text = " ".join(parts)
    evidence = [ev(label, n, f"{total} compared") for label, n in (("Situations without a clear edge", even),
                                                                   ("Situations with too few rounds", thin)) if n]
    return obs(text, *evidence) if evidence else None


def compare_report(ctx: ToolContext, a_id: str, b_id: str, emit: Emit, ledger: list[Any],
                   scope_text: str) -> ScoutingReport:
    d = _call(ctx, "compare_teams", {"team_a_id": a_id, "team_b_id": b_id}, emit, ledger)
    A, B = d["team_a"], d["team_b"]
    an, bn = A["name"], B["name"]
    for t in (A, B):  # a report needs both sides
        if not t["summary"].get("maps"):
            raise AssistantError(f"{t['name']} has no maps in the current filters. Widen them and try again.")
    sections: list[Section] = []
    review: list[ReviewArea] = []

    items = [obs(f"{t['name']}: won {t['summary']['maps_won']} of {_n(t['summary']['maps'], 'map')} and "
                 f"{t['summary'].get('round_win_pct')}% of {t['summary']['rounds_played']} rounds (last played "
                 f"{t['last_played']}).",
                 ev(f"{t['name']} map win rate", f"{t['summary'].get('map_win_pct')}%", _n(t["summary"]["maps"], "map")),
                 ev(f"{t['name']} round win rate", f"{t['summary'].get('round_win_pct')}%",
                    f"{t['summary']['rounds_played']} rounds")) for t in (A, B)]
    few = [t for t in (A, B) if t["summary"]["maps"] <= FEW_MAPS]
    for t in few:
        items.insert(0, obs(f"{t['name']} played only {_n(t['summary']['maps'], 'map')} under the current filters: treat their "
                            f"figures as weak evidence.", ev(f"{t['name']} rounds", t["summary"]["rounds_played"],
                                                             _n(t["summary"]["maps"], "map"))))
    if A["compared_with"] != B["compared_with"]:
        items.append(obs(f"The teams play in different circuits: {an} is compared with the {A['compared_with']}, {bn} with the "
                         f"{B['compared_with']}, so the two sets of rates come from different opponents.",
                         *[ev(f"{t['name']} rounds in {t['compared_with'].removesuffix(' average')}",
                              t["summary"]["rounds_played"], _n(t["summary"]["maps"], "map")) for t in (A, B)]))
    sections.append(Section(heading="Overall", items=items))

    # One team's habits against the other's
    items = []
    pointed = sorted([m for m in d["matchups"] if m["points_to"]], key=lambda m: (m["points_to"] == "both", -m["flags_agreeing"]))
    for m in pointed:
        side = "Here the flags cancel out." if m["points_to"] == "both" else f"This points to {m['points_to']}."
        items.append(obs(f"{m['situation']}: {_side_text(an, m['a'])}; {_side_text(bn, m['b'])}. {side}",
                         ev(f"{an} {_lower(m['a']['metric'])}", f"{m['a']['pct']}%", f"{m['a']['n']} rounds"),
                         ev(f"{bn} {_lower(m['b']['metric'])}", f"{m['b']['pct']}%", f"{m['b']['n']} rounds")))
        if m["read"]:
            items.append(hyp(m["read"], *[ev(f"{n} {_lower(x['metric'])}, a {x['flag']}", f"{x['pct']}%", f"{x['n']} rounds")
                                          for n, x in ((an, m["a"]), (bn, m["b"])) if x["flag"]]))
    for m in [m for m in pointed if m["points_to"] != "both"][:3]:
        review.append(ReviewArea(focus=m["situation"], why=f"{_side_text(an, m['a'])}; {_side_text(bn, m['b'])}."))
    if rest := _open_situations(d):
        items.append(rest)
    sections.append(Section(heading="Where the teams meet", items=items))

    # Direct differences
    clear = [m for m in d["round_metrics"] if m["clear_edge"]]

    def certainty(m: dict) -> float:
        low, high = m["gap_interval_pp"]
        return abs(m["gap_a_minus_b_pp"]) / max(0.1, (high - low) / 2)

    clear.sort(key=certainty, reverse=True)
    items = []
    for m in clear[:MAX_CLEAR]:
        low, high = sorted(abs(x) for x in m["gap_interval_pp"])
        items.append(obs(f"{m['metric']}: {an} {m['a']['pct']}% ({m['a']['n']} rounds), {bn} {m['b']['pct']}% ({m['b']['n']} "
                         f"rounds). {m['clear_edge']} is ahead by {abs(m['gap_a_minus_b_pp'])} points (90% interval {low} to "
                         f"{high}).",
                         ev(f"{an} {_lower(m['metric'])}", f"{m['a']['pct']}%", f"{m['a']['n']} rounds"),
                         ev(f"{bn} {_lower(m['metric'])}", f"{m['b']['pct']}%", f"{m['b']['n']} rounds")))
    rest, compared = d["round_metrics_without_clear_edge"], f"{d['round_metrics_compared']} compared"
    if len(clear) > MAX_CLEAR:
        more = [(m, m["a"] if m["clear_edge"] == an else m["b"]) for m in clear[MAX_CLEAR:]]
        items.append(obs("Also clear: " + _join([f"{_lower(m['metric'])} ({m['clear_edge']}, {abs(m['gap_a_minus_b_pp'])} points)"
                                                 for m, _ in more]) + ".",
                         *[ev(f"{m['clear_edge']} {_lower(m['metric'])}", f"{x['pct']}%", f"{x['n']} rounds") for m, x in more]))
    if clear:
        if rest:
            items.append(obs(f"The other {_n(rest, 'round metric')} {'does' if rest == 1 else 'do'} not separate the two teams "
                             f"at 90% confidence.", ev("Round metrics without a clear difference", rest, compared)))
        if not review:
            m = clear[0]
            review.append(ReviewArea(focus=m["metric"], why=f"{an} {m['a']['pct']}% ({m['a']['n']} rounds), {bn} "
                                                            f"{m['b']['pct']}% ({m['b']['n']} rounds)."))
    else:
        items.append(obs(f"None of the {rest} round metrics separates the two teams at 90% confidence; treat any gap as a lead "
                         f"for VOD review.", ev("Round metrics with a clear difference", d["round_metrics_with_clear_edge"], compared)))
    sections.append(Section(heading="Clear differences", items=items))

    # Maps
    shared = [m for m in d["map_matrix"] if m["a"].get("maps", 0) >= MIN_SHARED_MAPS and m["b"].get("maps", 0) >= MIN_SHARED_MAPS]
    if shared:
        shared.sort(key=lambda m: (-min(m["a"]["maps"], m["b"]["maps"]), m["map"]))
        items = [obs(f"{m['map']}: {an} won {m['a']['maps_won']} of {_n(m['a']['maps'], 'map')} and {m['a']['round_win_pct']}% "
                     f"of rounds; {bn} {m['b']['maps_won']} of {m['b']['maps']} and {m['b']['round_win_pct']}%. "
                     + (f"{m['clear_edge']} is clearly ahead on rounds won." if m["clear_edge"] else "No clear difference."),
                     ev(f"{an} rounds won on {m['map']}", f"{m['a']['round_win_pct']}%", f"{m['a']['rounds_played']} rounds"),
                     ev(f"{bn} rounds won on {m['map']}", f"{m['b']['round_win_pct']}%", f"{m['b']['rounds_played']} rounds"))
                 for m in shared]
        for name in (an, bn):
            best = [m for m in shared if m["clear_edge"] == name and m["in_current_rotation"]]
            if best:
                items.append(hyp(f"{_join([m['map'] for m in best])} may suit {name}: the only shared map"
                                 f"{'s' if len(best) > 1 else ''} in the current rotation where they are clearly ahead on rounds won. "
                                 f"The feed has no picks or bans, so weigh recent vetoes.",
                                 *[ev(f"{name} rounds won on {m['map']}",
                                      f"{(m['a'] if name == an else m['b'])['round_win_pct']}%",
                                      f"{(m['a'] if name == an else m['b'])['rounds_played']} rounds") for m in best]))
                review.append(ReviewArea(focus=f"{best[0]['map']}: {name} is clearly ahead on rounds won",
                                         why=f"{an} {best[0]['a']['round_win_pct']}% of {best[0]['a']['rounds_played']} rounds, "
                                             f"{bn} {best[0]['b']['round_win_pct']}% of {best[0]['b']['rounds_played']}."))
        sections.append(Section(heading=f"Maps both teams played ({MIN_SHARED_MAPS}+ times each)", items=items))

    # Operator
    ops = [(t["name"], t["operator_presence"]) for t in (A, B)]
    if all(o["team_rounds"] for _, o in ops):
        sections.append(Section(heading="Operator", items=[obs(
            "Rounds with at least one Operator: " + "; ".join(
                f"{n} {o['pct']}% ({o['rounds_with_operator']} of {o['team_rounds']}, average {o['league_pct']}%)"
                for n, o in ops) + ".",
            *[ev(f"{n} rounds with an Operator", f"{o['pct']}%", f"{o['team_rounds']} rounds") for n, o in ops])]))

    total, h2h = d["head_to_head_total"], d["head_to_head"]
    if total["series"]:
        same = d["head_to_head_with_both_latest_lineups"]
        changed = "" if same["series"] == total["series"] else (
            f"With the players of both teams' latest maps: {same['series']} series, {an} won {same['team_a_won']}, "
            f"{bn} won {same['team_b_won']}. " if same["series"] else
            "The line-ups have changed since: the players of both teams' latest maps have not met yet. ")
        sections.append(Section(heading="Head to head", items=[obs(
            f"{total['series']} series under the current filters: {an} won {total['team_a_won']}, {bn} won {total['team_b_won']}. "
            f"{changed}Latest: " + "; ".join(f"{h['score']} ({h['date']})" for h in h2h[:3]) + ".",
            ev(f"Series won ({an}-{bn})", f"{total['team_a_won']}-{total['team_b_won']}", f"{total['series']} series"))]))
        review.append(ReviewArea(focus="Rewatch their latest meeting", why=f"{h2h[0]['score']} on {h2h[0]['date']}."))
    else:
        sections.append(Section(heading="Head to head", items=[obs(
            "The teams have not met under the current filters.",
            ev("Series against each other", total["series"], "all matches in the current filters"))]))

    summary = (f"{an} vs {bn} ({scope_text}): {an} won {A['summary']['maps_won']} of {_n(A['summary']['maps'], 'map')}, "
               f"{bn} {B['summary']['maps_won']} of {B['summary']['maps']}. "
               + (f"The teams clearly differ in {len(clear)} of {d['round_metrics_compared']} round metrics"
                  f"{', led by' if len(clear) > 4 else ':'} "
                  f"{_join([_lower(m['metric']) + ' (' + m['clear_edge'] + ')' for m in clear[:4]])}." if clear else
                  f"They do not clearly differ in any of {d['round_metrics_compared']} round metrics."))
    return _finish(f"Matchup: {an} vs {bn}", summary, sections, review, TEAM_GAPS)
