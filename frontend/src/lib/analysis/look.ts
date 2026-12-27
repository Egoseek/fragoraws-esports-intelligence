import { FILM, STREAM, WRITTEN, type Held, type Point } from "../robot/film";
import { chance, LIME, type Box, type Cloud, type Rgb, type Tip } from "./layouts";

/**
 * How the light of the analysis screen looks. The robot in the middle is a film (lib/robot), and this light joins it with
 * the page: the data runs from the emblems into its hands, and from there into the chart. While an AI works, the points
 * fly: look-strong.ts. For the fixed rules they appear quietly in their places: look-calm.ts. Here is what both need. The
 * canvas that they are drawn on is in field.ts.
 */
export type LookName = "strong" | "calm";

export type Place = {
  w: number;
  h: number;
  /** The upper left corner of the film, and how large one of its pixels is here. */
  film: Tip & { scale: number };
  /** Where the light leaves the emblems, or arrives. */
  tips: readonly [Tip, Tip];
  /** Half the height of an emblem. */
  tip: number;
  chart: Box;
  ends: Ends;
};

/** The emblems on the left and on the right. `takes`: the light runs from the robot into it, like into the report. */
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
  /** From the robot into an emblem that takes it, 0 to 1. */
  out: number;
  /** Streaks from the hands to the chart, 0 to 1. Only the strong look has them. */
  rain: number;
  /** One light on its way from the hands to the chart, from 0 to 1. Only the calm look has it. */
  drop?: number;
  scan?: Scan;
};

/** The hands of the robot on this screen. Points in a hand are not farther away from its middle than `grip`. */
export type Hands = { at: readonly [Tip, Tip]; grip: number };
/** The spheres above the hands have this size in the film. */
const GRIP = 46;

export const onScreen = ({ film }: Place, [x, y]: Point): Tip => ({ x: film.x + x * film.scale, y: film.y + y * film.scale });
export const handsOf = (place: Place, { hands: [left, right] }: Held): Hands => ({ at: [onScreen(place, left), onScreen(place, right)], grip: GRIP * place.film.scale });

export type Look = {
  /** A program for the graphics card: where a point is now, and what it looks like. What it can use stands in field.ts. */
  points: string;
  /** The same for a flat canvas: x, y, red, green, blue, strength and size of a point. */
  pointAt: (m: Move, i: number, hands: Hands, out: number[]) => void;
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
  /** So quickly do the lights run, in ways per second. */
  speed: number;
  /** Everything that is made of lines. `flow` goes on as long as there is no pause. */
  lines: (l: Lines, place: Place, hands: Hands, light: Light, flow: number) => void;
};

/** Points on their way from one cloud to the next one. */
export type Move = {
  from: Cloud;
  to: Cloud;
  ms: number;
  /** The part of the time in which the points leave one after another. */
  spread: number;
  /** All points pass through the hand of their side. */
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

/* ───────────── from the emblems into the film ───────────── */

/** So many thin lines run on each side, as in the film. */
const THREADS = 24;
/** The lights on them: a bright head and a tail, in pixels of the film. */
const TAIL = 46;

/**
 * The streams of data in the film begin at its sides, where it still has the color of the page. These lines continue them
 * outwards to the emblems, and they fade out as the ones of the film appear. An emblem that takes the light gets it from
 * the robot, in the other direction.
 */
export function drawStreams(l: Lines, place: Place, { streams }: Held, { out }: Light, flow: number) {
  const { film, tips, tip: half, ends } = place;
  tips.forEach((tip, side) => {
    const { color, takes } = ends[side];
    const [power, into] = takes ? [out, WRITTEN] : [streams[side], STREAM];
    const dir = side ? -1 : 1;
    const inFilm = (x: number) => film.x + (side ? FILM.w - x : x) * film.scale;
    const [start, end] = [tip.x + dir * 2, inFilm(into.to)];
    const long = (end - start) * dir;
    // On a phone the emblems stand above the robot.
    if (power < 0.02 || long < 12 || tip.y < film.y || tip.y > film.y + FILM.h * film.scale) return;
    const fades = clamp((inFilm(into.from) - start) / (end - start));
    const middle = film.y + STREAM.y * film.scale;
    const tail = Math.min(0.5, (TAIL * Math.max(0.6, film.scale)) / long);
    for (let i = 0; i < THREADS; i++) {
      const id = side * 50 + i;
      const v = ((i + 0.5) / THREADS - 0.5) * 2;
      // They leave the emblem along its tip, and in the film they are a narrow band in another order.
      const [first, last] = [v * half * 0.92, (chance(id + 7) - 0.5) * 2 * STREAM.wide * 0.8 * film.scale];
      const bend = (chance(id + 30) - 0.5) * half * 0.5;
      const back = Math.abs(v) * half * 0.5;
      const part = (flow * (0.32 + 0.2 * chance(id + 60)) + chance(id + 90)) % 1.35;
      const head = takes ? 1 - part : part;
      l.curve(
        Math.min(30, Math.max(10, Math.round(long / 12))),
        1,
        () => color,
        (t) => {
          const wave = Math.sin(t * 5 - flow * 0.9 + i) * 3 * film.scale;
          const seen = clamp((t * long) / 18) * (1 - smooth(clamp((t - fades) / (1 - fades))));
          // The tail follows the head.
          const behind = takes ? t - head : head - t;
          const lit = behind < -0.012 || behind > tail ? 0 : behind < 0 ? 1 : (1 - behind / tail) ** 2;
          return [mix(start - dir * back * (1 - t), end, t), mix(tip.y + first, middle + last, smooth(t)) + bend * Math.sin(Math.PI * t) + wave * t, seen * power * (0.16 + 0.12 * chance(id) + 0.75 * lit)];
        },
      );
    }
  });
}

/** At its end, the robot sends the comparison down: one light falls to the chart. */
export function drawSent(l: Lines, place: Place, sent: number) {
  const from = onScreen(place, [FILM.w / 2, 500]);
  const to = place.chart.y + 4;
  const wide = Math.max(12, (to - from.y) * 0.2);
  const head = mix(from.y - wide, to + wide * 2, sent);
  const there = Math.sin(Math.PI * sent);
  l.curve(20, 2, (t) => between(LIME, WHITE, t * 0.4), (t) => [from.x, mix(from.y, to, t), there * Math.exp(-(((mix(from.y, to, t) - head) / wide) ** 2) / 2)]);
}
