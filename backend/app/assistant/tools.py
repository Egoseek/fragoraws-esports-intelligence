"""Read-only data tools for the scouting assistant.

Each tool wraps an analytics endpoint (through its cached route handler) and returns a
compact, JSON-ready dict written to be quoted:
  * rates are percentages with one decimal in keys ending `_pct` (52.3 means 52.3%);
  * every rate sits next to the sample it was computed on (rounds, maps, casts);
  * lists are trimmed to what a scouting report needs.
Tools are bound to the request's scope (circuit, dates, event); some also take a map.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.routes import analytics as api
from app.scope import Scope
from app.services.players import TENDENCY_METRICS
from app.services.rounds import METRIC_LABELS

# Fractions (0-1) in the service output; the tools publish them as percentages.
FRACTIONS = {
    "kast", "opening_win_rate", "hs_kill_pct", "head_hit_pct", "traded_death_pct", "map_win_rate",
    "round_win_rate", "atk_round_win_rate", "def_round_win_rate", "pistol_win_rate", "first_kill_rate",
    "plant_rate", "win_rate", "rate", "op_round_share", "op_round_win_rate", "op_round_survival", "share",
    "atk_share", "atk_first_kill_share", "pick_rate", "post_plant_atk_win_rate", "pistol_atk_win_rate",
    "share_of_side_rounds", "operator_round_share",
}
SIG_RULE = ("flag is 'strength' or 'weakness' only when the 90% Wilson interval of the team's rate excludes the "
            "league rate (needs n >= 20); null means the gap is not statistically distinguishable")
TENDENCY_RULE = ("direction is 'higher' or 'lower' when the player is at least 15% above or below the average of "
                 "players in the same role (relative difference); needs at least 100 rounds")
DATA_LIMITS = [
    "Ability positions are where the caster stood when using it; GRID does not report where utility landed.",
    "VCT Americas 2025 positions are sampled about once per second; other events about five times per second.",
    "No voice comms, crosshair placement or economy calls: buy types come from end-of-buy-phase loadout values.",
    "Sites and zones are inferred: sites from plant clusters named by public callouts, zones as the nearest callout.",
]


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
        if k in FRACTIONS and isinstance(v, (int, float)) and not isinstance(v, bool):
            out[_out_key(k)] = pct(v)
        else:
            out[k] = v
    return out


def day(v: Any) -> str | None:
    return str(v)[:10] if v else None


def describe_scope(scope: Scope) -> str:
    parts = [{"all": "all circuits", "vct": "VCT (Americas + Masters)", "gc": "Game Changers"}[scope.circuit]]
    if scope.event:
        parts.append(f"event '{scope.event}'")
    if scope.date_from or scope.date_to:
        parts.append(f"dates {scope.date_from or 'start'} to {scope.date_to or 'latest'}")
    if scope.map:
        parts.append(f"map {scope.map}")
    parts.append("including games GRID marked invalid" if scope.include_invalid else "valid games only")
    return ", ".join(parts)


@dataclass
class ToolContext:
    db: Session
    scope: Scope

    def with_map(self, map_name: str | None) -> Scope:
        return self.scope.model_copy(update={"map": map_name.lower()}) if map_name else self.scope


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


class MapArgs(Args):
    map: str = Field(min_length=2, max_length=24, description="Map name, e.g. 'haven'")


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


class NoArgs(Args):
    pass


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
    roster = sorted(p["roster"], key=lambda r: -r["rounds"])[:7]
    return {
        "team": {"team_id": t["id"], "name": t["name"], "circuit": t["circuit"],
                 "first_seen": day(t["first_seen"]), "last_seen": day(t["last_seen"]), "map_filter": a.map},
        "summary": pick(p["summary"], "maps", "maps_won", "map_win_rate", "series_won", "series_lost",
                        "rounds_played", "round_win_rate", "atk_rounds", "atk_round_win_rate", "def_rounds",
                        "def_round_win_rate", "pistols_played", "pistol_win_rate", "plant_rate", "kd"),
        "round_metrics_vs_league": _metric_table(p["round_metrics"], p["baseline_metrics"], flags),
        "significance_rule": SIG_RULE,
        "maps": [pick(m, "map", "maps", "maps_won", "map_win_rate", "rounds_played", "round_win_rate",
                      "atk_round_win_rate", "def_round_win_rate", "pistol_win_rate", "plant_rate")
                 for m in sorted(p["maps"], key=lambda m: -m["maps"])],
        "economy": [{"buy": e.get("buy"), "rounds": e["n"], "won": e["won"], "win_pct": pct(e["rate"])}
                    for e in p["economy"]],
        "round_outcomes": {k: [{"how": e.get("win_type"), "rounds": e["n"]} for e in p["win_types"][k]]
                           for k in ("won", "lost")},
        "attack_plants_by_site": [
            {"map": x["map"], "site": x["site"], "plants": x["n"], "rounds_won": x["won"],
             "post_plant_win_pct": pct(x["rate"])} for x in sorted(p["sites"]["attack"], key=lambda x: -x["n"])[:12]],
        "defending_opponent_plants_by_site": [
            {"map": x["map"], "site": x["site"], "opponent_plants": x["n"], "rounds_won": x["won"],
             "win_pct": pct(x["rate"])} for x in sorted(p["sites"]["defense"], key=lambda x: -x["n"])[:12]],
        "compositions": [{"map": c["map"], "agents": c["composition"], "played": c["played"], "won": c["won"],
                          "win_pct": pct(c["win_rate"])}
                         for c in sorted(p["compositions"], key=lambda c: -c["played"])[:8]],
        "agents": [{"agent": x["name"], "role": x["role"], "picks": x["picks"], "wins": x["wins"]}
                   for x in p["agents"][:10]],
        "roster": [{"player_id": r["player_id"], "name": r["name"], "agents": r["agents"],
                    # Counts with the opening rate: its sample is the player's opening duels, not their rounds.
                    **pick(r, "maps", "rounds", "kd", "adr", "kast", "kpr", "fkpr", "fdpr", "first_kills",
                           "first_deaths", "opening_win_rate", "hs_kill_pct", "traded_death_pct", "operator_rounds",
                           "casts_per_round")} for r in roster],
        "recent_form": [{"date": day(f["scheduled_start"]), "event": f["event"], "map": f["map"],
                         "opponent": f["opponent_name"], "score": f"{f['score']}-{f['opp_score']}", "won": f["won"]}
                        for f in p["form"][:10]],
    }


def player_report(ctx: ToolContext, a: PlayerArgs) -> dict:
    p = api.get_player(db=ctx.db, scope=ctx.with_map(a.map), player_id=a.player_id)
    pl = p["player"]
    tendencies = []
    for x in p["tendencies"]:
        is_rate = x["metric"] in FRACTIONS
        tendencies.append({
            "metric": TENDENCY_METRICS.get(x["metric"], x["label"]),
            "unit": "%" if is_rate else ("damage per round" if x["metric"] == "adr" else "per round"),
            "player": pct(x["value"]) if is_rate else x["value"],
            "role_average": pct(x["peer_value"]) if is_rate else round(x["peer_value"], 3),
            "relative_diff_pct": round(x["relative_diff"] * 100, 1), "direction": x["direction"],
            "peer_group": x["peer_group"], "rounds": x["n_rounds"]})
    return {
        "player": {"player_id": pl["id"], "name": pl["name"], "team": pl["latest_team_name"],
                   "team_id": pl["latest_team_id"], "other_names": pl["other_names"],
                   "last_seen": day(pl["last_seen"]), "map_filter": a.map},
        "main_role": p["main_role"],
        "totals": pick(p["totals"], "maps", "maps_won", "rounds", "kills", "deaths", "assists", "kd", "adr", "kast",
                       "kpr", "fkpr", "fdpr", "first_kills", "first_deaths", "opening_win_rate", "hs_kill_pct",
                       "traded_death_pct", "trade_kills", "multikill_rounds", "operator_kills", "operator_rounds",
                       "casts_per_round", "plants", "defuses"),
        "tendencies_vs_role": tendencies,
        "tendency_rule": TENDENCY_RULE,
        "agents": [{"agent": x["agent_name"], "role": x["role"],
                    **pick(x, "maps", "rounds", "win_rate", "kd", "adr", "kast", "fkpr", "fdpr")}
                   for x in sorted(p["agents"], key=lambda x: -x["rounds"])[:6]],
        "maps": [pick(m, "map", "maps", "rounds", "win_rate", "kd", "adr", "kast", "fkpr", "fdpr")
                 for m in sorted(p["maps"], key=lambda m: -m["rounds"])],
        "sides": [pick(s, "side", "rounds", "kd", "adr", "kast", "round_win_rate", "operator_round_share")
                  for s in p["sides"]],
        "weapons": [{"weapon": w["weapon"], "kills": w["kills"], "headshot_kills": w["headshots"],
                     "first_kills": w["first_kills"]} for w in p["weapons"][:6]],
        "abilities": [{"ability": x["ability"], "agent": x["agent_id"], "key": x["slot"], "casts": x["casts"],
                       "per_round": x["per_round"]} for x in p["abilities"][:8]],
        "recent_series": [{"date": day(x["date"]), "event": x["event"], "opponent": x["opponent"],
                           **pick(x, "rounds", "kd", "adr", "kast", "fkpr")} for x in p["trend"][-8:]],
    }


def compare_teams(ctx: ToolContext, a: CompareArgs) -> dict:
    c = api.get_team_compare(db=ctx.db, scope=ctx.scope, a=a.team_a_id, b=a.team_b_id)
    ta, tb = c["teams"]
    fa = {x["metric"]: x["verdict"] for x in ta["strengths_weaknesses"]}
    fb = {x["metric"]: x["verdict"] for x in tb["strengths_weaknesses"]}
    base = c["baseline_metrics"]
    metrics = []
    for key, label in METRIC_LABELS.items():
        ma, mb = ta["round_metrics"].get(key), tb["round_metrics"].get(key)
        if not ma or not mb or ma.get("rate") is None or mb.get("rate") is None:
            continue
        metrics.append({"metric": label, "a_pct": pct(ma["rate"]), "a_n": ma["n"], "a_flag": fa.get(key),
                        "b_pct": pct(mb["rate"]), "b_n": mb["n"], "b_flag": fb.get(key),
                        "league_pct": pct((base.get(key) or {}).get("rate")),
                        "gap_a_minus_b_pp": round((ma["rate"] - mb["rate"]) * 100, 1)})
    keys = ("maps", "maps_won", "map_win_rate", "round_win_rate", "atk_round_win_rate", "def_round_win_rate",
            "pistol_win_rate", "plant_rate")
    names = {ta["team_id"]: ta["name"], tb["team_id"]: tb["name"]}
    return {
        "team_a": {"team_id": ta["team_id"], "name": ta["name"], "summary": pick(ta["summary"], *keys, "kd")},
        "team_b": {"team_id": tb["team_id"], "name": tb["name"], "summary": pick(tb["summary"], *keys, "kd")},
        "round_metrics": metrics,
        "significance_rule": SIG_RULE,
        "map_matrix": [{"map": m["map"], "a": pick(m["a"], *keys), "b": pick(m["b"], *keys)} for m in c["map_matrix"]],
        "head_to_head": [{"date": day(h["scheduled_start"]), "event": h["event"],
                          "score": f"{h['team1_name']} {h['team1_score']}-{h['team2_score']} {h['team2_name']}",
                          "winner": names.get(h["winner_team_id"], h["winner_team_id"]),
                          "maps": [f"{x['map']} {x['team1_score']}-{x['team2_score']}" for x in h.get("maps", [])
                                   if x.get("team1_score") is not None]}
                         for h in c["head_to_head"][:10]],
    }


def map_overview(ctx: ToolContext, a: MapArgs) -> dict:
    d = api.get_map(db=ctx.db, scope=ctx.scope.model_copy(update={"map": None}), map_name=a.map.lower())
    s = d["summary"] or {}
    return {
        "map": d["map"],
        "summary": {**pick(s, "games", "rounds", "avg_rounds_per_game", "atk_round_win_rate", "pistol_atk_win_rate",
                           "plant_rate", "post_plant_atk_win_rate"), "round_end_types": s.get("win_types")},
        "sites": [{"site": x["site"], "plants": x["plants"], "attack_won": x["atk_won"],
                   "post_plant_atk_win_pct": pct(x["post_plant_atk_win_rate"]),
                   "avg_plant_time_s": round(x["avg_plant_ms"] / 1000) if x.get("avg_plant_ms") else None}
                  for x in d["sites"]],
        "site_names": "public callouts" if d.get("site_label_source") == "callout" else "positional (A/B/C by location)",
        "teams_on_map": [{"team_id": t["team_id"], "name": t["name"],
                          **pick(t, "maps", "map_win_rate", "atk_round_win_rate", "def_round_win_rate")}
                         for t in sorted(d["teams"], key=lambda t: -t["maps"])[:12]],
        "agents": [{"agent": x["name"], "role": x["role"], "picks": x["picks"], **pick(x, "pick_rate", "win_rate")}
                   for x in d["agents"][:10]],
        "compositions": [{"agents": c["composition"], "played": c["played"], "won": c["won"],
                          "win_pct": pct(c["win_rate"])} for c in d["compositions"][:5]],
        "fight_zones": [{"zone": z["zone"], "deaths": z["kills"], **pick(z, "share", "atk_share"),
                         "first_kills": z["first_kills"], **pick(z, "atk_first_kill_share")}
                        for z in d["zones"][:12]],
        "zone_note": "zone = nearest public callout to the victim's position; atk_share = share of those kills made "
                     "by attackers",
    }


def utility_summary(ctx: ToolContext, a: UtilityArgs) -> dict:
    u = api.get_utility(db=ctx.db, scope=ctx.scope, team=a.team_id, player=a.player_id, agent=None, side=a.side)
    abilities = []
    for x in sorted(u["abilities"], key=lambda x: -x["casts"])[:15]:
        n = x["casts"] or 1
        abilities.append({
            "agent": x["agent_name"] or x["agent_id"], "ability": x["ability"], "key": x["slot"], "casts": x["casts"],
            "per_round": x["per_round"], "per_round_in_won_rounds": x["per_round_won"],
            "per_round_in_lost_rounds": x["per_round_lost"], "buy_phase_pct": round(100 * x["buy"] / n, 1),
            "after_plant_pct": round(100 * x["post_plant"] / n, 1), "on_attack_pct": round(100 * x["attack"] / n, 1),
            "median_time_s": x["median_t_s"]})
    return {
        "filters": {"team_id": a.team_id, "player_id": a.player_id, "side": a.side},
        "abilities": abilities,
        "opening_patterns": [
            {"side": o["side"], "first_two_abilities": o["sequence"], "rounds": o["rounds"], "won": o["won"],
             **pick(o, "win_rate", "share_of_side_rounds"),
             "median_first_kill_s": round(o["median_first_kill_ms"] / 1000, 1) if o.get("median_first_kill_ms") else None}
            for o in u["opening_patterns"][:8]],
        "recent_series": [{"date": day(x["scheduled_start"]), "event": x["event"], "player_rounds": x["player_rounds"],
                           "casts_per_player_round": x["casts_per_player_round"]} for x in u["per_series"][-8:]],
        "notes": ["median_time_s is seconds after the buy phase ended (negative = during the buy phase).",
                  "opening_patterns: the first two abilities the team used after the buy phase in a round "
                  "(agent:ability), with the round win rate.", DATA_LIMITS[0]],
    }


def operator_profile(ctx: ToolContext, a: OperatorArgs) -> dict:
    keys = ("rounds", "op_rounds", "op_round_share", "op_kills", "op_first_kills", "op_kills_per_op_round",
            "op_round_kd", "op_round_win_rate", "op_round_survival")
    if a.player_id:
        d = api.get_player_operator(db=ctx.db, scope=ctx.scope, player_id=a.player_id)
        return {
            "player": {"player_id": d["player"]["id"], "name": d["player"]["name"]},
            "summary": pick(d["summary"], *keys),
            "by_map": [{"map": m["key"], **pick(m, *keys)} for m in sorted(d["maps"], key=lambda m: -m["op_rounds"])],
            "by_side": [{"side": s["key"], **pick(s, *keys)} for s in d["sides"]],
            "kill_zones": [{"map": z["map"], "side": z["side"], "zone": z["zone"], "kills": z["kills"],
                            "first_kills": z["first_kills"], **pick(z, "share")}
                           for z in sorted(d["zones"], key=lambda z: -z["kills"])[:12]],
            "kill_timing_s": [{"from_s": b["bucket_start_s"], "kills": b["kills"]} for b in d["kill_timing"]],
            "other_snipers": d["other_snipers"],
            "notes": d["notes"] + ["An Operator round = the player had an Operator when the buy phase ended.",
                                   "kill_zones share = share of the player's Operator kills on that map and side."],
        }
    d = api.get_operator(db=ctx.db, scope=ctx.scope, team=a.team_id, min_op_rounds=20)
    return {
        "players": [{"player_id": x["player_id"], "name": x["name"], "team": x["team_name"], **pick(x, *keys)}
                    for x in d["players"][:12]],
        "teams": [{"team_id": t["team_id"], "name": t["name"], "team_rounds": t["team_rounds"],
                   "rounds_with_operator": t["rounds_with_op"], **pick(t, "op_round_share")} for t in d["teams"][:12]],
        "maps": [{"map": m["map"], "team_rounds": m["team_rounds"], "rounds_with_operator": m["with_op"],
                  **pick(m, "op_round_share")} for m in d["maps"]],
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
            "maps": [{"map": x["map"], "score": f"{x['team1_score']}-{x['team2_score']}",
                      "winner": names.get(x["winner_team_id"])} for x in s["maps"] if x.get("team1_score") is not None]})
    return {"total_series": m["total"], "series": items}


def league_overview(ctx: ToolContext, _: NoArgs) -> dict:
    o = api.get_overview(db=ctx.db, scope=ctx.scope)
    k = o["kpis"]
    return {
        "totals": {"series": k["series"], "maps": k["games"], "rounds": k["rounds"], "teams": k["teams"],
                   "players": k["players"], "first": day(k["first"]), "last": day(k["last"])},
        "maps": [{"map": m["map"], "games": m["games"], "rounds": m["rounds"], **pick(m, "atk_round_win_rate")}
                 for m in o["map_frequency"]],
        "agents": [{"agent": x["name"], "role": x["role"], "picks": x["picks"], **pick(x, "pick_rate", "win_rate")}
                   for x in o["agent_meta"][:12]],
        "teams": [{"team_id": t["team_id"], "name": t["name"],
                   **pick(t, "maps", "map_win_rate", "round_win_rate", "atk_round_win_rate", "def_round_win_rate")}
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
         "average with significance flags, map pool, economy (win rate by buy type), how rounds were won and lost, "
         "plants and post-plant results by site, compositions, agents, roster stats and recent form. Optional map.",
         TeamArgs, team_report, lambda a: f"Team profile{' on ' + a.map if a.map else ''}"),
    Tool("get_player_report",
         "A player's profile in scope: totals (K/D, ADR, KAST, first kills/deaths, headshot share, trades, Operator use, "
         "utility per round), tendencies against players in the same role, agent pool, map and side splits, weapons, "
         "abilities and recent series. Optional map.",
         PlayerArgs, player_report, lambda a: f"Player profile{' on ' + a.map if a.map else ''}"),
    Tool("compare_teams",
         "Two teams side by side: summary stats, round metrics with significance flags and the gap in percentage "
         "points, map-by-map record for both, and head-to-head series.",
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
         "Operator (AWP-class sniper) usage. With player_id: that player's Operator rounds, kills, K/D and win rate "
         "when holding it, by map and side, the zones they get kills from and kill timing. Without: the league board "
         "(top Operator players, team and map Operator presence), optionally for one team.",
         OperatorArgs, operator_profile, lambda a: "Operator profile" if a.player_id else "Operator board"),
    Tool("get_recent_matches", "Recent series with map scores, for a team and optionally a specific opponent.",
         MatchesArgs, recent_matches, lambda a: "Recent matches"),
    Tool("get_league_overview",
         "League context in scope: totals, map play counts and attack win rates, the agent meta, and the most "
         "active teams' records. Use for league-wide questions or to put a team in context.",
         NoArgs, league_overview, lambda a: "League overview"),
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
