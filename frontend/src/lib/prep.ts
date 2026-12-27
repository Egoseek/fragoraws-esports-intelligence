import type { S } from "./api";
import { mapName, num, pct, plural, points } from "./format";
import { averageName } from "./teams";

/**
 * The short version of a match-prep page: which numbers stand out, what they may mean and which
 * rounds to watch. It only repeats what the API flagged (docs/METHODOLOGY.md, section 4), it does
 * not judge anything itself.
 */
export type Benefit = "us" | "them" | "both";

/** One team's rate in a point, as it stands in its block. */
type PointRate = { rate: number | null; average?: number | null; /** A clear difference. */ lit: boolean; lines: string[] };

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
  const block = (t: S["PrepMapTeam"], lit: boolean): PointRate => ({ rate: t.round_win_rate, lit, lines: [`${num(t.rounds_won)} of ${plural(t.rounds_played, "round")}`, `Maps ${t.maps_won}–${t.maps - t.maps_won}`] });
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
  const block = (t: Team, s: Side): PointRate => ({ rate: s.rate, average: s.league, lit: isClear(s), lines: [`${num(s.successes)} of ${num(s.n)} ${UNIT[s.metric] ?? "rounds"}`, `${averageName(t.baseline_circuit)} ${pct(s.league, 1)}`] });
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
const opener = (team: Team) => team.lineup.find((p) => p.tags.includes("opener"));

/** The opponent's player who opens most rounds, next to ours. Worth a plan, but no edge for anybody. */
export function playerPoint(d: S["PrepOut"]): Omit<PrepPoint, "benefit"> | undefined {
  const [star, ours] = [opener(d.them), opener(d.us)];
  if (!star) return undefined;
  const duels = (p: S["PrepPlayer"]): PointRate => ({ rate: p.opening_win_rate, lit: false, lines: [`${num(p.first_kills)} of ${num(p.first_kills + p.first_deaths)}`, `${p.name}, opening duels`] });
  return {
    key: "player",
    label: "Player to plan for",
    title: star.name,
    say: `Opens most rounds for ${d.them.name}: ${num(star.first_kills)} first kills and ${num(star.first_deaths)} first deaths in ${num(star.rounds)} rounds, the most first kills of the five.`,
    us: ours ? duels(ours) : { rate: null, lit: false, lines: [`Nobody of ${d.us.name} has`, "enough rounds yet"] },
    them: duels(star),
    plan: `Early duels with ${star.name} may shape many rounds. Decide who takes them and who trades.`,
    watch: { href: `/players/${encodeURIComponent(star.player_id)}`, label: `${star.name}'s profile` },
  };
}

/** What a situation says about the match in a few words, and whom it helps. */
export function verdictOf(m: S["Matchup"], d: S["PrepOut"]): { text: string; benefit?: Benefit } {
  if (m.lean === "even" || m.lean === "unknown") return { text: m.lean === "even" ? "No clear edge" : "Too few rounds" };
  if (m.lean === "clash") return { text: m.us.verdict === "above" ? "Both above" : "Both below", benefit: "both" };
  return { text: `Helps ${d[m.lean].name}`, benefit: m.lean };
}

/** The situations in the order of the page: first those that help one of the teams. */
export function situationsOf(d: S["PrepOut"]): S["Matchup"][] {
  const order = { us: 0, them: 0, clash: 1, even: 2, unknown: 3 };
  return [...d.matchups].sort((a, b) => order[a.lean] - order[b.lean] || b.signals - a.signals);
}

/** A map on which the data shows one team to be stronger. */
export const isClearMap = (m: S["PrepMap"]): m is S["PrepMap"] & { edge: "us" | "them" } => m.edge === "us" || m.edge === "them";

