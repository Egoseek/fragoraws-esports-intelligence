import type { S } from "./api";
import { mapName, pct, plural, points } from "./format";
import { averageName } from "./teams";

/**
 * The short version of a match-prep page: which numbers stand out, what they may mean and which
 * rounds to watch. It only repeats what the API flagged (docs/METHODOLOGY.md, section 4), it does
 * not judge anything itself.
 */
export type Benefit = "us" | "them" | "both";

/** One team's rate in a point, as it stands in its block. */
export type PointRate = { rate: number | null; average?: number | null; /** A clear difference. */ lit: boolean; lines: string[] };

export type PrepPoint = {
  key: string;
  benefit: Benefit;
  /** Who the point helps, in words. */
  label: string;
  title: string;
  /** Set when the point is about a map. */
  map?: string;
  /** Measured: what the two rates show, in words. */
  say: string;
  us: PointRate;
  them: PointRate;
  /** Interpretation, always shown as a hypothesis. */
  plan: string;
  watch: { href: string; label: string };
};

type Side = S["MatchupSide"];
type Team = S["PrepTeam"];

/** What a metric counts, after "250 of 475". */
const UNIT: Record<string, string> = { anti_eco_win: "full buys", eco_win: "low buys" };

/** The rounds that went wrong for a team, as a link text. */
const FAILED: Record<string, (n: number, team: string) => string> = {
  round_win: (n, t) => `${plural(n, "round")} ${t} lost`,
  full_buy_win: (n, t) => `${plural(n, "full buy", "full buys")} ${t} lost`,
  plant_rate: (n) => `${plural(n, "attack round")} without a plant`,
  atk_round_win: (n, t) => `${plural(n, "attack round")} ${t} lost`,
  def_round_win: (n, t) => `${plural(n, "defense round")} ${t} lost`,
  pistol_win: (n, t) => `${plural(n, "pistol round")} ${t} lost`,
  first_kill_rate: (n, t) => `${plural(n, "round")} where ${t} lost the first player`,
  fk_conversion: (n, t) => `${plural(n, "round")} ${t} lost after getting the first kill`,
  fd_recovery: (n, t) => `${plural(n, "round")} ${t} lost after losing the first player`,
  post_plant_win: (n, t) => `${plural(n, "round")} ${t} lost after planting`,
  retake_win: (n, t) => `${plural(n, "round")} ${t} lost after the opponent planted`,
  anti_eco_win: (n, t) => `${plural(n, "full buy", "full buys")} ${t} lost to a low buy`,
  eco_win: (n, t) => `${plural(n, "low buy", "low buys")} ${t} lost`,
};

/** "15 full buys the team lost to a low buy" */
export const failedRounds = (metric: string, n: number, team = "the team"): string => FAILED[metric]?.(n, team) ?? plural(n, "round");

const count = (n: number) => n.toLocaleString("en-US");

export function roundsHref(teamId: string, metric: string, outcome?: "success" | "failure"): string {
  return `/teams/${encodeURIComponent(teamId)}/rounds?metric=${metric}${outcome ? `&outcome=${outcome}` : ""}`;
}

/** Watch our own mistakes when we are the weak side, otherwise how others beat the opponent. */
function watch(m: S["Matchup"], us: Team, them: Team): PrepPoint["watch"] {
  const [team, side] = m.us.verdict === "below" ? [us, m.us] : [them, m.them];
  const lost = side.n - side.successes;
  return { href: roundsHref(team.team_id, side.metric, "failure"), label: failedRounds(side.metric, lost, team.name) };
}

function mapPoint(m: S["PrepMap"], us: Team, them: Team): PrepPoint | null {
  if ((m.edge !== "us" && m.edge !== "them") || !m.us || !m.them || !m.gap) return null;
  const [better, worse] = m.edge === "us" ? [us, them] : [them, us];
  const block = (t: S["PrepMapTeam"], lit: boolean): PointRate => ({ rate: t.round_win_rate, lit, lines: [`${count(t.rounds_won)} of ${plural(t.rounds_played, "round")}`, `Maps ${t.maps_won}–${t.maps - t.maps_won}`] });
  // The gap counts from our side. In a sentence about the better team, all its numbers are positive.
  const [low, high] = [Math.abs(m.gap.low), Math.abs(m.gap.high)].sort((a, b) => a - b);
  const name = mapName(m.map);
  return {
    key: `map-${m.map}`,
    benefit: m.edge,
    label: `Helps ${better.name}`,
    title: name,
    map: m.map,
    say: `${better.name} are clearly stronger than ${worse.name}: ${points(Math.abs(m.gap.diff))} points apart, 90% interval ${points(low)} to ${points(high)}.`,
    us: block(m.us, m.edge === "us"),
    them: block(m.them, m.edge === "them"),
    plan: m.edge === "us" ? `${name} may be a map to steer towards.` : `Decide before the veto: avoid ${name}, or bring something new to it.`,
    watch: { href: `/matches?team=${encodeURIComponent(them.team_id)}&map=${encodeURIComponent(m.map)}`, label: `${them.name} matches with ${name}` },
  };
}

/** A rate that the data shows to be different from the average. */
export const isClear = (side: Side) => side.verdict === "above" || side.verdict === "below";

