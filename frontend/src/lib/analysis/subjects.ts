import type { S } from "../api";
import { mapName, num, pct, plural, points, prettyId } from "../format";
import { averageName, circuitName } from "../teams";
import { formOf, latest, type Finding, type FormPoint, type Who } from "./data";
import { ATTACK, DEFENSE, seated, TONE, type Group, type Moment, type Range, type Seats, type Seed } from "./layouts";

/**
 * What the analysis screen shows of one team, one player or all matches. As for two teams, everything is counted from
 * the answers of the API.
 */
export type TeamNumbers = { who: Who; profile: S["TeamProfile"]; log: S["RoundLog"] };
export type PlayerNumbers = { who: Who; profile: S["PlayerProfile"] };
export type LeagueNumbers = S["OverviewOut"];

const from = (start: number, count: number) => Array.from({ length: count }, (_, i) => start + i);
/** "+5.2": points above the average. */
const signed = (v: number) => `${v >= 0 ? "+" : "−"}${points(Math.abs(v))}`;
/** Our own team or player waits at the left emblem, any other one at the right emblem, where the light of the robot has its color. */
export const seedsOf = (n: number, who: Who): Seed[] => from(0, n).map(() => ({ side: who === "us" ? 0 : 1, color: TONE[who] }));

/* ───────────── one team: a point is a round ───────────── */

export type TeamRound = { game: number; k: number; map: string; attack: boolean; won: boolean };

export function teamRounds(log: S["RoundLog"]): TeamRound[] {
  return log.maps.flatMap((m, game) => [...m.rounds].map((letter, k) => ({ game, k, map: m.map, attack: letter.toUpperCase() === "A", won: letter === letter.toUpperCase() })));
}

const sideColor = (attack: boolean) => (attack ? ATTACK : DEFENSE);

/** One column for each map. Attack stands above the line, defense below it. */
export const teamSkyline = ({ log }: TeamNumbers): Seats => ({ columns: log.maps.length, of: teamRounds(log).map((r) => ({ column: r.game, up: r.attack, bright: r.won, color: sideColor(r.attack) })) });
export const teamGames = ({ log }: TeamNumbers) => log.maps.map((m) => ({ rounds: m.rounds.length, text: `${mapName(m.map)} ${m.own}–${m.other} against ${m.opponent_name}` }));

/** Clockwise from the top: attack stands on the right, defense on the left. */
const RATES: [metric: string, label: string][] = [
  ["first_kill_rate", "First kill"],
  ["fk_conversion", "After the first kill"],
  ["atk_round_win", "Attack"],
  ["plant_rate", "Planting"],
  ["post_plant_win", "After planting"],
  ["pistol_win", "Pistols"],
  ["anti_eco_win", "Against low buys"],
  ["retake_win", "Retakes"],
  ["def_round_win", "Defense"],
  ["fd_recovery", "One player down"],
];
/** The rates of a team against the average of its circuit. `clear`: the API flags it as a strength or a weakness. */
export function teamRates({ profile: d }: TeamNumbers) {
  return RATES.map(([metric, label]) => {
    const [rate, average] = [d.round_metrics[metric]?.rate ?? null, d.baseline_metrics[metric]?.rate ?? null];
    const gap = rate === null || average === null ? null : rate - average;
    return { metric, label, rate, average, gap, text: gap === null ? "–" : signed(gap), clear: d.strengths_weaknesses.some((f) => f.metric === metric) };
  });
}

/** From the cheapest rounds to the most expensive ones. */
const BUYS: [buy: string, label: string][] = [
  ["pistol", "Pistol"],
  ["eco", "Eco"],
  ["semi-eco", "Semi-eco"],
  ["semi-buy", "Semi-buy"],
  ["full-buy", "Full buy"],
];
export const teamBuys = ({ profile: d }: TeamNumbers) => BUYS.flatMap(([buy, label]) => d.economy.filter((e) => e.buy === buy && e.n).map(({ n, won, rate }) => ({ buy, label, n, won, rate })));

/** The same rounds, sorted by what the team bought. Which round is which does not matter here, only how many were won. */
export function teamBuySeats(a: TeamNumbers): Seats {
  const rounds = teamRounds(a.log);
  const [won, lost] = [true, false].map((w) => rounds.flatMap((r, i) => (r.won === w ? [i] : [])));
  const buys = teamBuys(a);
  const color = TONE[a.who];
  return seated(
    rounds.length,
    buys.length,
    buys.flatMap((b, column): Group[] => [
      { column, up: true, bright: true, color, from: won, count: b.won },
      { column, up: true, bright: false, color, from: lost, count: b.n - b.won },
    ]),
  );
}