export function mapVerdict(m: S["PrepMap"], d: S["PrepOut"]): string {
  if (isClearMap(m)) return `${d[m.edge].name} clearly stronger`;
  if (!m.us || !m.them) return `Only ${m.us ? d.us.name : d.them.name} played it`;
  return m.edge === "even" ? "No clear difference" : `Fewer than ${d.min_maps} maps`;
}

/** Where the difference on a map comes from: the two sides of the map, and the first kill of the round. */
export const MAP_REASONS: { name: string; rate: (t: S["PrepMapTeam"]) => number | null; n: (t: S["PrepMapTeam"]) => number }[] = [
  { name: "Attack", rate: (t) => t.atk_round_win_rate, n: (t) => t.atk_rounds },
  { name: "Defense", rate: (t) => t.def_round_win_rate, n: (t) => t.def_rounds },
  { name: "First kills", rate: (t) => t.first_kill_rate, n: (t) => t.first_kill_rounds },
];

/** Maps won and lost: "4–1". */
export const mapRecord = (t: S["PrepMapTeam"]) => `${t.maps_won}–${t.maps - t.maps_won}`;

/** Where one team plants on a map, and how the other one retakes these sites. */
export function sitesOf(d: S["PrepOut"], map: string, attacker: "us" | "them") {
  const rows = d.sites.filter((s) => s.map === map).map((s) => ({ site: s.site, plants: attacker === "them" ? s.their_plants : s.our_plants, retakes: attacker === "them" ? s.our_retakes : s.their_retakes }));
  const all = rows.reduce((n, r) => n + r.plants.n, 0);
  return { all, rows: rows.map((r) => ({ ...r, share: all ? r.plants.n / all : 0 })) };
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
function lineupNote(d: S["PrepOut"]): string | null {
  const same = d.head_to_head.filter((m) => m.lineups.every((l) => l.same === 5));
  if (same.length === d.head_to_head.length) return null;
  if (!same.length) return "The players of both latest line-ups have not met yet";
  const won = (team: Team) => same.filter((m) => m.winner_team_id === team.team_id).length;
  return `${won(d.us)}–${won(d.them)} with both latest line-ups`;
}

/** What to know before reading the short version, one sentence each. */
export function prepNotes(d: S["PrepOut"]): string[] {
  const [won, lost] = record(d);
  const note = lineupNote(d);
  return [
    "What stands out, what it may mean, and which rounds to watch. Everything else is too close to call.",
    ...(note ? [`${d.us.name} won ${won} and lost ${lost} ${won + lost === 1 ? "series" : "of the series"} against ${d.them.name}${note.startsWith("The players") ? ", but the players of both latest line-ups have not met yet." : `, but it is ${note}.`}`] : []),
    ...(d.us.circuit !== d.them.circuit ? ["These teams play in different circuits and have no common opponents, so each one is compared with its own circuit."] : []),
  ];
}

/** What the numbers of the bomb sites are good for. */
export const SITES_NOTE =
  "Few rounds per site: use this to choose what to watch, not as proof. Plants without a logged site are left out. The match feed has no map picks and bans, so this page does not predict the veto. It shows what each team has played and how it went.";

/** Instead of points, when the data flags nothing. */
export const NO_EDGE = {
  title: "No clear edge for either team",
  say: "In every situation and on every map, both teams are too close to average, or the sample is too small, to say who is better.",
  next: "The sites and players below may help more.",
};

/** How often a flag from the first half of a team's matches was right in the second half. */
export function trustNote(r: S["ReliabilityOut"] | undefined): string | null {
  const b = r?.teams.backtest;
  if (!b?.flagged.rate || !b.not_flagged.rate) return null;
  return `How far to trust a full color: across ${b.subjects} teams, ${pct(b.flagged.rate)} of ${num(b.flagged.n)} flags from the first half of a team's matches pointed the same way in the second half. Without a flag it was ${pct(b.not_flagged.rate)}, and a coin toss would give 50%. The flagged gaps to the average were ${points(b.flagged.gap_before)} points at first and ${points(b.flagged.gap_after)} later.`;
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
