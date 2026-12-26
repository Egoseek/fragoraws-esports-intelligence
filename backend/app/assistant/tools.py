"""Read-only data tools for the scouting assistant.

Each tool wraps an analytics endpoint (through its cached route handler) and returns a
compact, JSON-ready dict written to be quoted:
  * rates are percentages with one decimal in keys ending `_pct` (52.3 means 52.3%);
  * every rate sits in the same object as the sample it was computed on (rounds, maps, casts), which is
    also how the evidence check finds it again (app/assistant/report.py);
  * maps, agents, abilities and weapons carry display names, not feed ids;
  * lists are trimmed to what a scouting report needs.
Tools are bound to the request's scope (circuit, dates, event); some also take a map.
"""
from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import timedelta
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.routes import analytics as api
from app.scope import Scope
from app.services.reliability import design_effects
from app.services.rounds import METRIC_LABELS
from app.stats import compare_rates

# Fractions (0-1) in the service output; the tools publish them as percentages.
FRACTIONS = {
    "kast", "opening_win_rate", "hs_kill_pct", "head_hit_pct", "traded_death_pct", "map_win_rate",
    "round_win_rate", "atk_round_win_rate", "def_round_win_rate", "pistol_win_rate", "first_kill_rate",
    "plant_rate", "win_rate", "rate", "op_round_share", "op_round_win_rate", "op_round_survival", "share",
    "atk_share", "atk_first_kill_share", "pick_rate", "post_plant_atk_win_rate", "pistol_atk_win_rate",
    "share_of_side_rounds", "operator_round_share",
}
CIRCUITS = {"all": "all circuits", "vct": "VCT", "gc": "Game Changers"}
WIN_TYPES = {"opponentEliminated": "elimination", "bombExploded": "spike detonated", "bombDefused": "spike defused",
             "timeExpired": "time expired"}
SIDES = {"attacker": "attack", "defender": "defense"}
VERDICTS = {"above": "strength", "below": "weakness"}
SIG_RULE = ("flag is 'strength' or 'weakness' only when the 90% interval of the team's rate, widened because rounds on "
            "one map are related, excludes the average of the team's own circuit (needs n >= 20); null means the gap is "
            "not statistically distinguishable. With 13 metrics tested, about one flag per team can appear by chance")
EDGE_RULE = ("clear_edge names the team with the higher rate only when the 90% interval of the difference excludes "
             "zero; null means the two teams cannot be told apart on that metric")
MATCHUP_RULE = ("each matchup sets one team's metric against the metric of the other team that answers it; points_to "
                "is based on the flags of both teams, flags_agreeing (0-2) says how many support it, and 'both' means "
                "both are above or both below average. enough_rounds is false when at least one team has too few rounds "
                "there: that matchup is not judged. The tactical read is a hypothesis, not an observation")
TENDENCY_RULE = ("both figures count only maps on the player's main role. direction is 'higher' or 'lower' when the "
                 "player is at least 15% away from the role average (relative difference) and the 90% interval of "
                 "their figure excludes it; 'unclear' means a gap that large which this sample cannot confirm. Needs "
                 "100+ rounds on the role; n and n_unit are the sample of each figure")
CLUTCH_RULE = ("1vX = opponents alive when the player became the last one alive on their team. flag needs 20+ situations "
               "and is not given for 1v4 and 1v5, where wins are too rare to judge. league_pct = all players of the same "
               "circuit, in every role")
BUY_RULE = ("by the team's loadout: eco below 5,000 credits, semi-eco below 10,000, semi-buy below 20,000, full buy from "
            "20,000. A low buy is an eco or a semi-eco, never a semi-buy. Anti-eco = the team's own full buy against an "
            "eco or a semi-eco")
CIRCUIT_NOTE = ("Figures of 'all circuits' mix VCT and Game Changers rounds. Pass circuit to see only the circuit of the "
                "team you write about.")
RECENT_COMP_DAYS = 90
MIN_REGULAR_ROUNDS = 100  # a player needs this many rounds for the team to be planned around
DATA_LIMITS = [
    "Ability positions are where the caster stood when using it; GRID does not report where utility landed.",
    "In some events, player positions were logged only about once per second instead of about five times, so "
    "positions and zones there are less exact.",
    "No voice comms, crosshair placement or economy calls: buy types come from end-of-buy-phase loadout values.",
    "Sites and zones are inferred: sites from plant clusters named by public callouts, zones as the nearest callout.",
    "Dates are in UTC: an evening match in the Americas carries the date of the next day.",
]


def readable(feed_id: str | None) -> str | None:
    """GRID ids are lower-case with dashes: 'haven' -> 'Haven', 'recon-bolt' -> 'Recon Bolt'."""
    if not feed_id:
        return feed_id
    return " ".join(w[:1].upper() + w[1:] for w in re.split(r"[-_]", feed_id))


def pct(v: float | None) -> float | None:
    return None if v is None else round(v * 100, 1)


def _out_key(k: str) -> str:
    if k.endswith("_pct"):
        return k
    if k.endswith("_rate"):
        return k[:-5] + "_pct"
    return k + "_pct"