/** The maps of a team, most played first. */
export const teamMaps = ({ profile: d }: TeamNumbers, most: number) => [...d.maps].sort((x, y) => y.rounds_played - x.rounds_played).slice(0, most);

export function teamMapSeats(a: TeamNumbers, most: number): Seats {
  const maps = teamMaps(a, most).map((m) => m.map);
  return {
    columns: maps.length,
    of: teamRounds(a.log).map((r) => {
      const column = maps.indexOf(r.map);
      return column < 0 ? undefined : { column, up: r.attack, bright: r.won, color: sideColor(r.attack) };
    }),
  };
}

/** The current five, or whoever played most of the rounds. */
export const teamFive = ({ profile: d }: TeamNumbers) => [...d.roster].sort((x, y) => Number(y.recent_maps > 0) - Number(x.recent_maps > 0) || y.rounds - x.rounds).slice(0, 5);

export const teamForm = (a: TeamNumbers): FormPoint[] => formOf(a.log);
export const teamMoments = (a: TeamNumbers): Moment[] => teamRounds(a.log).map((r) => ({ line: 0, at: r.game, k: r.k, color: TONE[a.who] }));

/** What is found about one team or one player has its color. */
const own =
  <A extends { who: Who }>(found: (a: A) => string[]) =>
  (a: A): Finding[] =>
    found(a).map((text) => ({ text, who: a.who }));

/** The findings of a team, by stage. */
export const teamFound = {
  rounds: own(({ profile: d }: TeamNumbers) => [`${d.team.name} won ${pct(d.summary.atk_round_win_rate, 1)} of their attack rounds and ${pct(d.summary.def_round_win_rate, 1)} of their defense rounds.`]),
  profile: own(({ profile: d }: TeamNumbers) => {
    const average = averageName(d.baseline_circuit);
    if (!d.strengths_weaknesses.length) return [`No rate is clearly different from the ${average}.`];
    return d.strengths_weaknesses.slice(0, 2).map((f) => `${f.verdict === "strength" ? "Strength" : "Weakness"}: ${f.label}, ${pct(f.rate, 1)}. The ${average} is ${pct(f.baseline, 1)}.`);
  }),
  buys: own((a: TeamNumbers) => {
    const full = teamBuys(a).find((b) => b.buy === "full-buy");
    return full ? [`${pct(full.rate, 1)} of ${plural(full.n, "round")} with a full buy were won.`] : [];
  }),
  players: own((a: TeamNumbers) => {
    const best = teamFive(a).reduce<S["RosterPlayer"] | undefined>((top, p) => ((p.adr ?? 0) > (top?.adr ?? 0) ? p : top), undefined);
    return best ? [`${best.name} does the most damage: ${num(best.adr, 1)} per round.`] : [];
  }),
  maps: own((a: TeamNumbers) => {
    // A map that was played only once or twice says nothing.
    const known = a.profile.maps.filter((m) => m.maps >= 3 && m.round_win_rate !== null).sort((x, y) => y.round_win_rate! - x.round_win_rate!);
    const [best, worst] = [known[0], known.at(-1)];
    if (!best || !worst || best === worst) return [];
    return [`Most rounds won on ${mapName(best.map)}: ${pct(best.round_win_rate)}. Fewest on ${mapName(worst.map)}: ${pct(worst.round_win_rate)}.`];
  }),
  form: own(({ profile: d, log }: TeamNumbers) => {
    const [won, played] = latest(log);
    return [`${d.team.name} won ${won} of the last ${plural(played, "map")}.`];
  }),
};

/* ───────────── one player: a point is a kill or a death ───────────── */

type Split = { kills: number; deaths: number };
/** Kills stand above, deaths below, for one group after another. */
function killSeats({ who, profile: d }: PlayerNumbers, groups: readonly Split[]): Seats {
  const { kills, deaths } = d.totals;
  const [ups, downs] = [from(0, kills), from(kills, deaths)];
  const color = TONE[who];
  return seated(
    kills + deaths,
    groups.length,
    groups.flatMap((g, column): Group[] => [
      { column, up: true, bright: true, color, from: ups, count: g.kills },
      { column, up: false, bright: false, color, from: downs, count: g.deaths },
    ]),
  );
}

export const playerPoints = ({ profile: d }: PlayerNumbers) => d.totals.kills + d.totals.deaths;
export const playerSkyline = (a: PlayerNumbers) => killSeats(a, a.profile.trend);
export const playerGames = ({ profile: d }: PlayerNumbers) => d.trend.map((t) => ({ rounds: t.rounds, text: `${t.kills} kills and ${plural(t.deaths, "death")} against ${t.opponent ?? "an unknown team"}` }));

