"""Match preparation: one opponent on one page.

Three questions, answered with the same metrics and rules as the rest of the app:
  * which maps separate the two teams (`maps`),
  * where one team's habits meet the other's (`matchups`, `sites`),
  * who to plan around (`them.lineup`).
The feed has no map picks or bans, so nothing here predicts a veto: `recent_series` only counts
how often a map was played in the team's latest series.
"""
from __future__ import annotations

import pandas as pd
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.scope import Scope, lineup_scope, peer_scope
from app.services.common import (
    PLAYER_AGG,
    PLAYER_FROM,
    ROTATION_DAYS,
    TEAM_AGG,
    map_rotation,
    shape_player_stats,
    shape_team_stats,
)
from app.services.matches import list_matches
from app.services.operator import presence
from app.services.reliability import design_effects
from app.services.rounds import (
    METRIC_LABELS,
    PLAYING_ORDER,
    baseline_metrics,
    round_metrics,
    team_rounds_df,
    with_intervals,
)
from app.services.teams import TEAM_FROM, most_played, rate_gap, team_or_404
from app.sql import rows
from app.stats import compare_to_baseline

# (key, our metric, the opponent's metric that answers it)
MATCHUPS = (
    ("our_attack", "atk_round_win", "def_round_win"),
    ("our_defense", "def_round_win", "atk_round_win"),
    ("pistols", "pistol_win", "pistol_win"),
    ("first_blood", "first_kill_rate", "first_kill_rate"),
    ("after_our_first_blood", "fk_conversion", "fd_recovery"),
    ("after_their_first_blood", "fd_recovery", "fk_conversion"),
    ("after_we_plant", "post_plant_win", "retake_win"),
    ("after_they_plant", "retake_win", "post_plant_win"),
    ("their_low_buys", "anti_eco_win", "eco_win"),
    ("our_low_buys", "eco_win", "anti_eco_win"),
)
TITLES = {
    "our_attack": "{us} attack vs {them} defense",
    "our_defense": "{us} defense vs {them} attack",
    "pistols": "Pistol rounds",
    "first_blood": "First kill of the round",
    "after_our_first_blood": "After {us} get the first kill",
    "after_their_first_blood": "After {them} get the first kill",
    "after_we_plant": "After {us} plant the spike",
    "after_they_plant": "After {them} plant the spike",
    "their_low_buys": "{them} low buys vs {us} full buys",
    "our_low_buys": "{us} low buys vs {them} full buys",
}
# Tactical reads, always shown as hypotheses: (when it points to us, when it points to them).
READS = {
    "our_attack": ("{us} may find room on attack. Review how other teams broke the {them} defense.",
                   "The {them} defense may hold against {us}. Prepare more than one way onto each site."),
    "our_defense": ("The {us} defense may contain the {them} attack. Review which setups worked.",
                    "The {them} attack may trouble the {us} defense. Review how they open their rounds."),
    "pistols": ("{us} may start halves ahead. Plan the rounds that follow a pistol win.",
                "{them} may start halves ahead. Plan the rounds that follow a lost pistol."),
    "first_blood": ("{us} may get the first kill more often. Look for early duels.",
                    "{them} may get the first kill more often. Avoid giving them clean early duels."),
    "after_our_first_blood": ("Once {us} get the first kill, {them} may struggle to come back.",
                              "{them} may come back even after losing the first player. Keep trading after an opening kill."),
    "after_their_first_blood": ("{us} may stay in rounds after losing the first player.",
                                "Rounds may slip away once {them} get the first kill. Practise four against five."),
    "after_we_plant": ("{us} may close out rounds after planting.",
                       "{them} retakes may be a problem. Review the {us} post-plant positions."),
    "after_they_plant": ("{us} may be able to retake more often instead of saving.",
                         "{them} may close out most rounds after planting. Stopping the plant matters more."),
    "their_low_buys": ("Standard, low-risk play may be enough when {them} are on a low buy.",
                       "{them} low buys may be dangerous for {us}. Review the full-buy rounds {us} lost to low buys."),
    "our_low_buys": ("{us} low buys may take rounds off {them}.",
                     "Low buys may rarely pay off against {them}. Weigh saving for a full buy."),
}
# One of the two always wins the round: two flags in the same direction work against each other.
CLASH_READS = {"above": "Both teams are above average here, so the flags alone do not say who has the edge.",
               "below": "Both teams are below average here, so the flags alone do not say who has the edge. "
                        "The rounds {us} lost may show the most."}
