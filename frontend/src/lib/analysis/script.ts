import type { StageKey } from "./data";
import type { Light, Scan } from "./field";
import type { Area, Box } from "./layouts";

/**
 * What the points and the lights do in each stage, in milliseconds from its start. The charts use the same moments, so
 * a number appears when the line of light passes it.
 */
export type Layout = "emblems" | "core" | "wall" | "maps" | "form" | "waiting" | "hill" | "piles" | "board";

type Step = { at: number; to: Layout; ms: number; /** The part of the time in which the points leave one after another. */ spread: number; via?: boolean };

export const HILL = { at: 1000, ms: 3900, spread: 0.87 };
export const PILES = { at: 5150, ms: 1100, spread: 0.45 };

export const STEPS: Record<StageKey, readonly Step[]> = {
  rounds: [
    { at: 0, to: "emblems", ms: 450, spread: 0.3 },
    { at: 450, to: "wall", ms: 2500, spread: 0.6, via: true },
  ],
  situations: [{ at: 0, to: "core", ms: 1050, spread: 0.4 }],
  profile: [{ at: 0, to: "core", ms: 1050, spread: 0.4 }],
  players: [{ at: 0, to: "core", ms: 1050, spread: 0.4 }],
  maps: [{ at: 150, to: "maps", ms: 1900, spread: 0.6 }],
  form: [{ at: 0, to: "form", ms: 1500, spread: 0.5 }],
  simulation: [
    { at: 0, to: "waiting", ms: 950, spread: 0.3 },
    { ...HILL, to: "hill" },
    { ...PILES, to: "piles" },
  ],
  result: [{ at: 0, to: "board", ms: 1200, spread: 0.5 }],
};

type Pass = { way: Scan["way"]; from: number; to: number; gray?: boolean; /** The part of the chart that the line reads. */ area: Area };

export const SCANS: Record<StageKey, readonly Pass[]> = {
  rounds: [{ way: "sides", from: 2700, to: 4350, gray: true, area: "wall" }],
  situations: [{ way: "down", from: 250, to: 2500, area: "situations" }],
  profile: [{ way: "round", from: 350, to: 2350, area: "profile" }],
  players: [
    { way: "down", from: 150, to: 1050, area: "players" },
    { way: "down", from: 1750, to: 2500, area: "players" },
    { way: "down", from: 3350, to: 4100, area: "players" },
  ],
  maps: [{ way: "right", from: 1950, to: 3500, gray: true, area: "maps" }],
  form: [{ way: "right", from: 1300, to: 3400, area: "form" }],
  simulation: [],
  result: [{ way: "right", from: 1250, to: 1900, area: "board" }],
};

/** When the line is at this part of its way. */
export const passes = (stage: StageKey, part: number, pass = 0): number => {
  const { from, to } = SCANS[stage][pass];
  return from + part * (to - from);
};

/** Where the line is, from 0 to 1. */
export function scanned(stage: StageKey, time: number, pass = 0): number {
  const { from, to } = SCANS[stage][pass];
  return Math.min(1, Math.max(0, (time - from) / (to - from)));
}

/** The charts without points get their data as streaks of light. */
const RAIN: Partial<Record<StageKey, number>> = { situations: 900, profile: 900, players: 800 };

/** `areaOf`: the place of a part of the chart in the picture. */
export function lightOf(stage: StageKey, time: number, ms: number, areaOf: (area: Area) => Box): Light {
  const pass = SCANS[stage].findIndex((p) => time < p.to && (p.gray || time >= p.from));
  const scan = pass < 0 ? undefined : { ...SCANS[stage][pass], at: scanned(stage, time, pass), box: areaOf(SCANS[stage][pass].area) };
  const done = stage === "result";
  return {
    flow: stage === "rounds" ? (time < 2900 ? 1 : 0.5) : done ? 0.1 : 0.42,
    rain: time < (RAIN[stage] ?? 0) ? 1 : 0,
    work: done ? 0.12 : stage === "simulation" ? 1 : 0.7,
    ring: done ? 1 : time / ms,
    scan,
  };
}

/** The part of the simulated matches whose points have arrived at this moment (see `hill` in layouts.ts). */
export const simulated = (time: number): number => Math.min(1, Math.max(0, ((time - HILL.at) / HILL.ms - (1 - HILL.spread) * 0.8) / (HILL.spread * 0.97)));