function matchupPoint(m: S["Matchup"], us: Team, them: Team): PrepPoint | null {
  if (m.lean === "even" || m.lean === "unknown" || !m.read) return null;
  const block = (t: Team, s: Side): PointRate => ({ rate: s.rate, average: s.league, lit: isClear(s), lines: [`${count(s.successes)} of ${count(s.n)} ${UNIT[s.metric] ?? "rounds"}`, `${averageName(t.baseline_circuit)} ${pct(s.league, 1)}`] });
  const than = (s: Side) => (s.verdict === "above" ? "clearly above" : s.verdict === "below" ? "clearly below" : "not clearly different from");
  // The flagged side first: it is the reason why the point is here.
  const [first, second] = [
    { team: them, side: m.them },
    { team: us, side: m.us },
  ].sort((a, b) => Number(isClear(b.side)) - Number(isClear(a.side)));
  const average = us.baseline_circuit === them.baseline_circuit ? `the ${averageName(us.baseline_circuit)}` : "the average of their circuits";
  return {
    key: m.key,
    benefit: m.lean === "clash" ? "both" : m.lean,
    label: m.lean === "us" ? `Helps ${us.name}` : m.lean === "them" ? `Helps ${them.name}` : m.us.verdict === "above" ? "Both above average" : "Both below average",
    title: m.title,
    say:
      first.side.verdict === second.side.verdict
        ? `Both teams are ${than(first.side)} ${average}.`
        : `${first.team.name} are ${than(first.side)} ${average}, ${second.team.name} are ${than(second.side)} it.`,
    us: block(us, m.us),
    them: block(them, m.them),
    plan: m.read,
    watch: watch(m, us, them),
  };
}

/** The maps in rotation. A map picked in the filter is the only one in the list and always counts. */
export function currentMaps(d: S["PrepOut"]): S["PrepMap"][] {
  return d.maps.length === 1 ? d.maps : d.maps.filter((m) => m.in_rotation);
}

/** Everything the data flags for this match: maps in rotation first, then situations, clearest first. */
export function prepPoints(d: S["PrepOut"]): PrepPoint[] {
  const maps = currentMaps(d).map((m) => mapPoint(m, d.us, d.them));
  const situations = [...d.matchups]
    .sort((a, b) => Number(a.lean === "clash") - Number(b.lean === "clash") || b.signals - a.signals || Math.abs(b.combined_gap ?? 0) - Math.abs(a.combined_gap ?? 0))
    .map((m) => matchupPoint(m, d.us, d.them));
  return [...maps, ...situations].filter((p): p is PrepPoint => p !== null);
}

/** The player who gets the first kill most often, when the five have enough rounds to say so. */
export function opener(team: Team): S["PrepPlayer"] | undefined {
  return team.lineup.find((p) => p.tags.includes("opener"));
}

/** Where a matchup helps a team, as the end of "Edge …": [when it helps us, when it helps them]. */
const EDGE: Record<string, [string, string]> = {
  our_attack: ["on attack", "on defense"],
  our_defense: ["on defense", "on attack"],
  pistols: ["in pistol rounds", "in pistol rounds"],
  first_blood: ["in the fight for the first kill", "in the fight for the first kill"],
  after_our_first_blood: ["after getting the first kill", "after losing the first player"],
  after_their_first_blood: ["after losing the first player", "after getting the first kill"],
  after_we_plant: ["after planting", "in retakes"],
  after_they_plant: ["in retakes", "after planting"],
  their_low_buys: ["against low buys", "on low buys"],
  our_low_buys: ["on low buys", "against low buys"],
};

/** Where one team has a clear edge. `key` is the entry of the short version that shows the numbers. */
export type Edge = { key: string; text: string };

/** The clear edges of one team, clearest first: "on Corrode", "on defense". */
export function edgesOf(d: S["PrepOut"], team: "us" | "them"): Edge[] {
  return prepPoints(d)
    .filter((p) => p.benefit === team)
    .map((p) => ({ key: p.key, text: p.map ? `on ${mapName(p.map)}` : (EDGE[p.key]?.[team === "us" ? 0 : 1] ?? `in “${p.title}”`) }));
}

/** Series won by us and by them against each other, in the current filters. */
export function record(d: S["PrepOut"]): [number, number] {
  const won = (team: Team) => d.head_to_head.filter((m) => m.winner_team_id === team.team_id).length;
  return [won(d.us), won(d.them)];
}

/** What the record against each other says about the players of today. Null when they played in all of these matches. */
export function lineupNote(d: S["PrepOut"]): string | null {
  const same = d.head_to_head.filter((m) => m.lineups.every((l) => l.same === 5));
  if (same.length === d.head_to_head.length) return null;
  if (!same.length) return "The players of both latest line-ups have not met yet";
  const won = (team: Team) => same.filter((m) => m.winner_team_id === team.team_id).length;
  return `${won(d.us)}–${won(d.them)} with both latest line-ups`;
}

/** Who played in an earlier meeting, compared with the latest five of both teams. */
export function meetingNote(d: S["PrepOut"], m: S["Meeting"]): string {
  const changed = m.lineups.filter((l) => l.same < 5);
  if (!changed.length) return "Both teams with their latest line-up";
  const names = new Intl.ListFormat("en");
  return changed
    .map((l) => `${l.team_id === d.us.team_id ? d.us.name : d.them.name} with ${l.same} of the latest five${l.others.length ? `, plus ${names.format(l.others)}` : ""}`)
    .join("; ");
}