RECENT_MAPS = 10
RECENT_SERIES = 10
MIN_MAPS = 3
LINEUP_MIN_ROUNDS = 100
OPERATOR_MIN_ROUNDS = 20


def lean(ours: str, theirs: str) -> str:
    """Whose way a matchup points, from the two league comparisons ('above', 'below', ...)."""
    if "insufficient" in (ours, theirs):
        return "unknown"
    sign = {"above": 1, "below": -1}
    a, b = sign.get(ours, 0), sign.get(theirs, 0)
    if a == b:
        return "clash" if a else "even"
    return "us" if a > b else "them"


def _recent(df: pd.DataFrame) -> pd.DataFrame:
    if df.empty:
        return df
    latest = df[[*PLAYING_ORDER, "game_id"]].drop_duplicates("game_id").sort_values(PLAYING_ORDER)
    return df[df["game_id"].isin(latest["game_id"].tail(RECENT_MAPS))]


def _side(key: str, team: dict, effects: dict) -> dict:
    empty = {"rate": None, "successes": 0, "n": 0}
    m = team["metrics"].get(key) or {**empty, "low": None, "high": None}
    league = (team["base"].get(key) or empty)["rate"]
    return {"metric": key, "label": METRIC_LABELS[key], **m, "league": league,
            "recent": team["recent"].get(key) or empty,
            "verdict": compare_to_baseline(m["successes"], m["n"], league, design_effect=effects[key])}


def _read(key: str, points_to: str, verdict: str, names: dict[str, str]) -> str | None:
    if points_to == "clash":
        return CLASH_READS[verdict].format(**names)
    if points_to in ("us", "them"):
        return READS[key][0 if points_to == "us" else 1].format(**names)
    return None


def _matchups(us: dict, them: dict, effects: dict) -> list[dict]:
    names = {"us": us["team"]["name"], "them": them["team"]["name"]}
    out = []
    for key, our_metric, their_metric in MATCHUPS:
        a, b = _side(our_metric, us, effects), _side(their_metric, them, effects)
        signals = {"above": 1, "below": -1}
        gap = None
        if None not in (a["rate"], b["rate"], a["league"], b["league"]):
            gap = round((a["rate"] - a["league"]) - (b["rate"] - b["league"]), 6)
        points_to = lean(a["verdict"], b["verdict"])
        out.append({"key": key, "title": TITLES[key].format(**names), "us": a, "them": b, "lean": points_to,
                    "read": _read(key, points_to, a["verdict"], names),
                    "signals": abs(signals.get(a["verdict"], 0) - signals.get(b["verdict"], 0)), "combined_gap": gap})
    return out


def _team_maps(db: Session, scope: Scope, team_id: str) -> dict[str, dict]:
    where, p = scope.where()
    any_map, _ = scope.model_copy(update={"map": None}).where()  # "the latest series" are the same on every map
    res = rows(db, f"""
        WITH recent AS (
            SELECT s.id {TEAM_FROM} WHERE {any_map} AND gt.team_id = :team
            GROUP BY s.id, s.scheduled_start ORDER BY s.scheduled_start DESC LIMIT {RECENT_SERIES}
        )
        SELECT g.map, max(s.scheduled_start) AS last_played,
               count(DISTINCT s.id) FILTER (WHERE s.id IN (SELECT id FROM recent)) AS recent_series, {TEAM_AGG}
        {TEAM_FROM} WHERE {where} AND gt.team_id = :team GROUP BY g.map""", {**p, "team": team_id})
    return {r["map"]: {**shape_team_stats(r), "rounds_won": r["rounds_won"] or 0, "last_played": r["last_played"],
                       "recent_series": r["recent_series"]} for r in res}