def pick(d: dict | None, *keys: str) -> dict:
    """Selected keys of a service row, fractions as percentages, missing values dropped."""
    out: dict[str, Any] = {}
    for k in keys:
        v = (d or {}).get(k)
        if v is None:
            continue
        if k in ("map", "side"):
            out[k] = SIDES.get(v) or readable(v)
        elif k in FRACTIONS and isinstance(v, (int, float)) and not isinstance(v, bool):
            out[_out_key(k)] = pct(v)
        else:
            out[k] = v
    return out


def day(v: Any) -> str | None:
    return str(v)[:10] if v else None


def describe_scope(scope: Scope) -> str:
    parts = [{"all": "all circuits", "vct": "VCT Americas and Masters", "gc": "Game Changers"}[scope.circuit]]
    if scope.event:
        parts.append(f"event '{scope.event}'")
    if scope.date_from or scope.date_to:
        both = scope.date_from and scope.date_to
        parts.append(f"dates {scope.date_from} to {scope.date_to}" if both else
                     f"dates from {scope.date_from}" if scope.date_from else f"dates up to {scope.date_to}")
    if scope.map:
        parts.append(f"map {readable(scope.map)}")
    parts.append("including games GRID marked invalid" if scope.include_invalid else "valid games only")
    return ", ".join(parts)


@dataclass
class ToolContext:
    db: Session
    scope: Scope

    def with_map(self, map_name: str | None) -> Scope:
        return self.scope.model_copy(update={"map": map_name.lower()}) if map_name else self.scope

    def with_circuit(self, circuit: str) -> Scope:
        """A circuit asked for by a tool call narrows "all circuits"; it never overrides the user's own filter."""
        return self.scope.model_copy(update={"circuit": circuit}) if self.scope.circuit == "all" else self.scope

    def agent(self, agent_id: str | None) -> str | None:
        names = {a["id"]: a["name"] for a in api.get_filters(db=self.db)["agents"]}
        return names.get(agent_id or "") or readable(agent_id)

    def agents(self, ids: list[str] | None) -> list[str]:
        return [self.agent(a) or a for a in ids or []]


