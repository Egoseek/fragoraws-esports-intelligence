import type { Area, Box } from "./layouts";
import type { Light, LookName, Scan } from "./look";

/**
 * All times of a stage are written in its own milliseconds, and so many of them pass in one on a watch. With this one
 * number the whole analysis is slower or faster, and everything in it stays together.
 */
export const PACE = 1.5;

/**
 * What the points and the lights do in each kind of stage, in milliseconds from its start. The charts use the same
 * moments, so a number appears when the line of light passes it.
 */
export type Timing = "rounds" | "skyline" | "opening" | "situations" | "profile" | "players" | "columns" | "form" | "simulation" | "result" | "report";

/** Where the points are. "emblems" and "hands" (of the robot) are the same in all stages, the others belong to one stage. In the calm look there is no robot, and points in "hands" cannot be seen. */
export type Layout = "emblems" | "hands" | "chart" | "hill" | "piles";

type Step = {
  at: number;
  to: Layout;
  ms: number;
  /** The part of the time in which the points leave one after another. */
  spread: number;
  /** All points pass through the hands. */
  via?: boolean;
  /** For the calm look: new points come from so far above their place, in rem. */
  rise?: number;
  /** For the calm look: the points of this layout stay and only change their places. All others go out, and new ones appear. */
  glide?: Layout;
  /** The points do not follow the clock. They go as far as the report is written. */
  written?: boolean;
};

export const HILL = { at: 1000, ms: 3900, spread: 0.87 };
export const PILES = { at: 5150, ms: 1100, spread: 0.45 };

/** In the last stage, the first letters appear at this moment. */
export const WRITES_FROM = 900;

/** The first stage: all points come out of the emblems and go through the hands. */
const ARRIVE: readonly Step[] = [
  { at: 0, to: "emblems", ms: 450, spread: 0.3 },
  { at: 450, to: "chart", ms: 2500, spread: 0.6, via: true },
];
const INTO_HANDS: readonly Step[] = [{ at: 0, to: "hands", ms: 1050, spread: 0.4 }];

/** The calm look: the points of the last chart go out at once, and new ones appear in their places. */
const OUT: Step = { at: 0, to: "hands", ms: 1, spread: 0 };
/** In the first stage, the lines reach the ring before that. */
const APPEAR: readonly Step[] = [OUT, { at: 1250, to: "chart", ms: 1600, spread: 0.68, rise: 0.75 }];

export const STEPS: Record<LookName, Record<Timing, readonly Step[]>> = {
  strong: {
    rounds: ARRIVE,
    skyline: ARRIVE,
    opening: ARRIVE,
    situations: INTO_HANDS,
    profile: INTO_HANDS,
    players: INTO_HANDS,
    columns: [{ at: 150, to: "chart", ms: 1900, spread: 0.6 }],
    form: [{ at: 0, to: "chart", ms: 1500, spread: 0.5 }],
    simulation: [
      { at: 0, to: "hands", ms: 950, spread: 0.3 },
      { ...HILL, to: "hill" },
      { ...PILES, to: "piles" },
    ],
    result: [{ at: 0, to: "chart", ms: 1200, spread: 0.5 }],
    report: [
      { at: 0, to: "hands", ms: WRITES_FROM, spread: 0.4 },
      { at: WRITES_FROM, to: "chart", ms: 1, spread: 0.98, written: true },
    ],
  },
  calm: {
    rounds: APPEAR,
    skyline: APPEAR,
    opening: APPEAR,
    situations: [OUT],
    profile: [OUT],
    players: [OUT],
    columns: [{ at: 0, to: "chart", ms: 1900, spread: 0.62, rise: 0.75 }],
    form: [{ at: 0, to: "chart", ms: 1300, spread: 0.55, rise: 0.75 }],
    simulation: [OUT, { ...HILL, to: "hill", rise: 3 }, { ...PILES, spread: 0.25, to: "piles", glide: "hill" }],
    result: [{ at: 0, to: "chart", ms: 1200, spread: 0.25, rise: 0.75, glide: "piles" }],
    report: [OUT, { at: WRITES_FROM, to: "chart", ms: 1, spread: 0.98, rise: 0.5, written: true }],
  },
};

type Pass = { way: Scan["way"]; from: number; to: number; gray?: boolean; /** The part of the chart that the line reads. */ area: Area };

export const SCANS: Record<Timing, readonly Pass[]> = {
  rounds: [{ way: "sides", from: 2700, to: 4350, gray: true, area: "wall" }],
  // All columns stand in one row, so one line reads them.
  skyline: [{ way: "right", from: 2700, to: 4350, gray: true, area: "skyline" }],
  opening: [{ way: "right", from: 2700, to: 4350, gray: true, area: "columns" }],
  situations: [{ way: "down", from: 250, to: 2500, area: "situations" }],
  profile: [{ way: "round", from: 350, to: 2350, area: "profile" }],
  players: [
    { way: "down", from: 150, to: 1050, area: "players" },
    { way: "down", from: 1750, to: 2500, area: "players" },
    { way: "down", from: 3350, to: 4100, area: "players" },
  ],
  columns: [{ way: "right", from: 1950, to: 3500, gray: true, area: "columns" }],
  form: [{ way: "right", from: 1300, to: 3400, area: "form" }],
  simulation: [],
  result: [{ way: "right", from: 1250, to: 1900, area: "board" }],
  report: [],
};

