"""Template mode: deterministic reports from the same tools, with no AI and no network calls.

Every sentence is assembled from tool output, so every figure is traceable by construction.
Interpretations are fixed rules (labelled as hypotheses), not judgement.
"""
from __future__ import annotations

import time
from collections.abc import Callable
from typing import Any

from app.assistant.claude import AssistantError, run_tool
from app.assistant.report import Evidence, Finding, ReviewArea, ScoutingReport, Section
from app.assistant.tools import DATA_LIMITS, TOOLS, ToolContext

Emit = Callable[[str, dict], None]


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
    return Evidence(label=label, value=str(value), sample=sample)


def obs(text: str, *evidence: Evidence) -> Finding:
    return Finding(kind="observation", text=text, evidence=list(evidence))


def hyp(text: str, *evidence: Evidence) -> Finding:
    return Finding(kind="hypothesis", text=text, evidence=list(evidence))


def _has(d: dict, *keys: str) -> bool:
    return all(d.get(k) is not None for k in keys)


def _join(parts: list[str]) -> str:
    return ", ".join(parts[:-1]) + (" and " if len(parts) > 1 else "") + parts[-1] if parts else ""


GAPS = DATA_LIMITS + ["Template mode applies fixed rules to the statistics; it does not watch VODs or weigh context "
                      "such as roster changes or patch differences."]


# ───────────────────────── team ─────────────────────────
WEAKNESS_READS = {
    "Pistol round win rate": "Pistol rounds look like a window to attack; review their pistol setups for repeated patterns.",
    "Eco / semi-eco round win rate": "They rarely steal rounds on low buys; full-saving against them carries less risk.",
    "Post-plant win rate": "Their post-plant setups may be beatable; prepare retakes for their most common sites.",
    "Retake win rate (defense after plant)": "Their retakes struggle; getting the plant down may matter more than usual.",
    "Win rate after conceding first blood": "They struggle to recover after losing the first duel; early aggression "
                                            "could snowball rounds.",
    "Opening kill share": "They lose the opening exchange more often than most; contesting early space may pay off.",
}