const most = <T extends { rounds: number }>(list: readonly T[], n: number) => [...list].sort((x, y) => y.rounds - x.rounds).slice(0, n);
export const playerAgents = ({ profile: d }: PlayerNumbers, n: number) => most(d.agents, n);
export const playerMaps = ({ profile: d }: PlayerNumbers, n: number) => most(d.maps, n);
export const playerAgentSeats = (a: PlayerNumbers, n: number) => killSeats(a, playerAgents(a, n));
export const playerMapSeats = (a: PlayerNumbers, n: number) => killSeats(a, playerMaps(a, n));

export const playerWeapons = ({ profile: d }: PlayerNumbers, n: number) => [...d.weapons].sort((x, y) => y.kills - x.kills).slice(0, n);
/** The kills once more, now by weapon. The bright ones ended with a hit to the head. */
export function playerWeaponSeats(a: PlayerNumbers, n: number): Seats {
  const kills = from(0, a.profile.totals.kills);
  const color = TONE[a.who];
  const weapons = playerWeapons(a, n);
  return seated(
    playerPoints(a),
    weapons.length,
    weapons.flatMap((w, column): Group[] => [
      { column, up: true, bright: true, color, from: kills, count: w.headshots },
      { column, up: true, bright: false, color, from: kills, count: w.kills - w.headshots },
    ]),
  );
}

/** Shorter than the labels of the API. */
const HABITS: Record<string, string | undefined> = {
  adr: "Damage",
  fkpr: "First kills",
  fdpr: "First deaths",
  opening_win_rate: "Opening duels won",
  hs_kill_pct: "Final headshots",
  casts_per_round: "Abilities used",
  traded_death_pct: "Deaths traded",
  operator_round_share: "Operator rounds",
  kast: "KAST",
};
/** The habits of a player against others with the same role. The gaps are relative: +0.21 is 21% more. */
export function playerHabits({ profile: d }: PlayerNumbers) {
  return d.tendencies.map((t) => {
    const percent = Math.round(Math.abs(t.relative_diff) * 100);
    return { key: t.metric, label: HABITS[t.metric] ?? t.label, gap: t.relative_diff, text: percent ? `${t.relative_diff > 0 ? "+" : "−"}${percent}%` : "0%", clear: t.direction === "higher" || t.direction === "lower" };
  });
}
export const playerPeers = ({ profile: d }: PlayerNumbers) => (d.main_role ? `other ${d.baseline_circuit === "all" ? "" : `${circuitName(d.baseline_circuit)} `}${d.main_role}s` : "other players");

/** The line of a player is the average damage over this many matches. */
export const PLAYER_WINDOW = 5;
export function playerForm({ profile: d }: PlayerNumbers): FormPoint[] {
  return d.trend.map((t, i) => {
    const last = d.trend.slice(Math.max(0, i + 1 - PLAYER_WINDOW), i + 1).filter((x) => x.adr !== null);
    const rounds = last.reduce((n, x) => n + x.rounds, 0);
    return { time: Date.parse(t.date), value: t.adr ?? 0, mean: last.length >= 2 && rounds ? last.reduce((sum, x) => sum + x.adr! * x.rounds, 0) / rounds : null, won: t.maps_won * 2 > t.maps };
  });
}
/** From where to where the damage goes, in steps of 20. */
export function playerRange(form: readonly FormPoint[]): { range: Range; ticks: number[] } {
  const values = form.map((p) => p.value);
  const [low, high] = [Math.floor((Math.min(...values) - 6) / 20) * 20, Math.ceil((Math.max(...values) + 6) / 20) * 20];
  const step = high - low > 140 ? 40 : 20;
  return { range: [Math.max(0, low), high], ticks: from(1, Math.ceil((high - low) / step) - 1).map((i) => Math.max(0, low) + i * step) };
}
/** Kills and deaths of a match lie on its spot. */
export function playerMoments({ who, profile: d }: PlayerNumbers): (Moment | undefined)[] {
  const out = new Array<Moment | undefined>(d.totals.kills + d.totals.deaths).fill(undefined);
  let [kill, death] = [0, d.totals.kills];
  d.trend.forEach((t, at) => {
    for (let k = 0; k < t.kills; k++) out[kill++] = { line: 0, at, k, color: TONE[who] };
    for (let k = 0; k < t.deaths; k++) out[death++] = { line: 0, at, k: t.kills + k, color: TONE[who] };
  });
  return out;
}

