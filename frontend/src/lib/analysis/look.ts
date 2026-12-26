import { LIME, type Box, type Cloud, type Rgb, type Tip } from "./layouts";

/**
 * How the light of the analysis screen looks. While an AI works, streams of data run into a turning cube, and the points
 * fly through it: look-core.ts. The fixed rules have a calm look, a few thin lines that run through a ring:
 * look-ribbon.ts. Here is what both need. The canvas that they are drawn on is in field.ts.
 */
export type LookName = "core" | "ribbon";

export type Place = { w: number; h: number; core: Tip & { r: number }; tips: readonly [Tip, Tip]; /** Half the height of an emblem. */ tip: number; chart: Box; ends: Ends };

/** The emblems on the left and on the right. `takes`: the light runs out of the core into it, like into the report. */
export type End = { color: Rgb; takes?: boolean };
export type Ends = readonly [End, End];

/** A line of light that reads the chart, `at` goes from 0 to 1. */
export type Scan = {
  /** sides: from both edges to the middle. right and down: once over the chart. round: like the hand of a clock. */
  way: "sides" | "right" | "down" | "round";
  at: number;
  /** Points that were not read yet are gray. */
  gray?: boolean;
  /** The part of the chart that it reads. */
  box: Box;
};

export type Light = {
  /** From the emblems to the core, 0 to 1. */
  flow: number;
  /** From the core to an emblem that takes it, 0 to 1. */
  out: number;
  /** Streaks from the core to the chart, 0 to 1. Only the cube has them. */
  rain: number;
  /** One light on its way down to the chart, from 0 to 1. Only the ring has it. */
  drop?: number;
  /** How hard the core works, 0 to 1. */
  work: number;
  /** The part of the ring that is lit. */
  ring: number;
  scan?: Scan;
};

export type Look = {
  /** A program for the graphics card: where a point is now, and what it looks like. What it can use stands in field.ts. */
  points: string;
  /** The same for a flat canvas: x, y, red, green, blue, strength and size of a point. */
  pointAt: (m: Move, i: number, place: Place, turn: number, out: number[]) => void;
  /** So strong is a point that was not read yet. */
  unread: (strength: number) => number;
  /** The points of a chart fly to the next one. Otherwise they go out where they are, and new ones appear. */
  flies: boolean;
  /** Changes the start and the end of a movement. `rise`: new points come from so far above their place. */
  prepare?: (from: Cloud, to: Cloud, rise: number) => readonly [from: Cloud, to: Cloud];
  /** The light does not change at once. It needs about so long, in milliseconds. */
  ease: number;
  /** How much of the narrow and of the wide glow is added to the picture. */
  glow: readonly [near: number, far: number];
  /** The light around the core, for the graphics card. `d` is the square of the distance to it. */
  halo: string;
  /** Everything that is made of lines, with its own clock. `dt`: milliseconds since the last picture. */
  start: () => (l: Lines, place: Place, light: Light, dt: number, still: boolean) => { /** The angle of the cube. */ turn: number; /** The strength of the light around the core. */ halo: number };
};

/** Points on their way from one cloud to the next one. */
export type Move = {
  from: Cloud;
  to: Cloud;
  ms: number;
  /** The part of the time in which the points leave one after another. */
  spread: number;
  /** All points pass through the core. */
  via: boolean;
  /** The clock does not move them, but the report that they write. See `drive` in field.ts. */
  driven: boolean;
  time: number;
};

/** How far a point is, from 0 to 1. */
export const wayOf = (m: Move, i: number) => clamp((clamp(m.time / m.ms) - m.to.delay[i] * m.spread) / (1 - m.spread));

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const between = (a: readonly number[], b: readonly number[], t: number) => a.map((v, d) => mix(v, b[d], t));
export const clamp = (v: number) => Math.min(1, Math.max(0, v));
export const smooth = (p: number) => p * p * (3 - 2 * p);

export const WHITE = [0.9, 0.93, 0.9] as const;
/** The color of the light in a program for the graphics card. */
export const LIGHT = `vec3(${LIME.map((v) => v.toFixed(4)).join(",")})`;

/** For each line: x and y of the start and of the end, width, strength at the start, red, green, blue, strength at the end. */
export const LINE = 10;

export class Lines {
  data = new Float32Array(LINE * 1024);
  n = 0;
  add(x0: number, y0: number, x1: number, y1: number, width: number, color: readonly number[], s0: number, s1 = s0) {
    if (s0 <= 0.004 && s1 <= 0.004) return;
    if ((this.n + 1) * LINE > this.data.length) {
      const more = new Float32Array(this.data.length * 2);
      more.set(this.data);
      this.data = more;
    }
    this.data.set([x0, y0, x1, y1, width, s0, color[0], color[1], color[2], s1], this.n++ * LINE);
  }
  /** A line through many places. `at` says x, y and strength for a part of the way, from 0 to 1. */
  curve(parts: number, width: number, color: (t: number) => readonly number[], at: (t: number) => readonly [number, number, number]) {
    let [x, y, s] = at(0);
    for (let k = 1; k <= parts; k++) {
      const [x1, y1, s1] = at(k / parts);
      this.add(x, y, x1, y1, width, color((k - 0.5) / parts), s, s1);
      [x, y, s] = [x1, y1, s1];
    }
  }
}