# ───────────────────────── argument models ─────────────────────────
class Args(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class SearchArgs(Args):
    query: str = Field(min_length=1, max_length=60, description="Name or part of a name, case-insensitive")


class TeamArgs(Args):
    team_id: str = Field(min_length=1, max_length=64, description="Team id from find_teams")
    map: str | None = Field(None, max_length=24, description="Optional map name (e.g. 'ascent') to restrict to")


class PlayerArgs(Args):
    player_id: str = Field(min_length=1, max_length=64, description="Player id from find_players")
    map: str | None = Field(None, max_length=24, description="Optional map name to restrict to")


class CompareArgs(Args):
    team_a_id: str = Field(min_length=1, max_length=64, description="First team id")
    team_b_id: str = Field(min_length=1, max_length=64, description="Second team id")


Circuit = Literal["all", "vct", "gc"]
CIRCUIT_ARG = "Only this circuit: 'vct' or 'gc' (Game Changers). Use the circuit of the team you write about"


class MapArgs(Args):
    map: str = Field(min_length=2, max_length=24, description="Map name, e.g. 'haven'")
    circuit: Circuit = Field("all", description=CIRCUIT_ARG)


class UtilityArgs(Args):
    team_id: str | None = Field(None, max_length=64, description="Restrict to one team")
    player_id: str | None = Field(None, max_length=64, description="Restrict to one player")
    side: Literal["attacker", "defender"] | None = Field(None, description="Restrict to one side")


class OperatorArgs(Args):
    player_id: str | None = Field(None, max_length=64, description="One player's Operator profile")
    team_id: str | None = Field(None, max_length=64, description="Without player_id: the league board for this team")


class MatchesArgs(Args):
    team_id: str | None = Field(None, max_length=64, description="Matches of this team")
    opponent_id: str | None = Field(None, max_length=64, description="Only matches against this team")
    limit: int = Field(10, ge=1, le=25, description="Number of series, most recent first")


class LeagueArgs(Args):
    circuit: Circuit = Field("all", description=CIRCUIT_ARG)


# ───────────────────────── tools ─────────────────────────
def find_teams(ctx: ToolContext, a: SearchArgs) -> dict:
    q = a.query.lower()
    hits = [t for t in api.get_filters(db=ctx.db)["teams"] if q in t["name"].lower()]
    hits.sort(key=lambda t: (t["name"].lower() != q, not t["name"].lower().startswith(q), t["name"].lower()))
    out: dict[str, Any] = {"query": a.query,
                           "teams": [{"team_id": t["id"], "name": t["name"], "circuit": t["circuit"]} for t in hits[:8]]}
    if not hits:
        out["note"] = "No team matches. Try a shorter part of the name."
    return out


def find_players(ctx: ToolContext, a: SearchArgs) -> dict:
    q = a.query.lower()
    hits = [p for p in api.get_filters(db=ctx.db)["players"] if q in p["name"].lower()]
    hits.sort(key=lambda p: (p["name"].lower() != q, not p["name"].lower().startswith(q), -p["maps"]))
    out: dict[str, Any] = {"query": a.query, "players": [
        {"player_id": p["id"], "name": p["name"], "team": p["team_name"], "team_id": p["team_id"], "maps": p["maps"]}
        for p in hits[:8]]}
    if not hits:
        out["note"] = "No player matches. Try a shorter part of the name."
    return out


def _metric_table(metrics: dict, base: dict, flags: dict[str, str]) -> list[dict]:
    out = []
    for key, label in METRIC_LABELS.items():
        m, b = metrics.get(key), base.get(key) or {}
        if not m or m.get("rate") is None:
            continue
        row = {"metric": label, "team_pct": pct(m["rate"]), "successes": m["successes"], "n": m["n"],
               "league_pct": pct(b.get("rate")), "flag": flags.get(key)}
        if b.get("rate") is not None:
            row["diff_pp"] = round((m["rate"] - b["rate"]) * 100, 1)
        out.append(row)
    return out


def team_report(ctx: ToolContext, a: TeamArgs) -> dict:
    p = api.get_team(db=ctx.db, scope=ctx.with_map(a.map), team_id=a.team_id)
    t = p["team"]
    flags = {x["metric"]: x["verdict"] for x in p["strengths_weaknesses"]}
    # The current line-up first, then the others by rounds played for this team.
    roster = sorted(p["roster"], key=lambda r: (not r["recent_maps"], -r["rounds"]))[:9]
    attack, defense = p["round_metrics"].get("atk_round_win"), p["round_metrics"].get("def_round_win")
    # Compositions the team still plays come first: an old favorite says little about the next match.
    newest = p["form"][0]["scheduled_start"] if p["form"] else None
    comps = [{"map": readable(c["map"]), "agents": ctx.agents(c["composition"]), "played": c["played"], "won": c["won"],
              "win_pct": pct(c["win_rate"]), "last_played": day(c["last_played"]),
              "recent": newest - c["last_played"] <= timedelta(days=RECENT_COMP_DAYS)} for c in p["compositions"]]
    sides = None
    if attack and defense:
        better = compare_rates(attack["successes"], attack["n"], defense["successes"], defense["n"],
                               design_effect=design_effects(ctx.db)["atk_round_win"])
        sides = {"attack_pct": pct(attack["rate"]), "attack_rounds": attack["n"], "defense_pct": pct(defense["rate"]),
                 "defense_rounds": defense["n"], "clearly_better_side": {"first": "attack", "second": "defense"}.get(better)}
    metrics = _metric_table(p["round_metrics"], p["baseline_metrics"], flags)
    return {
        "team": {"team_id": t["id"], "name": t["name"], "circuit": CIRCUITS.get(t["circuit"], t["circuit"]),
                 "first_seen": day(t["first_seen"]), "last_seen": day(t["last_seen"]), "map_filter": readable(a.map)},
        "summary": {**pick(p["summary"], "maps", "maps_won", "map_win_rate", "series_won", "series_lost",
                           "rounds_played", "round_win_rate", "atk_rounds", "atk_round_win_rate", "def_rounds",
                           "def_round_win_rate", "pistols_played", "pistol_win_rate", "plant_rate", "kd"),
                    "maps_lost": p["summary"]["maps"] - p["summary"]["maps_won"],
                    "series": p["summary"]["series_won"] + p["summary"]["series_lost"]},
        "sides": sides,
        "round_metrics_vs_league": metrics,
        "round_metrics_compared": len(metrics),
        "round_metrics_with_flag": sum(m["flag"] is not None for m in metrics),
        "league": f"average of all {CIRCUITS[p['baseline_circuit']]} teams in scope" + (f" on {readable(a.map)}" if a.map else ""),
        "significance_rule": SIG_RULE,
        "maps": [{**pick(m, "map", "maps", "maps_won", "map_win_rate", "rounds_played", "round_win_rate", "atk_rounds",
                         "atk_round_win_rate", "def_rounds", "def_round_win_rate", "pistols_played", "pistol_win_rate",
                         "plant_rate"),
                  "maps_lost": m["maps"] - m["maps_won"], "last_played": day(m["last_played"]),
                  "in_current_rotation": m["in_rotation"]} for m in sorted(p["maps"], key=lambda m: -m["maps"])],
        "map_rule": "in_current_rotation = the circuit still played the map in the last 45 days of the data",
        "economy": [{"buy": e.get("buy"), "rounds": e["n"], "won": e["won"], "win_pct": pct(e["rate"])}
                    for e in p["economy"]],
        "economy_rule": BUY_RULE,
        "round_outcomes": {k: [{"how": WIN_TYPES.get(e.get("win_type"), e.get("win_type")), "rounds": e["n"],
                                f"rounds_{k}": sum(x["n"] for x in p["win_types"][k])}
                               for e in p["win_types"][k]] for k in ("won", "lost")},
        "attack_plants_by_site": [
            {"map": readable(x["map"]), "site": x["site"], "plants": x["n"], "rounds_won": x["won"],
             "post_plant_win_pct": pct(x["rate"])} for x in sorted(p["sites"]["attack"], key=lambda x: -x["n"])[:12]],
        "defending_opponent_plants_by_site": [
            {"map": readable(x["map"]), "site": x["site"], "opponent_plants": x["n"], "rounds_won": x["won"],
             "win_pct": pct(x["rate"])} for x in sorted(p["sites"]["defense"], key=lambda x: -x["n"])[:12]],
        "site_rule": "get_map_overview has the average of the circuit for each site",
        "compositions": sorted(comps, key=lambda c: (not c["recent"], -c["played"]))[:8],
        "composition_rule": f"recent = played in the {RECENT_COMP_DAYS} days before the team's latest map",
        "agents": [{"agent": x["name"], "role": x["role"], "picks": x["picks"], "wins": x["wins"]}
                   for x in p["agents"][:10]],
        "roster_rule": f"recent_maps = maps played among the team's latest {p['roster_recent_maps']} on any map; 0 means "
                       f"the player may have left the line-up; name leaders only among players with {MIN_REGULAR_ROUNDS}+ rounds",
        "roster": [{"player_id": r["player_id"], "name": r["name"], "main_agents": ctx.agents(r["agents"][:4]),
                    "recent_maps": r["recent_maps"], "last_played": day(r["last_played"]),
                    # The sample of the opening rate is the player's opening duels, not their rounds.
                    "opening_duels": r["first_kills"] + r["first_deaths"],
                    **pick(r, "maps", "rounds", "kd", "adr", "kast", "kpr", "fkpr", "fdpr", "first_kills",
                           "first_deaths", "opening_win_rate", "hs_kill_pct", "traded_death_pct", "operator_rounds",
                           "casts_per_round")} for r in roster],
        "recent_form": [{"date": day(f["scheduled_start"]), "event": f["event"], "map": readable(f["map"]),
                         "opponent": f["opponent_name"], "score": f"{f['score']}-{f['opp_score']}", "won": f["won"]}
                        for f in p["form"][:10]],
    }


def player_report(ctx: ToolContext, a: PlayerArgs) -> dict:
    p = api.get_player(db=ctx.db, scope=ctx.with_map(a.map), player_id=a.player_id)
    pl = p["player"]
    teams = [{"team": t["name"], "team_id": t["team_id"], "rounds": t["rounds"], "last_played": day(t["last_played"])}
             for t in p["teams"]]
    tendencies = []
    for x in p["tendencies"]:
        is_rate = x["metric"] in FRACTIONS
        tendencies.append({
            "metric": x["label"],
            "unit": "%" if is_rate else ("damage per round" if x["metric"] == "adr" else "per round"),
            "player": pct(x["value"]) if is_rate else x["value"],
            "role_average": pct(x["peer_value"]) if is_rate else round(x["peer_value"], 3),
            "relative_diff_pct": round(x["relative_diff"] * 100, 1), "direction": x["direction"],
            "n": x["n"], "n_unit": x["unit"]})
    return {
        "player": {"player_id": pl["id"], "name": pl["name"],
                   "team": teams[0]["team"] if teams else pl["latest_team_name"],
                   "team_id": teams[0]["team_id"] if teams else pl["latest_team_id"], "other_names": pl["other_names"],
                   "last_seen": day(pl["last_seen"]), "map_filter": readable(a.map)},
        "teams_in_scope": teams,
        "main_role": p["main_role"],
        "compared_with": f"{CIRCUITS[p['baseline_circuit']]} players in the same role",
        "totals": {"opening_duels": p["totals"]["first_kills"] + p["totals"]["first_deaths"],
                   **pick(p["totals"], "maps", "maps_won", "rounds", "kills", "deaths", "assists", "kd", "adr", "kast",
                          "kpr", "fkpr", "fdpr", "first_kills", "first_deaths", "opening_win_rate", "hs_kill_pct",
                          "traded_death_pct", "trade_kills", "multikill_rounds", "operator_kills", "operator_rounds",
                          "casts_per_round", "plants", "defuses")},
        "tendencies_vs_role": tendencies,
        "tendency_rule": TENDENCY_RULE,
        "agents": [{"agent": x["agent_name"], "role": x["role"],
                    **pick(x, "maps", "rounds", "win_rate", "kd", "adr", "kast", "fkpr", "fdpr")}
                   for x in sorted(p["agents"], key=lambda x: -x["rounds"])[:6]],
        "maps": [pick(m, "map", "maps", "rounds", "win_rate", "kd", "adr", "kast", "fkpr", "fdpr")
                 for m in sorted(p["maps"], key=lambda m: -m["rounds"])],
        "sides": [pick(s, "side", "rounds", "kd", "adr", "kast", "round_win_rate", "operator_round_share")
                  for s in p["sides"]],
        "weapons": [{"weapon": readable(w["weapon"]), "kills": w["kills"], "headshot_kills": w["headshots"],
                     "first_kills": w["first_kills"]} for w in p["weapons"][:6]],
        "abilities": [{"ability": readable(x["ability"]), "agent": ctx.agent(x["agent_id"]), "key": x["slot"],
                       "casts": x["casts"], "per_round": x["per_round"],
                       "buy_phase_pct": round(100 * x["buy_casts"] / max(1, x["casts"]), 1)} for x in p["abilities"][:8]],
        "ability_rule": "per_round of an ability includes the buy phase; casts_per_round of the player does not",
        "clutches": [{"situation": f"1v{c['opponents']}", "won": c["player"]["successes"], "n": c["player"]["n"],
                      "win_pct": pct(c["player"]["rate"]), "league_pct": pct(c["league"]["rate"]),
                      "flag": VERDICTS.get(c["verdict"]) if c["opponents"] <= 3 else None}
                     for c in p["clutch"] if c["player"]["n"]],
        "clutch_rule": CLUTCH_RULE,
        "recent_series": [{"date": day(x["date"]), "event": x["event"], "opponent": x["opponent"],
                           **pick(x, "rounds", "kd", "adr", "kast", "fkpr")} for x in p["trend"][-8:]],
    }


def _side(m: dict, league: float | None, flag: str | None) -> dict:
    return {"pct": pct(m["rate"]), "successes": m["successes"], "n": m["n"], "league_pct": pct(league), "flag": flag}


def compare_teams(ctx: ToolContext, a: CompareArgs) -> dict:
    c = api.get_team_compare(db=ctx.db, scope=ctx.scope, a=a.team_a_id, b=a.team_b_id)
    prep = api.get_prep(db=ctx.db, scope=ctx.scope, us=a.team_a_id, them=a.team_b_id)
    ta, tb = c["teams"]
    edge = {"first": ta["name"], "second": tb["name"], "us": ta["name"], "them": tb["name"], "clash": "both"}
    metrics = []
    for key, label in METRIC_LABELS.items():
        gap = c["gaps"].get(key)
        if not gap:
            continue
        sides = {}
        for side, t in (("a", ta), ("b", tb)):
            flags = {x["metric"]: x["verdict"] for x in t["strengths_weaknesses"]}
            sides[side] = _side(t["round_metrics"][key], (t["baseline_metrics"].get(key) or {}).get("rate"), flags.get(key))
        metrics.append({"metric": label, **sides, "n_a": sides["a"]["n"], "n_b": sides["b"]["n"], "gap_a_minus_b_pp": round(gap["diff"] * 100, 1),
                        "gap_interval_pp": [round(gap["low"] * 100, 1), round(gap["high"] * 100, 1)],
                        "clear_edge": edge.get(gap["verdict"])})
    matchups = [{"situation": m["title"],
                 "a": {"metric": m["us"]["label"], **_side(m["us"], m["us"]["league"], VERDICTS.get(m["us"]["verdict"]))},
                 "b": {"metric": m["them"]["label"], **_side(m["them"], m["them"]["league"], VERDICTS.get(m["them"]["verdict"]))},
                 "enough_rounds": m["lean"] != "unknown", "points_to": edge.get(m["lean"]),
                 "flags_agreeing": m["signals"], "read": m["read"]}
                for m in prep["matchups"]]
    keys = ("maps", "maps_won", "map_win_rate", "rounds_played", "round_win_rate", "atk_rounds", "atk_round_win_rate",
            "def_rounds", "def_round_win_rate", "pistols_played", "pistol_win_rate", "plant_rate")
    map_edge = {m["map"]: m for m in prep["maps"]}
    names = {ta["team_id"]: ta["name"], tb["team_id"]: tb["name"]}
    met = prep["head_to_head"]
    same_teams = [h for h in met if all(x["same"] == 5 for x in h["lineups"])]

    def lineup(x: dict) -> str:
        then = "the five of their latest map" if x["same"] == 5 else f"{x['same']} of the five of their latest map"
        return then + (f", also {', '.join(x['others'])}" if x["others"] else "")

    def team(t: dict, p: dict) -> dict:
        op = p["operator"]
        return {"team_id": t["team_id"], "name": t["name"], "summary": pick(t["summary"], *keys, "kd"),
                "last_played": day(p["last_played"]), "compared_with": f"{CIRCUITS[t['baseline_circuit']]} average",
                "operator_presence": {"rounds_with_operator": op["team"]["with_op"], "team_rounds": op["team"]["team_rounds"],
                                      "pct": pct(op["team"]["op_round_share"]),
                                      "league_pct": pct(op["league"]["op_round_share"])}}

    return {
        "team_a": team(ta, prep["us"]),
        "team_b": team(tb, prep["them"]),
        "matchups": matchups,
        "matchup_rule": MATCHUP_RULE,
        "matchups_compared": len(matchups),
        "matchups_with_flag": sum(m["points_to"] is not None for m in matchups),
        "matchups_without_clear_edge": sum(m["enough_rounds"] and m["points_to"] is None for m in matchups),
        "matchups_with_too_few_rounds": sum(not m["enough_rounds"] for m in matchups),
        "round_metrics": metrics,
        "round_metrics_compared": len(metrics),
        "round_metrics_without_clear_edge": sum(m["clear_edge"] is None for m in metrics),
        "round_metrics_with_clear_edge": sum(m["clear_edge"] is not None for m in metrics),
        "significance_rule": SIG_RULE,
        "edge_rule": EDGE_RULE,
        "map_matrix": [{"map": readable(m["map"]), "a": pick(m["a"], *keys), "b": pick(m["b"], *keys),
                        "clear_edge": edge.get(map_edge[m["map"]]["edge"]),
                        "in_current_rotation": map_edge[m["map"]]["in_rotation"]} for m in c["map_matrix"]],
        "map_note": "The feed has no map picks or bans. clear_edge compares round win rates (3+ maps each).",
        "head_to_head_total": {"series": len(met), "team_a_won": sum(h["winner_team_id"] == ta["team_id"] for h in met),
                               "team_b_won": sum(h["winner_team_id"] == tb["team_id"] for h in met)},
        "head_to_head_with_both_latest_lineups": {
            "series": len(same_teams), "team_a_won": sum(h["winner_team_id"] == ta["team_id"] for h in same_teams),
            "team_b_won": sum(h["winner_team_id"] == tb["team_id"] for h in same_teams)},
        "head_to_head": [{"date": day(h["scheduled_start"]), "event": h["event"],
                          "score": f"{h['team1_name']} {h['team1_score']}-{h['team2_score']} {h['team2_name']}",
                          "winner": names.get(h["winner_team_id"], h["winner_team_id"]),
                          "lineups": {names[x["team_id"]]: lineup(x) for x in h["lineups"]},
                          "maps": [f"{readable(x['map'])} {x['team1_score']}-{x['team2_score']}" for x in h.get("maps", [])
                                   if x.get("team1_score") is not None]}
                         for h in met[:10]],
    }


def map_overview(ctx: ToolContext, a: MapArgs) -> dict:
    scope = ctx.with_circuit(a.circuit).model_copy(update={"map": None})
    d = api.get_map(db=ctx.db, scope=scope, map_name=a.map.lower())
    s = d["summary"] or {}
    return {
        "map": readable(d["map"]),
        "circuits": CIRCUITS[scope.circuit],
        "summary": {**pick(s, "games", "rounds", "avg_rounds_per_game", "atk_round_win_rate", "pistol_atk_win_rate",
                           "plant_rate", "post_plant_atk_win_rate"),
                    "round_end_types": {WIN_TYPES.get(k, k): v for k, v in (s.get("win_types") or {}).items()}},
        "sites": [{"site": x["site"], "plants": x["plants"], "attack_won": x["atk_won"],
                   "post_plant_atk_win_pct": pct(x["post_plant_atk_win_rate"]),
                   "post_plant_def_win_pct": pct(1 - x["post_plant_atk_win_rate"]) if x["post_plant_atk_win_rate"] is not None else None,
                   "avg_plant_time_s": round(x["avg_plant_ms"] / 1000) if x.get("avg_plant_ms") else None}
                  for x in d["sites"]],
        "site_names": "public callouts" if d.get("site_label_source") == "callout" else "positional (A/B/C by location)",
        "teams_on_map": [{"team_id": t["team_id"], "name": t["name"], "circuit": CIRCUITS.get(t["circuit"]),
                          **pick(t, "maps", "map_win_rate", "rounds_played", "atk_rounds", "atk_round_win_rate",
                                 "def_rounds", "def_round_win_rate")}
                         for t in sorted(d["teams"], key=lambda t: -t["maps"])[:12]],
        "agents": [{"agent": x["name"], "role": x["role"], "picks": x["picks"], **pick(x, "pick_rate", "win_rate")}
                   for x in d["agents"][:10]],
        "compositions": [{"agents": ctx.agents(c["composition"]), "played": c["played"], "won": c["won"],
                          "win_pct": pct(c["win_rate"])} for c in d["compositions"][:5]],
        "fight_zones": [{"zone": z["zone"], "deaths": z["kills"], **pick(z, "share", "atk_share"),
                         "first_kills": z["first_kills"], **pick(z, "atk_first_kill_share")}
                        for z in d["zones"][:12]],
        "zone_note": "zone = nearest public callout to the victim's position; atk_share_pct = share of those kills made "
                     "by attackers",
        "circuit_note": CIRCUIT_NOTE,
    }


def utility_summary(ctx: ToolContext, a: UtilityArgs) -> dict:
    u = api.get_utility(db=ctx.db, scope=ctx.scope, team=a.team_id, player=a.player_id, agent=None, side=a.side)

    def step(s: str) -> str:
        agent, _, ability = s.partition(":")
        return f"{ctx.agent(agent)} {readable(ability)}"

    abilities = []
    for x in sorted(u["abilities"], key=lambda x: -x["casts"])[:15]:
        n = x["casts"] or 1
        abilities.append({
            "agent": x["agent_name"] or readable(x["agent_id"]), "ability": readable(x["ability"]), "key": x["slot"],
            "casts": x["casts"], "agent_rounds": x["agent_rounds"],
            "per_round": x["per_round"], "per_round_in_won_rounds": x["per_round_won"],
            "per_round_in_lost_rounds": x["per_round_lost"], "buy_phase_pct": round(100 * x["buy"] / n, 1),
            "after_plant_pct": round(100 * x["post_plant"] / n, 1), "on_attack_pct": round(100 * x["attack"] / n, 1),
            "casts_after_buy": x["live"] + x["post_plant"], "median_time_s": x["median_t_s"]})
    return {
        "filters": {"team_id": a.team_id, "player_id": a.player_id, "side": a.side},
        "abilities": abilities,
        "opening_patterns": [
            {"side": SIDES.get(o["side"], o["side"]), "rounds": o["rounds"], "won": o["won"],
             "first_two_abilities": ", then ".join(step(s) for s in o["sequence"].split(" > ")),
             **pick(o, "win_rate", "share_of_side_rounds"),
             "median_first_kill_s": round(o["median_first_kill_ms"] / 1000, 1) if o.get("median_first_kill_ms") else None}
            for o in u["opening_patterns"][:8]],
        "recent_series": [{"date": day(x["scheduled_start"]), "event": x["event"], "player_rounds": x["player_rounds"],
                           "casts_per_player_round": x["casts_per_player_round"]} for x in u["per_series"][-8:]],
        "notes": ["median_time_s is the median over casts_after_buy, in seconds after the buy phase ended; casts in the "
                  "buy phase (buy_phase_pct) are not part of it.",
                  "per_round counts uses from the buy phase until the round is decided.",
                  "opening_patterns: the first two abilities the team used after the buy phase in a round, with the "
                  "round win rate.", DATA_LIMITS[0]],
    }


def operator_profile(ctx: ToolContext, a: OperatorArgs) -> dict:
    keys = ("rounds", "op_rounds", "op_round_share", "op_kills", "op_first_kills", "op_kills_per_op_round",
            "op_round_kd", "op_round_win_rate", "op_round_survival")
    if a.player_id:
        d = api.get_player_operator(db=ctx.db, scope=ctx.scope, player_id=a.player_id)
        return {
            "player": {"player_id": d["player"]["id"], "name": d["player"]["name"]},
            "summary": pick(d["summary"], *keys),
            "by_map": [{"map": readable(m["key"]), **pick(m, *keys)}
                       for m in sorted(d["maps"], key=lambda m: -m["op_rounds"])],
            "by_side": [{"side": SIDES.get(s["key"], s["key"]), **pick(s, *keys)} for s in d["sides"]],
            "kill_zones": [{**pick(z, "map", "side"), "zone": z["zone"], "kills": z["kills"],
                            "first_kills": z["first_kills"], **pick(z, "share")}
                           for z in sorted(d["zones"], key=lambda z: -z["kills"])[:12]],
            "kill_timing_s": [{"from_s": b["bucket_start_s"], "kills": b["kills"]} for b in d["kill_timing"]],
            "other_snipers": d["other_snipers"],
            "notes": d["notes"] + ["An Operator round = the player had an Operator when the buy phase ended.",
                                   "kill_zones share_pct = share of the player's Operator kills on that map and side."],
        }
    d = api.get_operator(db=ctx.db, scope=ctx.scope, team=a.team_id, min_op_rounds=20)
    return {
        "players": [{"player_id": x["player_id"], "name": x["name"], "team": x["team_name"], **pick(x, *keys)}
                    for x in d["players"][:12]],
        "teams": [{"team_id": t["team_id"], "name": t["name"], "team_rounds": t["team_rounds"],
                   "rounds_with_operator": t["rounds_with_op"], **pick(t, "op_round_share")} for t in d["teams"][:12]],
        "maps": [{"map": readable(m["map"]), "team_rounds": m["team_rounds"], "rounds_with_operator": m["with_op"],
                  **pick(m, "op_round_share")} for m in d["maps"]],
        "league": {"teams": CIRCUITS[d["league"]["circuit"]], "team_rounds": d["league"]["team_rounds"],
                   "rounds_with_operator": d["league"]["with_op"], **pick(d["league"], "op_round_share")},
        "min_op_rounds": d["min_op_rounds"],
    }


def recent_matches(ctx: ToolContext, a: MatchesArgs) -> dict:
    m = api.get_matches(db=ctx.db, scope=ctx.scope, team=a.team_id, opponent=a.opponent_id, limit=a.limit, offset=0)
    items = []
    for s in m["items"]:
        names = {s["team1_id"]: s["team1_name"], s["team2_id"]: s["team2_name"]}
        items.append({
            "series_id": s["id"], "date": day(s["scheduled_start"]), "event": s["event"], "stage": s["stage"],
            "result": f"{s['team1_name']} {s['team1_score']}-{s['team2_score']} {s['team2_name']}",
            "winner": names.get(s["winner_team_id"]),
            "maps": [{"map": readable(x["map"]), "score": f"{x['team1_score']}-{x['team2_score']}",
                      "winner": names.get(x["winner_team_id"])} for x in s["maps"] if x.get("team1_score") is not None]})
    return {"total_series": m["total"], "series": items}


def league_overview(ctx: ToolContext, a: LeagueArgs) -> dict:
    scope = ctx.with_circuit(a.circuit)
    o = api.get_overview(db=ctx.db, scope=scope)
    k = o["kpis"]
    return {
        "circuits": CIRCUITS[scope.circuit],
        "circuit_note": CIRCUIT_NOTE,
        "totals": {"series": k["series"], "maps": k["games"], "rounds": k["rounds"], "teams": k["teams"],
                   "players": k["players"], "first": day(k["first"]), "last": day(k["last"])},
        "maps": [{"map": readable(m["map"]), "games": m["games"], "rounds": m["rounds"],
                  **pick(m, "atk_round_win_rate")} for m in o["map_frequency"]],
        "agents": [{"agent": x["name"], "role": x["role"], "picks": x["picks"], **pick(x, "pick_rate", "win_rate")}
                   for x in o["agent_meta"][:12]],
        "teams": [{"team_id": t["team_id"], "name": t["name"], "circuit": CIRCUITS.get(t["circuit"]),
                   **pick(t, "maps", "map_win_rate", "rounds_played", "round_win_rate", "atk_rounds", "atk_round_win_rate",
                          "def_rounds", "def_round_win_rate")}
                  for t in sorted(o["team_comparison"], key=lambda t: -t["maps"])[:16]],
    }


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    args: type[Args]
    run: Callable[[ToolContext, Any], dict]
    label: Callable[[Any], str]


TOOLS: dict[str, Tool] = {t.name: t for t in [
    Tool("find_teams", "Resolve a team name (or part of one) to team ids. Call before any tool that needs a team_id.",
         SearchArgs, find_teams, lambda a: f"Searching teams for '{a.query}'"),
    Tool("find_players", "Resolve a player name (or part of one) to player ids, with their latest team.",
         SearchArgs, find_players, lambda a: f"Searching players for '{a.query}'"),
    Tool("get_team_report",
         "A team's scouting profile in scope: record, attack/defense and pistol rates, round metrics against the league "
         "average of its own circuit with significance flags, map pool, economy (win rate by buy type), how rounds were won and lost, "
         "plants and post-plant results by site, compositions, agents, roster stats and recent form. Optional map.",
         TeamArgs, team_report, lambda a: f"Team profile{' on ' + a.map if a.map else ''}"),
    Tool("get_player_report",
         "A player's profile in scope: totals (K/D, ADR, KAST, first kills/deaths, headshot share, trades, Operator use, "
         "utility per round), tendencies against players in the same role, clutch win rates by opponents left, agent "
         "pool, map and side splits, weapons, abilities and recent series. Optional map.",
         PlayerArgs, player_report, lambda a: f"Player profile{' on ' + a.map if a.map else ''}"),
    Tool("compare_teams",
         "Two teams set against each other: matchups (one team's metric against the other team's answer to it, such as "
         "post-plant against retake), round metrics with flags and clear differences, Operator presence, map-by-map "
         "records with samples, and head-to-head series.",
         CompareArgs, compare_teams, lambda a: "Comparing teams"),
    Tool("get_map_overview",
         "League-wide view of one map in scope: attack/defense balance, plant and post-plant rates, sites, the teams "
         "that play it most and their records, agent picks, compositions and where fights happen (callout zones).",
         MapArgs, map_overview, lambda a: f"Map overview: {a.map}"),
    Tool("get_utility_summary",
         "Ability usage for a team, a player or the league: casts per round, usage in won vs lost rounds, timing, "
         "buy-phase and after-plant shares, a team's most common opening utility sequences with win rates, and "
         "usage per recent series.",
         UtilityArgs, utility_summary, lambda a: "Utility usage"),
    Tool("get_operator_profile",
         "Operator (one-shot sniper rifle) usage. With player_id: that player's Operator rounds, kills, K/D and win rate "
         "when holding it, by map and side, the zones they get kills from and kill timing. Without: the league board "
         "(top Operator players, team and map Operator presence), optionally for one team.",
         OperatorArgs, operator_profile, lambda a: "Operator profile" if a.player_id else "Operator board"),
    Tool("get_recent_matches", "Recent series with map scores, for a team and optionally a specific opponent.",
         MatchesArgs, recent_matches, lambda a: "Recent matches"),
    Tool("get_league_overview",
         "League context in scope: totals, map play counts and attack win rates, the agent meta, and the most "
         "active teams' records. Use for league-wide questions or to put a team in context.",
         LeagueArgs, league_overview, lambda a: "League overview"),
]}


def _schema(model: type[BaseModel]) -> dict:
    """JSON schema for the API: no titles, explicit object type."""
    def strip(o: Any) -> Any:
        if isinstance(o, dict):
            return {k: strip(v) for k, v in o.items() if k != "title"}
        if isinstance(o, list):
            return [strip(v) for v in o]
        return o
    s = strip(model.model_json_schema())
    s.setdefault("properties", {})
    s["additionalProperties"] = False
    return s


def api_tool_definitions() -> list[dict]:
    """Tool definitions for the Messages API (inputs stream eagerly; run_tool validates them)."""
    return [{"name": t.name, "description": t.description, "input_schema": _schema(t.args),
             "eager_input_streaming": True} for t in TOOLS.values()]