def _map_board(db: Session, scope: Scope, us: dict, them: dict, effect: float) -> list[dict]:
    """Both teams' records per map. `scope` is the opponent's circuit: map pools change at different times."""
    league = map_rotation(db, scope)
    out = []
    for m in sorted(set(us) | set(them)):
        a, b = us.get(m), them.get(m)
        gap, edge = None, "unknown"
        if a and b:
            gap = rate_gap({"successes": a["rounds_won"], "n": a["rounds_played"]},
                           {"successes": b["rounds_won"], "n": b["rounds_played"]}, effect)
            if gap and min(a["maps"], b["maps"]) >= MIN_MAPS:
                edge = {"first": "us", "second": "them", "inconclusive": "even"}.get(gap["verdict"], "unknown")
        out.append({"map": m, "us": a, "them": b, "gap": gap, "edge": edge,
                    "league_last_played": league[m]["last_played"] if m in league else None,
                    "in_rotation": m in league and league[m]["in_rotation"]})
    order = {"us": 0, "them": 0, "even": 1, "unknown": 2}
    return sorted(out, key=lambda x: (not x["in_rotation"], order[x["edge"]], -abs(x["gap"]["diff"]) if x["gap"] else 0,
                                      -((x["them"] or {}).get("maps") or 0)))


def _plants(df: pd.DataFrame, side: str) -> dict[tuple[str, str], dict]:
    if df.empty:
        return {}
    d = df[(df["side"] == side) & df["planted"].astype(bool) & df["site"].notna()]
    return {key: {"rate": round(int(g["won"].sum()) / len(g), 6), "successes": int(g["won"].sum()), "n": len(g)}
            for key, g in d.groupby(["map", "site"])}


def _sites(us: pd.DataFrame, them: pd.DataFrame) -> list[dict]:
    """Plants per site: the attacker's post-plant results next to the defender's retakes on the same site."""
    cells = {"their_plants": _plants(them, "attacker"), "our_retakes": _plants(us, "defender"),
             "our_plants": _plants(us, "attacker"), "their_retakes": _plants(them, "defender")}
    keys = sorted(set().union(*cells.values()))
    empty = {"rate": None, "successes": 0, "n": 0}
    return [{"map": m, "site": s, **{name: c.get((m, s), empty) for name, c in cells.items()}} for m, s in keys]


def _lineup(db: Session, scope: Scope, team_id: str) -> list[dict]:
    """The five from the team's latest map, with their numbers for this team in the scope."""
    now, q = lineup_scope(scope).where()
    five = rows(db, f"""
        SELECT gp.player_id, pl.name FROM game_player gp JOIN player pl ON pl.id = gp.player_id
        WHERE gp.team_id = :team AND gp.game_id = (
            SELECT g.id {TEAM_FROM} WHERE {now} AND gt.team_id = :team
            ORDER BY s.scheduled_start DESC, g.session DESC, g.game_number DESC LIMIT 1)""", {**q, "team": team_id})
    where, p = scope.where()
    stats = {r["player_id"]: r for r in rows(db, f"""
        SELECT gp.player_id, array_agg(gp.agent_id) FILTER (WHERE gp.agent_id IS NOT NULL) AS agents, {PLAYER_AGG}
        {PLAYER_FROM} WHERE {where} AND gp.team_id = :team GROUP BY gp.player_id""", {**p, "team": team_id})}
    if not stats:  # the team did not play in this scope
        return []
    # A player who joined later has no rounds on the filtered map or event, but is still part of the five.
    players = [{"player_id": x["player_id"], "name": x["name"], "tags": [],
                "agents": most_played(stats.get(x["player_id"], {}).get("agents"))[:3],
                **shape_player_stats(stats.get(x["player_id"], {}))} for x in five]
    regular = [x for x in players if x["rounds"] >= LINEUP_MIN_ROUNDS]
    for tag, key, minimum in (("opener", "fkpr", 0), ("first_to_die", "fdpr", 0), ("damage", "adr", 0),
                              ("operator", "operator_rounds", OPERATOR_MIN_ROUNDS)):
        pool = [x for x in regular if (x[key] or 0) > 0 and x[key] >= minimum]
        if pool:
            max(pool, key=lambda x: (x[key], x["rounds"]))["tags"].append(tag)
    return sorted(players, key=lambda x: -(x["adr"] or 0))