/** In these stages, the points are first put into their places, from this moment until the line begins to read them. */
const PUT: Partial<Record<Timing, number>> = { rounds: 450, skyline: 450, opening: 450, columns: 150, form: 0 };

/** The part of the points that are on their way or in their places, from 0 to 1. */
export function sorted(stage: Timing, time: number): number {
  const from = PUT[stage] ?? 0;
  return Math.min(1, Math.max(0, (time - from) / (SCANS[stage][0].from - from)));
}

/** When the line is at this part of its way. */
export const passes = (stage: Timing, part: number, pass = 0): number => {
  const { from, to } = SCANS[stage][pass];
  return from + part * (to - from);
};

/** Where the line is, from 0 to 1. */
export function scanned(stage: Timing, time: number, pass = 0): number {
  const { from, to } = SCANS[stage][pass];
  return Math.min(1, Math.max(0, (time - from) / (to - from)));
}

/** The charts without points get their data as streaks of light. */
const RAIN: Partial<Record<Timing, number>> = { situations: 900, profile: 900, players: 800 };

/** In the calm look, one light falls from the ring to the chart before its points appear. While matches are simulated, one follows the other. */
const FALL = 700;
const FALLS_AT: Partial<Record<Timing, number>> = { rounds: 850, skyline: 850, opening: 850, simulation: HILL.at - FALL * 0.7 };

function dropAt(stage: Timing, time: number): number | undefined {
  const since = time - (FALLS_AT[stage] ?? Infinity);
  const falls = stage === "simulation" ? Math.ceil((HILL.ms * HILL.spread) / FALL) : 1;
  return since < 0 || since >= falls * FALL ? undefined : (since % FALL) / FALL;
}

/** What the ribbon and the ring of the calm look do. The film of the robot has its own streams, so the strong look has nothing of it. */
type Ribbon = Pick<Light, "flow" | "out" | "work" | "ring">;
const NO_RIBBON: Ribbon = { flow: 0, out: 0, work: 0, ring: 0 };

/** The first stage of every analysis. */
const OPENS: readonly Timing[] = ["rounds", "skyline", "opening"];

/** `ms`: how long the stage is. `areaOf`: the place of a part of the chart in the picture. */
export function lightOf(look: LookName, stage: Timing, time: number, ms: number, areaOf: (area: Area) => Box): Light {
  const pass = SCANS[stage].findIndex((p) => time < p.to && (p.gray || time >= p.from));
  const scan = pass < 0 ? undefined : { ...SCANS[stage][pass], at: scanned(stage, time, pass), box: areaOf(SCANS[stage][pass].area) };
  if (look === "strong") return { ...NO_RIBBON, rain: time < (RAIN[stage] ?? 0) ? 1 : 0, scan };
  return {
    flow: !OPENS.includes(stage) ? 0.42 : time < 2900 ? 1 : 0.5,
    // Each stage gives a little to the report when its numbers are read.
    out: time > ms * 0.6 ? 0.6 : 0.12,
    work: stage === "simulation" ? 1 : 0.7,
    ring: Math.min(1, time / ms),
    rain: 0,
    drop: dropAt(stage, time),
    scan,
  };
}

/** While nothing is read. "waits": the numbers are on their way. "stuck": it went wrong. "over": the stage is finished. */
const RESTS = {
  waits: { flow: 0.3, out: 0, work: 0.25, ring: 0 },
  stuck: { flow: 0.1, out: 0, work: 0.25, ring: 0 },
  over: { flow: 0.1, out: 0.1, work: 0.12, ring: 1 },
} satisfies Record<string, Ribbon>;
export const restLight = (look: LookName, why: keyof typeof RESTS): Light => ({ ...(look === "calm" ? RESTS[why] : NO_RIBBON), rain: 0 });

/** How far the report is. */
export type Writing = {
  /** From 0 to 1. */
  written: number;
  /** The part of its letters that are on their way to the page. */
  air: number;
  /** The line that checks the figures goes down the page, from 0 to 1. */
  check: number;
};

/** The light while the report is written: it runs into the emblem of the report. Before the first word, the ring still gets data. */
export function reportLight(look: LookName, { written, check }: Writing, sheet: Box): Light {
  const writes = written > 0 && written < 1;
  const ribbon = look === "calm" ? { flow: written ? 0.25 : 0.8, out: writes ? 1 : 0.35, work: written < 1 ? 1 : 0.35, ring: written } : { ...NO_RIBBON, out: writes ? 1 : 0 };
  return { ...ribbon, rain: 0, scan: check > 0 && check < 1 ? { way: "down", at: check, box: sheet } : undefined };
}

/** The part of the simulated matches whose points have arrived at this moment (see `hill` in layouts.ts). */
export const simulated = (time: number): number => Math.min(1, Math.max(0, ((time - HILL.at) / HILL.ms - (1 - HILL.spread) * 0.8) / (HILL.spread * 0.97)));
