import type { S } from "../api";
import { mapName, num, pct, plural, points } from "../format";
import { currentMaps, edgesOf, prepPoints } from "../prep";
import { averageName } from "../teams";

/** What the analysis screen works with. Everything on it is counted or simulated from these answers of the API. */
export type Analysis = {
  prep: S["PrepOut"];
  logs: [us: S["RoundLog"], them: S["RoundLog"]];
  /** Missing while it is still being simulated. */
  simulation?: S["SimulationOut"];
  /** How often the simulation was right about past matches. */
  check?: S["SimulationCheck"];
};

export type Who = "us" | "them";
export const WHO: readonly Who[] = ["us", "them"];

/* ───────────── the stages ───────────── */

export const STAGES = [
  { key: "rounds", title: "Rounds", doing: "Reading every round", soon: "Every round both teams played", ms: 4800 },
  { key: "situations", title: "Situations", doing: "Comparing ten situations", soon: "Attack, defense, pistols, plants", ms: 3800 },
  { key: "profile", title: "Profiles", doing: "Drawing both profiles", soon: "Against the average of the circuit", ms: 3800 },
  { key: "players", title: "Players", doing: "Measuring the players", soon: "Five against five", ms: 5000 },
  { key: "maps", title: "Maps", doing: "Rating every map", soon: "Rounds won on each map", ms: 4400 },
  { key: "form", title: "Form", doing: "Following the form", soon: "Every map over time", ms: 4200 },
  { key: "simulation", title: "Simulations", doing: "Simulating 10,000 matches", soon: "10,000 matches", ms: 7000 },
  { key: "result", title: "Result", doing: "Putting it together", soon: "The chance of both teams", ms: 2600 },
] as const;
export type StageKey = (typeof STAGES)[number]["key"];

/* ───────────── rounds ───────────── */

/** One real round of one team. On the screen it is one point of light. */
export type RoundPoint = { who: 0 | 1; /** Which map of the team, 0 is the oldest. */ game: number; /** Which round of the map, from 0. */ round: number; won: boolean; map: string };

export function roundPoints(logs: Analysis["logs"]): RoundPoint[] {
  return logs.flatMap((log, who) => log.maps.flatMap((m, game) => [...m.rounds].map((letter, round) => ({ who: who as 0 | 1, game, round, won: letter === "A" || letter === "D", map: m.map }))));
}

export const roundsOf = (log: S["RoundLog"]) => log.maps.reduce((n, m) => n + m.rounds.length, 0);
export const roundsWon = (log: S["RoundLog"]) => log.maps.reduce((n, m) => n + m.own, 0);

/* ───────────── situations and profiles ───────────── */

/** The ten situations in few words. */
export function situationName(key: string, us: string, them: string, title: string): string {
  const names: Record<string, string> = {
    our_attack: `${us} on attack`,
    our_defense: `${us} on defense`,
    pistols: "Pistol rounds",
    first_blood: "The first kill",
    after_our_first_blood: `First kill for ${us}`,
    after_their_first_blood: `First kill for ${them}`,
    after_we_plant: `${us} plant the spike`,
    after_they_plant: `${them} plant the spike`,
    their_low_buys: `${them} on a low buy`,
    our_low_buys: `${us} on a low buy`,
  };
  return names[key] ?? title;
}

export type Axis = { key: string; label: string; us?: S["MatchupSide"]; them?: S["MatchupSide"] };

/** Clockwise from the top: attack stands on the right, defense on the left. */
const AXES: [metric: string, label: string][] = [
  ["first_kill_rate", "First kill"],
  ["fk_conversion", "After the first kill"],
  ["atk_round_win", "Attack"],
  ["post_plant_win", "After planting"],
  ["pistol_win", "Pistols"],
  ["retake_win", "Retakes"],
  ["def_round_win", "Defense"],
  ["fd_recovery", "One player down"],
];

/** The same eight rates of both teams. In a situation the two teams have different rates, so both are looked up by name. */
export function profileAxes(d: S["PrepOut"]): Axis[] {
  return AXES.map(([metric, label]) => ({
    key: metric,
    label,
    us: d.matchups.find((m) => m.us.metric === metric)?.us,
    them: d.matchups.find((m) => m.them.metric === metric)?.them,
  }));
}

/** How far a rate is from the average of the circuit: 0.052 is 5.2 points above it. */
export const offAverage = (s: S["MatchupSide"] | undefined): number | null => (s && s.rate !== null && s.league !== null ? s.rate - s.league : null);

/* ───────────── players ───────────── */

export type PlayerMeasure = { key: string; label: string; of: (p: Pick<S["PrepPlayer"], "adr" | "kd" | "fkpr">) => number | null; show: (v: number) => string };

export const PLAYER_MEASURES: PlayerMeasure[] = [
  { key: "adr", label: "Damage per round", of: (p) => p.adr, show: (v) => num(v, 1) },
  { key: "kd", label: "Kills per death", of: (p) => p.kd, show: (v) => num(v, 2) },
  { key: "fk", label: "First kills in 100 rounds", of: (p) => (p.fkpr === null ? null : p.fkpr * 100), show: (v) => num(v, 1) },
];