def team_report(ctx: ToolContext, team_id: str, emit: Emit, ledger: list[Any], scope_text: str) -> ScoutingReport:
    d = _call(ctx, "get_team_report", {"team_id": team_id}, emit, ledger)
    t, s = d["team"], d["summary"]
    name = t["name"]
    if not s.get("maps"):
        raise AssistantError(f"{name} has no maps in this scope. Widen the filters and try again.")
    sections: list[Section] = []
    review: list[ReviewArea] = []

    # Overall
    items = [obs(f"{name} won {s['maps_won']} of {s['maps']} maps ({s.get('map_win_pct')}%) and "
                 f"{s.get('round_win_pct')}% of {s['rounds_played']} rounds; series record "
                 f"{s.get('series_won', 0)}-{s.get('series_lost', 0)}.",
                 ev("Map win rate", f"{s.get('map_win_pct')}%", f"{s['maps']} maps"),
                 ev("Round win rate", f"{s.get('round_win_pct')}%", f"{s['rounds_played']} rounds"))]
    if _has(s, "atk_round_win_pct", "def_round_win_pct"):
        stronger = "attack" if s["atk_round_win_pct"] > s["def_round_win_pct"] else "defense"
        items.append(obs(f"Attack rounds won {s['atk_round_win_pct']}% ({s['atk_rounds']} rounds) and defense "
                         f"rounds {s['def_round_win_pct']}% ({s['def_rounds']} rounds); the {stronger} side is stronger.",
                         ev("Attack round win rate", f"{s['atk_round_win_pct']}%", f"{s['atk_rounds']} rounds"),
                         ev("Defense round win rate", f"{s['def_round_win_pct']}%", f"{s['def_rounds']} rounds")))
    if _has(s, "pistol_win_pct"):
        items.append(obs(f"Pistol rounds won {s['pistol_win_pct']}% of {s['pistols_played']}.",
                         ev("Pistol win rate", f"{s['pistol_win_pct']}%", f"{s['pistols_played']} pistol rounds")))
    sections.append(Section(heading="Overall profile", items=items))

    # Against the league
    metrics = d["round_metrics_vs_league"]
    flagged = [m for m in metrics if m.get("flag")]
    items = []
    for m in flagged:
        items.append(obs(f"{m['metric']}: {m['team_pct']}% against a league average of {m['league_pct']}% "
                         f"({m['n']} rounds), a statistically clear {m['flag']}.",
                         ev(m["metric"], f"{m['team_pct']}%", f"{m['n']} rounds"),
                         ev("League average", f"{m['league_pct']}%", "all teams in scope")))
    for m in [m for m in flagged if m["flag"] == "weakness" and m["metric"] in WEAKNESS_READS][:2]:
        items.append(hyp(WEAKNESS_READS[m["metric"]], ev(m["metric"], f"{m['team_pct']}%", f"{m['n']} rounds")))
    if not flagged:
        items.append(obs("No round metric differs from the league average with 90% confidence in this scope; the "
                         "largest gaps below are tendencies, not established strengths or weaknesses."))
        for m in sorted([m for m in metrics if m.get("diff_pp") is not None and m["n"] >= 50],
                        key=lambda m: -abs(m["diff_pp"]))[:3]:
            items.append(obs(f"{m['metric']}: {m['team_pct']}% vs league {m['league_pct']}% ({m['n']} rounds), "
                             f"not significant.", ev(m["metric"], f"{m['team_pct']}%", f"{m['n']} rounds")))
    sections.append(Section(heading="Against the league average", items=items))
    for m in [m for m in flagged if m["flag"] == "weakness"][:2]:
        review.append(ReviewArea(focus=f"Target their {m['metric'].lower()}",
                                 why=f"{m['team_pct']}% against a league average of {m['league_pct']}% over "
                                     f"{m['n']} rounds."))

    # Map pool
    maps = d["maps"]
    if maps:
        items = [obs("Most played maps: " + _join([f"{m['map']} ({m['maps']} maps, {m.get('map_win_pct')}% won)"
                                                   for m in maps[:3]]) + ".",
                     *[ev(f"{m['map']} map win rate", f"{m.get('map_win_pct')}%", f"{m['maps']} maps")
                       for m in maps[:3]])]
        solid = [m for m in maps if m["maps"] >= 4 and m.get("map_win_pct") is not None]
        if len(solid) >= 2:
            best = max(solid, key=lambda m: m["map_win_pct"])
            worst = min(solid, key=lambda m: m["map_win_pct"])
            items.append(obs(f"Best record (4+ maps): {best['map']} at {best['map_win_pct']}% of {best['maps']} maps; "
                             f"weakest: {worst['map']} at {worst['map_win_pct']}% of {worst['maps']} maps. Map samples "
                             f"this small swing a lot from one series to the next.",
                             ev(f"{best['map']} map win rate", f"{best['map_win_pct']}%", f"{best['maps']} maps"),
                             ev(f"{worst['map']} map win rate", f"{worst['map_win_pct']}%", f"{worst['maps']} maps")))
            comfort = next((m for m in solid if m["map_win_pct"] >= 50), None)  # solid keeps most-played order
            if comfort and comfort["map"] != worst["map"]:
                items.append(hyp(f"{comfort['map']} looks like a comfort pick (among their most played, with a winning "
                                 f"record) and {worst['map']} a possible ban or weak spot; confirm against their recent "
                                 f"veto history.",
                                 ev(f"{comfort['map']} map win rate", f"{comfort['map_win_pct']}%",
                                    f"{comfort['maps']} maps")))
        sections.append(Section(heading="Map pool", items=items))
        review.append(ReviewArea(focus=f"Prepare {maps[0]['map']}",
                                 why=f"Their most played map: {maps[0]['maps']} maps, "
                                     f"{maps[0].get('map_win_pct')}% won."))

    # Economy and sites
    items = [obs(f"{e['buy'].replace('-', ' ').capitalize()} rounds: won {e['won']} of {e['rounds']} ({e['win_pct']}%).",
                 ev(f"{e['buy']} win rate", f"{e['win_pct']}%", f"{e['rounds']} rounds"))
             for e in d["economy"] if e.get("buy") and e["rounds"] >= 20 and e.get("win_pct") is not None]
    for x in d["attack_plants_by_site"][:3]:
        items.append(obs(f"{x['map']} {x['site']} site: {x['plants']} plants, post-plant rounds won "
                         f"{x['post_plant_win_pct']}%.",
                         ev(f"{x['map']} {x['site']} post-plant win rate", f"{x['post_plant_win_pct']}%",
                            f"{x['plants']} plants")))
    if items:
        sections.append(Section(heading="Economy and site play", items=items))

    # Compositions and agents
    items = []
    for c in d["compositions"][:3]:
        items.append(obs(f"On {c['map']} they played {', '.join(c['agents'])} {c['played']} times and won {c['won']}.",
                         ev(f"{c['map']} composition", f"{c['won']} of {c['played']} won", f"{c['played']} maps")))
    if d["agents"]:
        items.append(obs("Most picked agents: " + _join([f"{a['agent']} ({a['picks']} picks)" for a in d["agents"][:5]])
                         + ".", *[ev(f"{a['agent']} picks", a["picks"], f"{a['wins']} won")
                                  for a in d["agents"][:3]]))
    if items:
        sections.append(Section(heading="Compositions and agents", items=items))
    if d["compositions"] and d["compositions"][0]["played"] >= 2:
        c = d["compositions"][0]
        review.append(ReviewArea(focus=f"Their {c['map']} composition ({', '.join(c['agents'])})",
                                 why=f"Their most repeated composition: {c['played']} maps, {c['won']} won."))

    # Players
    items = []
    regulars = [r for r in d["roster"] if r.get("rounds", 0) >= 200]
    if regulars:
        top = max(regulars, key=lambda r: r.get("adr") or 0)
        items.append(obs(f"{top['name']} leads the team in damage: {top.get('adr')} ADR and K/D {top.get('kd')} over "
                         f"{top['rounds']} rounds.", ev("ADR", top.get("adr"), f"{top['rounds']} rounds")))
        entry = max(regulars, key=lambda r: r.get("fkpr") or 0)
        items.append(obs(f"{entry['name']} takes the most opening kills ({entry.get('fkpr')} per round) and wins "
                         f"{entry.get('opening_win_pct')}% of their opening duels.",
                         ev("First kills per round", entry.get("fkpr"), f"{entry['rounds']} rounds"),
                         ev("Opening duel win rate", f"{entry.get('opening_win_pct')}%", f"{entry['rounds']} rounds")))
        items.append(hyp(f"{entry['name']} is likely their main entry threat; expect early contact through their side "
                         f"of the map."))
        review.append(ReviewArea(focus=f"Plan for {entry['name']}'s opening duels",
                                 why=f"{entry.get('fkpr')} first kills per round over {entry['rounds']} rounds."))
        sniper = max(regulars, key=lambda r: r.get("operator_rounds") or 0)
        if (sniper.get("operator_rounds") or 0) >= 20:
            items.append(obs(f"{sniper['name']} had the Operator in {sniper['operator_rounds']} of {sniper['rounds']} "
                             f"rounds.", ev("Operator rounds", sniper["operator_rounds"], f"{sniper['rounds']} rounds")))
    if items:
        sections.append(Section(heading="Key players", items=items))

    # Form
    form = d["recent_form"][:6]
    if form:
        wins = sum(f["won"] for f in form)
        sections.append(Section(heading="Recent form", items=[obs(
            f"Last {len(form)} maps: {wins} won, {len(form) - wins} lost - "
            + "; ".join(f"{f['map']} {f['score']} vs {f['opponent']} ({f['date']})" for f in form) + ".",
            *[ev(f"{f['map']} vs {f['opponent']}", f["score"], f["date"]) for f in form[:3]])]))

    n_flags = len(flagged)
    summary = (f"{name} in scope ({scope_text}): {s['maps']} maps, {s.get('map_win_pct')}% map win rate, "
               f"{s.get('round_win_pct')}% of rounds. {n_flags} round metric"
               f"{'s differ' if n_flags != 1 else ' differs'} from the league average with 90% confidence.")
    return ScoutingReport(title=f"Scouting report: {name}", summary=summary, sections=sections,
                          review_areas=review[:6], data_gaps=GAPS)