def _meetings(db: Session, scope: Scope, fives: dict[str, list[dict]]) -> list[dict]:
    """Every series between the two teams, with how much of each latest five (`fives`, by team) played in it."""
    us, them = fives
    items = list_matches(db, scope, team=us, opponent=them, limit=50)["items"]
    played = rows(db, """
        SELECT g.series_id, gp.team_id, gp.player_id, pl.name
        FROM game_player gp JOIN game g ON g.id = gp.game_id JOIN player pl ON pl.id = gp.player_id
        WHERE g.series_id = ANY(:ids) AND gp.team_id = ANY(:teams)
        GROUP BY g.series_id, gp.team_id, gp.player_id, pl.name ORDER BY count(*) DESC, pl.name""",
                  {"ids": [m["id"] for m in items], "teams": [us, them]})
    for m in items:
        m["lineups"] = []
        for team, five in fives.items():
            latest = {x["player_id"] for x in five}
            then = [x for x in played if (x["series_id"], x["team_id"]) == (m["id"], team)]
            m["lineups"].append({"team_id": team, "same": sum(x["player_id"] in latest for x in then),
                                 "others": [x["name"] for x in then if x["player_id"] not in latest]})
    return items


def _comps(db: Session, scope: Scope, team_id: str) -> list[dict]:
    """The most played composition per map."""
    where, p = scope.where()
    res = rows(db, f"""
        SELECT DISTINCT ON (g.map) g.map, gt.composition, count(*) AS played,
               sum(CASE WHEN gt.won THEN 1 ELSE 0 END) AS won, max(s.scheduled_start) AS last_played
        {TEAM_FROM} WHERE {where} AND gt.team_id = :team
        GROUP BY g.map, gt.composition ORDER BY g.map, count(*) DESC, max(s.scheduled_start) DESC""",
               {**p, "team": team_id})
    return res


def match_prep(db: Session, scope: Scope, us: str, them: str) -> dict:
    if us == them:
        raise HTTPException(status_code=422, detail="Pick two different teams.")
    effects = design_effects(db)
    sides = {}
    for key, team in (("us", team_or_404(db, us)), ("them", team_or_404(db, them))):
        df = team_rounds_df(db, scope, team["id"])
        peers = peer_scope(scope, team["circuit"])
        sides[key] = {"team": team, "df": df, "maps": _team_maps(db, scope, team["id"]), "peers": peers,
                      "metrics": with_intervals(round_metrics(df), effects), "base": baseline_metrics(db, peers),
                      "recent": round_metrics(_recent(df))}

    def head(side: dict) -> dict:
        maps = side["maps"].values()
        return {"team_id": side["team"]["id"], "name": side["team"]["name"], "circuit": side["team"]["circuit"],
                "maps": sum(m["maps"] for m in maps), "maps_won": sum(m["maps_won"] for m in maps),
                "rounds": sum(m["rounds_played"] for m in maps), "rounds_won": sum(m["rounds_won"] for m in maps),
                "last_played": max((m["last_played"] for m in maps), default=None),
                "baseline_circuit": side["peers"].circuit,
                "operator": {"team": presence(db, scope, side["team"]["id"]), "league": presence(db, side["peers"])},
                "lineup": _lineup(db, scope, side["team"]["id"]), "comps": _comps(db, scope, side["team"]["id"])}

    heads = {key: head(side) for key, side in sides.items()}
    return {
        **heads,
        "matchups": _matchups(sides["us"], sides["them"], effects),
        "maps": _map_board(db, sides["them"]["peers"], sides["us"]["maps"], sides["them"]["maps"],
                           effects["round_win"]),
        "sites": _sites(sides["us"]["df"], sides["them"]["df"]),
        "head_to_head": _meetings(db, scope, {t["team_id"]: t["lineup"] for t in heads.values()}),
        "recent_maps": RECENT_MAPS,
        "recent_series": RECENT_SERIES,
        "min_maps": MIN_MAPS,
        "rotation_days": ROTATION_DAYS,
    }