/* ───────────── maps ───────────── */

/** Rounds of both teams on the maps that are played at the moment, most played first. */
export function mapRows(d: S["PrepOut"]): S["PrepMap"][] {
  const played = (m: S["PrepMap"]) => (m.us?.rounds_played ?? 0) + (m.them?.rounds_played ?? 0);
  return currentMaps(d)
    .filter(played)
    .sort((a, b) => played(b) - played(a))
    .slice(0, 9);
}

/* ───────────── form ───────────── */

/** The line of the form chart is the average of this many maps. */
export const FORM_WINDOW = 10;
/** Before that many maps, there is no line. */
const FORM_FIRST = 4;

export type FormPoint = { time: number; /** Rounds won of all rounds of the map. */ value: number; /** The same over the last maps. */ mean: number | null; won: boolean };

export function formOf(log: S["RoundLog"]): FormPoint[] {
  return log.maps.map((m, i) => {
    const last = log.maps.slice(Math.max(0, i + 1 - FORM_WINDOW), i + 1);
    const won = last.reduce((n, x) => n + x.own, 0);
    const all = last.reduce((n, x) => n + x.own + x.other, 0);
    return {
      time: Date.parse(m.scheduled_start),
      value: m.own / Math.max(1, m.own + m.other),
      mean: last.length >= FORM_FIRST && all ? won / all : null,
      won: m.won,
    };
  });
}

/** Matches of the two teams against each other, for marks in the form chart. */
export function meetings([us, them]: Analysis["logs"]): { time: number; us: number; them: number }[] {
  const found = new Map<string, { time: number; us: number; them: number }>();
  for (const m of us.maps) {
    if (m.opponent_id !== them.team_id) continue;
    const match = found.get(m.series_id) ?? { time: Date.parse(m.scheduled_start), us: 0, them: 0 };
    match[m.won ? "us" : "them"]++;
    found.set(m.series_id, match);
  }
  return [...found.values()];
}

/** Maps won of the latest ones: [5, 10]. */
export function latest(log: S["RoundLog"], n = FORM_WINDOW): [won: number, played: number] {
  const last = log.maps.slice(-n);
  return [last.filter((m) => m.won).length, last.length];
}

/* ───────────── simulation ───────────── */

/** Matches won by us and by them. */
export function simulatedWins(s: S["SimulationOut"]): Record<Who, number> {
  const us = s.results.reduce((n, r) => n + (r.us > r.them ? r.matches : 0), 0);
  return { us, them: s.matches - us };
}

/** The result in a few words. Only what the simulation shows, so nobody "will win". */
export function verdict(a: Analysis): string {
  if (!a.simulation?.available) return "Both teams side by side";
  const wins = simulatedWins(a.simulation);
  const who: Who = wins.us >= wins.them ? "us" : "them";
  const share = wins[who] / a.simulation.matches;
  return share < 0.53 ? "Almost even" : `${share < 0.6 ? "Slight edge" : share < 0.75 ? "Advantage" : "Big advantage"} for ${a.prep[who].name}`;
}

export type Share = { share: number; won: number; of: number };

/**
 * The two big numbers of the result: the simulated matches that each team won. Teams that cannot be simulated never
 * met the same opponents, so each one has the rounds that it won in its own circuit.
 */
export function sharesOf(a: Analysis): Record<Who, Share> {
  const share = (won: number, of: number): Share => ({ share: won / Math.max(1, of), won, of });
  const s = a.simulation;
  if (s?.available) {
    const wins = simulatedWins(s);
    return { us: share(wins.us, s.matches), them: share(wins.them, s.matches) };
  }
  const [us, them] = a.logs.map((log) => share(roundsWon(log), roundsOf(log)));
  return { us, them };
}

/** The map that helps a team most in the simulation. Without one, where it won most of its rounds. */
export function bestMap(a: Analysis, who: Who): { map: string; rate: number } | undefined {
  const s = a.simulation;
  const maps = s?.available
    ? s.maps.filter((m) => m.played >= s.matches * 0.05).map((m) => ({ map: m.map, rate: who === "us" ? m.won / m.played : 1 - m.won / m.played }))
    : mapRows(a.prep).flatMap((m) => (m[who] && m[who].maps >= 3 && m[who].round_win_rate !== null ? [{ map: m.map, rate: m[who].round_win_rate }] : []));
  return maps.sort((x, y) => y.rate - x.rate)[0];
}

/* ───────────── what was found ───────────── */

/** `who` has the advantage. Without it, the finding is about both. */
export type Finding = { who?: Who; text: string };

const names = (a: Analysis): Record<Who, string> => ({ us: a.prep.us.name, them: a.prep.them.name });