# ───────────────────────── player ─────────────────────────
TENDENCY_READS = {
    ("First kills per round", "higher"): "Looks for early opening duels; expect early contact through their position.",
    ("First deaths per round", "higher"): "Often the first to die; their early positions may be predictable or "
                                          "over-extended.",
    ("Opening duel win rate", "higher"): "Wins most of the opening duels they take; avoid giving them clean first "
                                         "contact.",
    ("Opening duel win rate", "lower"): "Loses more opening duels than role peers; challenging them early may pay off.",
    ("Share of deaths that were traded", "lower"): "Dies untraded more often than peers; may play isolated positions "
                                                   "worth isolating further.",
    ("Share of deaths that were traded", "higher"): "Plays close to teammates; their deaths are usually traded.",
    ("Ability casts per round", "higher"): "Utility-heavy player; their utility timings may reveal the team's plans.",
    ("Ability casts per round", "lower"): "Uses less utility than role peers; may save it for retakes or late rounds.",
}


def player_report(ctx: ToolContext, player_id: str, emit: Emit, ledger: list[Any], scope_text: str) -> ScoutingReport:
    d = _call(ctx, "get_player_report", {"player_id": player_id}, emit, ledger)
    p, tot = d["player"], d["totals"]
    name = p["name"]
    if not tot.get("rounds"):
        raise AssistantError(f"{name} has no rounds in this scope. Widen the filters and try again.")
    sections: list[Section] = []
    review: list[ReviewArea] = []
    role = d.get("main_role") or "unknown role"

    items = [obs(f"{name} ({p.get('team') or 'no current team'}) mainly plays {role}: {tot['maps']} maps and "
                 f"{tot['rounds']} rounds, K/D {tot.get('kd')}, {tot.get('adr')} ADR, KAST {tot.get('kast_pct')}%.",
                 ev("K/D", tot.get("kd"), f"{tot['rounds']} rounds"), ev("ADR", tot.get("adr"), f"{tot['rounds']} rounds"),
                 ev("KAST", f"{tot.get('kast_pct')}%", f"{tot['rounds']} rounds"))]
    if _has(tot, "fkpr", "fdpr"):
        items.append(obs(f"Opening duels: {tot['first_kills']} first kills and {tot['first_deaths']} first deaths "
                         f"({tot.get('opening_win_pct')}% won).",
                         ev("Opening duel win rate", f"{tot.get('opening_win_pct')}%",
                            f"{tot['first_kills']} first kills, {tot['first_deaths']} first deaths")))
    sections.append(Section(heading="Profile", items=items))

    items = []
    notable = [x for x in d["tendencies_vs_role"] if x["direction"] != "similar"]
    for x in notable:
        unit = "%" if x["unit"] == "%" else ""
        items.append(obs(f"{x['metric']}: {x['player']}{unit} against a {x['peer_group']} average of "
                         f"{x['role_average']}{unit} ({x['relative_diff_pct']:+}% relative).",
                         ev(x["metric"], f"{x['player']}{unit}", f"{x['rounds']} rounds"),
                         ev(f"{x['peer_group']} average", f"{x['role_average']}{unit}", "same role, same scope")))
        read = TENDENCY_READS.get((x["metric"], x["direction"]))
        if read:
            items.append(hyp(read))
    if not notable and d["tendencies_vs_role"]:
        items.append(obs(f"No tendency is 15% or more away from the {role} average; a statistically typical profile."))
    if items:
        sections.append(Section(heading=f"Tendencies against other {role}s", items=items))
    if notable:
        top = notable[0]
        review.append(ReviewArea(focus=top["metric"],
                                 why=f"{top['player']} against a {top['peer_group']} average of {top['role_average']} "
                                     f"({top['relative_diff_pct']:+}%)."))

    items = []
    if d["agents"]:
        items.append(obs("Agent pool: " + _join([f"{a['agent']} ({a.get('maps')} maps, K/D {a.get('kd')})"
                                                 for a in d["agents"][:4]]) + ".",
                         *[ev(f"{a['agent']} K/D", a.get("kd"), f"{a.get('maps')} maps, {a.get('rounds')} rounds")
                           for a in d["agents"][:2]]))
        review.append(ReviewArea(focus=f"Their {d['agents'][0]['agent']} play",
                                 why=f"Most played agent: {d['agents'][0].get('maps')} maps."))
    solid = [m for m in d["maps"] if m.get("rounds", 0) >= 48 and m.get("adr") is not None]
    if len(solid) >= 2:
        best, worst = max(solid, key=lambda m: m["adr"]), min(solid, key=lambda m: m["adr"])
        items.append(obs(f"Strongest map by damage: {best['map']} ({best['adr']} ADR over {best['rounds']} rounds); "
                         f"weakest: {worst['map']} ({worst['adr']} ADR over {worst['rounds']} rounds).",
                         ev(f"{best['map']} ADR", best["adr"], f"{best['rounds']} rounds"),
                         ev(f"{worst['map']} ADR", worst["adr"], f"{worst['rounds']} rounds")))
    sides = {x.get("side"): x for x in d["sides"]}
    if "attacker" in sides and "defender" in sides:
        a, df = sides["attacker"], sides["defender"]
        items.append(obs(f"Attack: K/D {a.get('kd')}, {a.get('adr')} ADR over {a['rounds']} rounds. Defense: K/D "
                         f"{df.get('kd')}, {df.get('adr')} ADR over {df['rounds']} rounds.",
                         ev("Attack ADR", a.get("adr"), f"{a['rounds']} rounds"),
                         ev("Defense ADR", df.get("adr"), f"{df['rounds']} rounds")))
    if items:
        sections.append(Section(heading="Agents, maps and sides", items=items))

    if (tot.get("operator_rounds") or 0) >= 20:
        op = _call(ctx, "get_operator_profile", {"player_id": player_id}, emit, ledger)
        sm = op["summary"]
        items = [obs(f"Had the Operator in {sm.get('op_rounds')} rounds ({sm.get('op_round_share_pct')}% of their "
                     f"rounds) for {sm.get('op_kills')} Operator kills; won {sm.get('op_round_win_pct')}% of those rounds.",
                     ev("Operator rounds", sm.get("op_rounds"), f"{sm.get('rounds')} rounds"),
                     ev("Win rate with the Operator", f"{sm.get('op_round_win_pct')}%", f"{sm.get('op_rounds')} rounds"))]
        for z in op["kill_zones"][:3]:
            items.append(obs(f"{z['map']} ({z['side']}): {z['kills']} Operator kills from {z['zone']} "
                             f"({z.get('share_pct')}% of their Operator kills there).",
                             ev("Operator kills", z["kills"], f"{z['map']}, {z['side']}")))
        if op["kill_zones"]:
            z = op["kill_zones"][0]
            items.append(hyp(f"{z['zone']} on {z['map']} looks like a favoured Operator angle; check it in VOD and "
                             f"plan utility for it."))
            review.append(ReviewArea(focus=f"Operator angle: {z['map']} {z['zone']}",
                                     why=f"{z['kills']} of their Operator kills came from there."))
        sections.append(Section(heading="Operator", items=items))

    summary = (f"{name}, {role} for {p.get('team') or 'no current team'}, in scope ({scope_text}): "
               f"{tot['rounds']} rounds, K/D {tot.get('kd')}, {tot.get('adr')} ADR. "
               f"{len(notable)} tendenc{'ies' if len(notable) != 1 else 'y'} stand out against role peers.")
    return ScoutingReport(title=f"Player report: {name}", summary=summary, sections=sections,
                          review_areas=review[:6], data_gaps=GAPS)