export const playerFound = {
  matches: own(({ profile: { player, totals: t } }: PlayerNumbers) => [`${player.name} has ${plural(t.kills, "kill")} and ${plural(t.deaths, "death")} in ${plural(t.rounds, "round")}: ${num(t.kd, 2)} kills per death.`]),
  habits: own((a: PlayerNumbers) => {
    const clear = playerHabits(a)
      .filter((h) => h.clear)
      .sort((x, y) => Math.abs(y.gap) - Math.abs(x.gap));
    if (!clear.length) return [a.profile.tendencies.length ? `No habit is clearly different from ${playerPeers(a)}.` : "There are not enough rounds to compare the habits."];
    return clear.slice(0, 2).map((h) => `${h.label}: ${h.text.replace(/^[+−]/, "")} ${h.gap > 0 ? "more" : "less"} than ${playerPeers(a)}.`);
  }),
  agents: own((a: PlayerNumbers) => {
    const [first] = playerAgents(a, 1);
    return first?.agent_name ? [`Most played: ${first.agent_name}, ${plural(first.maps, "map")} with ${num(first.kd, 2)} kills per death.`] : [];
  }),
  maps: own((a: PlayerNumbers) => {
    const known = a.profile.maps.filter((m) => m.maps >= 3 && m.kd !== null).sort((x, y) => y.kd! - x.kd!);
    return known[0] ? [`Most kills per death on ${mapName(known[0].map)}: ${num(known[0].kd, 2)} in ${plural(known[0].maps, "map")}.`] : [];
  }),
  weapons: own((a: PlayerNumbers) => {
    const [first] = playerWeapons(a, 1);
    return first ? [`${plural(first.kills, "kill")} with the ${prettyId(first.weapon)}, ${pct(first.headshots / Math.max(1, first.kills))} with a final hit to the head.`] : [];
  }),
  form: own((a: PlayerNumbers) => {
    const mean = playerForm(a).at(-1)?.mean ?? null;
    return mean === null ? [] : [`${num(mean, 1)} damage per round over the last ${plural(Math.min(PLAYER_WINDOW, a.profile.trend.length), "match", "matches")}, ${num(a.profile.totals.adr, 1)} over all.`];
  }),
};

/* ───────────── all matches: a point is a few rounds ───────────── */

/** More points than this are too many for a small graphics card. */
const MOST_POINTS = 9000;
/** So many rounds are one point. */
export const roundsPerPoint = (a: LeagueNumbers) => Math.max(1, Math.ceil(a.kpis.rounds / MOST_POINTS));

/** The maps with the most rounds, and how many points attack and defense have there. */
export function leagueMaps(a: LeagueNumbers, n: number) {
  const unit = roundsPerPoint(a);
  return [...a.map_frequency]
    .sort((x, y) => y.rounds - x.rounds)
    .slice(0, n)
    .map((m) => {
      const attack = Math.round((m.rounds * (m.atk_round_win_rate ?? 0)) / unit);
      return { ...m, attack, defense: Math.round(m.rounds / unit) - attack };
    });
}
export const leaguePoints = (a: LeagueNumbers) => leagueMaps(a, Infinity).reduce((sum, m) => sum + m.attack + m.defense, 0);
export function leagueSeats(a: LeagueNumbers, n: number): Seats {
  const all = from(0, leaguePoints(a));
  const maps = leagueMaps(a, n);
  return seated(
    all.length,
    maps.length,
    maps.flatMap((m, column): Group[] => [
      { column, up: true, bright: true, color: ATTACK, from: all, count: m.attack },
      { column, up: false, bright: true, color: DEFENSE, from: all, count: m.defense },
    ]),
  );
}

export const leagueFound = {
  maps(a: LeagueNumbers): Finding[] {
    const sided = leagueMaps(a, Infinity)
      .filter((m) => m.favors === "attack" || m.favors === "defense")
      .sort((x, y) => Math.abs(y.atk_round_win_rate! - 0.5) - Math.abs(x.atk_round_win_rate! - 0.5));
    if (!sided.length) return [{ text: "No map clearly helps attack or defense." }];
    return sided.slice(0, 2).map((m) => ({ text: `${mapName(m.map)} helps ${m.favors}: it won ${pct(m.favors === "attack" ? m.atk_round_win_rate : 1 - m.atk_round_win_rate!, 1)} of ${plural(m.rounds, "round")}.` }));
  },
  teams(a: LeagueNumbers): Finding[] {
    const best = [...a.team_comparison].sort((x, y) => (y.round_win_rate ?? 0) - (x.round_win_rate ?? 0))[0];
    return best ? [{ text: `Of the ${a.team_comparison.length} teams with the most maps, ${best.name} won the most rounds: ${pct(best.round_win_rate, 1)}.` }] : [];
  },
  players(a: LeagueNumbers): Finding[] {
    const best = a.top_players[0];
    return best ? [{ text: `${best.name}${best.team_name ? ` (${best.team_name})` : ""} does the most damage: ${num(best.adr, 1)} per round.` }] : [];
  },
  agents(a: LeagueNumbers): Finding[] {
    const best = a.agent_meta[0];
    return best ? [{ text: `${best.name} is picked most often: for ${pct(best.pick_rate)} of all line-ups.` }] : [];
  },
};