/** The findings of a stage in full sentences. They only repeat what the numbers of the stage show. */
export function findingsOf(stage: StageKey, a: Analysis): Finding[] {
  const { prep, logs } = a;
  const name = names(a);
  switch (stage) {
    case "rounds": {
      const share = logs.map((log) => roundsWon(log) / Math.max(1, roundsOf(log)));
      return [{ text: `${name.us} won ${pct(share[0], 1)} of their rounds, ${name.them} ${pct(share[1], 1)}.` }];
    }
    case "situations": {
      const edges = WHO.flatMap((who) => edgesOf(prep, who).map((edge) => ({ who, edge, point: prepPoints(prep).find((p) => p.key === edge.key)! }))).filter((x) => !x.point.map);
      if (!edges.length) return [{ text: "No situation gives one of the teams a clear edge." }];
      return edges.slice(0, 2).map(({ who, edge, point }) => {
        const { rate, average, lit } = point[who];
        return { who, text: `${name[who]} have a clear edge ${edge.text}${lit && average != null ? `: ${pct(rate, 1)}, the average is ${pct(average, 1)}` : ""}.` };
      });
    }
    case "profile": {
      const sides = profileAxes(prep).flatMap((axis) => WHO.map((who) => ({ who, label: axis.label.toLowerCase(), side: axis[who] })));
      const clear = sides.filter((x) => x.side?.verdict === "above" || x.side?.verdict === "below").sort((x, y) => Math.abs(offAverage(y.side) ?? 0) - Math.abs(offAverage(x.side) ?? 0));
      if (!clear.length) {
        const same = prep.us.baseline_circuit === prep.them.baseline_circuit;
        return [{ text: `Both teams are close to the ${same ? averageName(prep.us.baseline_circuit) : "average of their circuit"} in all eight rates.` }];
      }
      return clear.slice(0, 2).map(({ who, label, side }) => {
        const gap = offAverage(side) ?? 0;
        return { who: gap > 0 ? who : who === "us" ? "them" : "us", text: `${name[who]}, ${label}: ${points(Math.abs(gap))} points ${gap > 0 ? "above" : "below"} the average.` };
      });
    }
    case "players": {
      const all = WHO.flatMap((who) => prep[who].lineup.map((p) => ({ who, name: p.name, adr: p.adr })));
      const best = all.filter((p) => p.adr !== null).sort((x, y) => (y.adr ?? 0) - (x.adr ?? 0))[0];
      return best ? [{ who: best.who, text: `${best.name} (${name[best.who]}) does the most damage: ${num(best.adr, 1)} per round.` }] : [];
    }
    case "maps": {
      const clear = mapRows(prep).filter((m) => m.edge === "us" || m.edge === "them");
      if (!clear.length) return [{ text: "No map gives one of the teams a clear edge." }];
      return clear.slice(0, 2).map((m) => ({ who: m.edge as Who, text: `${mapName(m.map)}: ${name.us} won ${pct(m.us?.round_win_rate)} of the rounds, ${name.them} ${pct(m.them?.round_win_rate)}.` }));
    }
    case "form": {
      const [us, them] = logs.map((log) => latest(log));
      return [{ text: `${name.us} won ${us[0]} of the last ${plural(us[1], "map")}, ${name.them} ${them[0]} of ${them[1]}.` }];
    }
    case "simulation": {
      const s = a.simulation;
      if (!s) return [];
      if (!s.available) return [{ text: s.reason ?? "There is no simulation for these teams." }];
      const wins = simulatedWins(s);
      const who: Who = wins.us >= wins.them ? "us" : "them";
      return [{ who, text: `${name[who]} won ${num(wins[who])} of ${num(s.matches)} simulated matches.` }];
    }
    default:
      return [];
  }
}

/** The name of a stage while it runs. */
export function doingText(stage: StageKey, a: Analysis): string {
  if (stage === "simulation" && a.simulation && !a.simulation.available) return "No simulation possible";
  return STAGES.find((s) => s.key === stage)!.doing;
}

/** What stands below a finished stage in the list. */
export function doneText(stage: StageKey, a: Analysis): string {
  switch (stage) {
    case "rounds":
      return `${num(roundsOf(a.logs[0]) + roundsOf(a.logs[1]))} rounds, ${plural(a.logs[0].maps.length + a.logs[1].maps.length, "map")}`;
    case "situations": {
      const n = prepPoints(a.prep).filter((p) => !p.map && p.benefit !== "both").length;
      return n ? plural(n, "clear edge") : "No clear edge";
    }
    case "profile":
      return "8 rates of both teams";
    case "players":
      return `${plural(a.prep.us.lineup.length + a.prep.them.lineup.length, "player")}, ${PLAYER_MEASURES.length} measures`;
    case "maps": {
      const rows = mapRows(a.prep);
      const n = rows.filter((m) => m.edge === "us" || m.edge === "them").length;
      return `${plural(rows.length, "map")}, ${n ? plural(n, "clear edge") : "no clear edge"}`;
    }
    case "form":
      return `Last maps: ${a.logs.map((log) => latest(log).join(" of ")).join(" and ")}`;
    case "simulation":
      return a.simulation?.available ? `${num(a.simulation.matches)} matches` : "Not possible for these teams";
    case "result": {
      if (!a.simulation?.available) return "Everything in one place";
      const wins = simulatedWins(a.simulation);
      const who: Who = wins.us >= wins.them ? "us" : "them";
      return `${names(a)[who]} won ${pct(wins[who] / a.simulation.matches)}`;
    }
  }
}