# ───────────────────────── compare ─────────────────────────
def compare_report(ctx: ToolContext, a_id: str, b_id: str, emit: Emit, ledger: list[Any],
                   scope_text: str) -> ScoutingReport:
    d = _call(ctx, "compare_teams", {"team_a_id": a_id, "team_b_id": b_id}, emit, ledger)
    A, B = d["team_a"], d["team_b"]
    an, bn = A["name"], B["name"]
    sa, sb = A["summary"], B["summary"]
    sections: list[Section] = []
    review: list[ReviewArea] = []

    sections.append(Section(heading="Overall", items=[
        obs(f"{t['name']}: {t['summary'].get('maps', 0)} maps, {t['summary'].get('map_win_pct')}% map win rate, "
            f"{t['summary'].get('round_win_pct')}% of rounds.",
            ev("Map win rate", f"{t['summary'].get('map_win_pct')}%", f"{t['summary'].get('maps', 0)} maps"))
        for t in (A, B)]))

    edges = [m for m in d["round_metrics"] if abs(m["gap_a_minus_b_pp"]) >= 5 and min(m["a_n"], m["b_n"]) >= 30]
    edges.sort(key=lambda m: -abs(m["gap_a_minus_b_pp"]))
    items = []
    for m in edges[:6]:
        leader = an if m["gap_a_minus_b_pp"] > 0 else bn
        items.append(obs(f"{m['metric']}: {an} {m['a_pct']}% ({m['a_n']} rounds) vs {bn} {m['b_pct']}% "
                         f"({m['b_n']} rounds); {leader} ahead by {abs(m['gap_a_minus_b_pp'])} points.",
                         ev(f"{an}", f"{m['a_pct']}%", f"{m['a_n']} rounds"),
                         ev(f"{bn}", f"{m['b_pct']}%", f"{m['b_n']} rounds")))
    if edges:
        m = edges[0]
        leader = an if m["gap_a_minus_b_pp"] > 0 else bn
        items.append(hyp(f"The {m['metric'].lower()} gap is the clearest statistical difference in this matchup and "
                         f"may favour {leader}; check whether it holds on the maps likely to be played."))
        review.append(ReviewArea(focus=m["metric"], why=f"{an} {m['a_pct']}% vs {bn} {m['b_pct']}%."))
    else:
        items.append(obs("No round metric differs by 5 points or more with at least 30 rounds for both teams."))
    sections.append(Section(heading="Where the numbers differ", items=items))

    shared = [m for m in d["map_matrix"] if m["a"].get("maps", 0) >= 3 and m["b"].get("maps", 0) >= 3
              and m["a"].get("map_win_pct") is not None and m["b"].get("map_win_pct") is not None]
    if shared:
        shared.sort(key=lambda m: -abs(m["a"]["map_win_pct"] - m["b"]["map_win_pct"]))
        items = [obs(f"{m['map']}: {an} won {m['a']['map_win_pct']}% of {m['a']['maps']} maps, {bn} "
                     f"{m['b']['map_win_pct']}% of {m['b']['maps']}.",
                     ev(f"{an} on {m['map']}", f"{m['a']['map_win_pct']}%", f"{m['a']['maps']} maps"),
                     ev(f"{bn} on {m['map']}", f"{m['b']['map_win_pct']}%", f"{m['b']['maps']} maps"))
                 for m in shared[:5]]
        a_best = max(shared, key=lambda m: m["a"]["map_win_pct"] - m["b"]["map_win_pct"])
        b_best = min(shared, key=lambda m: m["a"]["map_win_pct"] - m["b"]["map_win_pct"])
        if a_best["map"] != b_best["map"]:
            items.append(hyp(f"In a veto, {an} would likely want {a_best['map']} and {bn} {b_best['map']}, the maps "
                             f"with the widest record gap in each team's favour. These are small map samples; weigh "
                             f"recent vetoes more."))
        sections.append(Section(heading="Map matchups (3+ maps each)", items=items))
        review.append(ReviewArea(focus=f"Veto plan around {shared[0]['map']}",
                                 why=f"Widest record gap among maps both teams play: {an} "
                                     f"{shared[0]['a']['map_win_pct']}% vs {bn} {shared[0]['b']['map_win_pct']}%."))

    h2h = d["head_to_head"]
    if h2h:
        wins_a = sum(h["winner"] == an for h in h2h)
        wins_b = sum(h["winner"] == bn for h in h2h)
        sections.append(Section(heading="Head to head", items=[obs(
            f"{len(h2h)} series in scope: {an} won {wins_a}, {bn} won {wins_b}. Latest: "
            + "; ".join(f"{h['score']} ({h['date']})" for h in h2h[:3]) + ".",
            ev(f"Series won ({an}-{bn})", f"{wins_a}-{wins_b}", f"{len(h2h)} series"))]))
    else:
        sections.append(Section(heading="Head to head", items=[obs("The teams have not met in this scope.")]))

    summary = (f"{an} vs {bn} in scope ({scope_text}): {sa.get('map_win_pct')}% vs {sb.get('map_win_pct')}% map win "
               f"rate; {len(edges)} round metric{'s' if len(edges) != 1 else ''} differ by 5 points or more.")
    return ScoutingReport(title=f"Matchup: {an} vs {bn}", summary=summary, sections=sections,
                          review_areas=review[:6], data_gaps=GAPS)
