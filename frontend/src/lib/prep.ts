import type { S } from "./api";
import { mapName, pct, plural } from "./format";
import { averageName } from "./teams";

/**
 * The short version of a match-prep page: which numbers stand out, what they may mean and which
 * rounds to watch. It only repeats what the API flagged (docs/METHODOLOGY.md, section 4), it does
 * not judge anything itself.
 */
export type Benefit = "us" | "them" | "both";

export type PrepPoint = {
  key: string;
  benefit: Benefit;
  /** Who the point helps, in words. */
  label: string;
  title: string;
  /** Measured: rates with their counts. */
  facts: string[];
  /** Interpretation, always shown as a hypothesis. */
  plan: string;
  watch: { href: string; label: string };
};

type Side = S["MatchupSide"];
type Team = S["PrepTeam"];

/** "win 270 of 497 defense rounds" without the rate, per metric. */
const DID: Record<string, (won: string, n: string) => string> = {
  atk_round_win: (w, n) => `win ${w} of ${n} attack rounds`,
  def_round_win: (w, n) => `win ${w} of ${n} defense rounds`,
  pistol_win: (w, n) => `win ${w} of ${n} pistol rounds`,
  first_kill_rate: (w, n) => `get the first kill in ${w} of ${n} rounds`,
  fk_conversion: (w, n) => `win ${w} of ${n} rounds after getting the first kill`,
  fd_recovery: (w, n) => `win ${w} of ${n} rounds after losing the first player`,
  post_plant_win: (w, n) => `win ${w} of ${n} rounds after planting`,
  retake_win: (w, n) => `win ${w} of ${n} rounds after the opponent plants`,
  anti_eco_win: (w, n) => `win ${w} of ${n} full buys against a low buy`,
  eco_win: (w, n) => `win ${w} of ${n} low buys`,
};

/** The rounds that went wrong for a team, as a link text. */
const FAILED: Record<string, (n: number, team: string) => string> = {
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

const count = (n: number) => n.toLocaleString("en-US");

export function roundsHref(teamId: string, metric: string, outcome?: "success" | "failure"): string {
  return `/teams/${encodeURIComponent(teamId)}/rounds?metric=${metric}${outcome ? `&outcome=${outcome}` : ""}`;
}

export function sideFact(team: Team, side: Side): string {
  const did = DID[side.metric]?.(count(side.successes), count(side.n)) ?? `${side.label}: ${count(side.successes)} of ${count(side.n)}`;
  const average = `${averageName(team.baseline_circuit)} of ${pct(side.league, 1)}`;
  const words = side.verdict === "above" ? `clearly above the ${average}` : side.verdict === "below" ? `clearly below the ${average}` : `not clearly different from the ${average}`;
  return side.n === 0 ? `${team.name}: no such rounds.` : `${team.name} ${did}: ${pct(side.rate, 1)}, ${words}.`;
}

/** Watch our own mistakes when we are the weak side, otherwise how others beat the opponent. */
function watch(m: S["Matchup"], us: Team, them: Team): PrepPoint["watch"] {
  const [team, side] = m.us.verdict === "below" ? [us, m.us] : [them, m.them];
  const lost = side.n - side.successes;
  return { href: roundsHref(team.team_id, side.metric, "failure"), label: FAILED[side.metric]?.(lost, team.name) ?? plural(lost, "round") };
}

function mapPoint(m: S["PrepMap"], us: Team, them: Team): PrepPoint | null {
  if ((m.edge !== "us" && m.edge !== "them") || !m.us || !m.them) return null;
  const [better, worse, a, b] = m.edge === "us" ? [us, them, m.us, m.them] : [them, us, m.them, m.us];
  const record = (t: Team, s: S["PrepMapTeam"]) => `${t.name} win ${pct(s.round_win_rate, 1)} of ${count(s.rounds_played)} rounds (maps ${s.maps_won}–${s.maps - s.maps_won}).`;
  const name = mapName(m.map);
  return {
    key: `map-${m.map}`,
    benefit: m.edge,
    label: `Helps ${better.name}`,
    title: `${name}: ${better.name} are clearly stronger than ${worse.name}`,
    facts: [record(better, a), record(worse, b)],
    plan: m.edge === "us" ? `${name} may be a map to steer towards.` : `Decide before the veto: avoid ${name}, or bring something new to it.`,
    watch: { href: `/matches?team=${encodeURIComponent(them.team_id)}&map=${encodeURIComponent(m.map)}`, label: `${them.name} matches with ${name}` },
  };
}

function matchupPoint(m: S["Matchup"], us: Team, them: Team): PrepPoint | null {
  if (m.lean === "even" || m.lean === "unknown" || !m.read) return null;
  // The flagged side first: it is the reason why the point is here.
  const sides: [Team, Side][] = [
    [them, m.them],
    [us, m.us],
  ];
  const flagged = (s: Side) => Number(s.verdict === "above" || s.verdict === "below");
  return {
    key: m.key,
    benefit: m.lean === "clash" ? "both" : m.lean,
    label: m.lean === "us" ? `Helps ${us.name}` : m.lean === "them" ? `Helps ${them.name}` : m.us.verdict === "above" ? "Both above average" : "Both below average",
    title: m.title,
    facts: sides.sort((a, b) => flagged(b[1]) - flagged(a[1])).map(([t, s]) => sideFact(t, s)),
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
