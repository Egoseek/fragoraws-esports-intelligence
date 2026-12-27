/**
 * The films of the robot, and what can be seen in them at which moment. They have no sound, and nothing is written on
 * the chest or in the eyes: the app does that (displays.ts). Next to each film lies a list with the places of both eyes
 * and of the display in every picture (public/robot/*.json). All lengths are pixels of the film.
 *
 * The moments here are places in a film. None of them says how long an analysis takes.
 */
export const FILM = { w: 1920, h: 600 } as const;

/**
 * performance: the whole movement. The hands open, catch the data of both teams, lift it, join it and compare it, and
 * at the end they let it go. observe: both hands hold the data, again and again. compare: the same for the comparison.
 * idle: the robot has no work. It breathes, looks around, moves its fingers, and tilts its head at the reader.
 */
export const FILMS = ["performance", "observe", "compare", "idle"] as const;
export type FilmName = (typeof FILMS)[number];
/** All films but the long one begin again after their end. */
export type LoopName = Exclude<FilmName, "performance">;

/** The two moments of the long film whose pose is also in one of the holds, and the moment when the robot is relaxed again. In seconds. */
export const GATHERED = 168 / 60;
export const COMPARED = 534 / 60;
export const RELAXED = 719 / 60;

export type Point = readonly [x: number, y: number];
/** Upper left, upper right, lower right, lower left. */
export type Quad = readonly [Point, Point, Point, Point];
/** One picture of a film. `open`: how far the eyes are open, 0 in the middle of a blink. */
export type Picture = { open: number; chest: Quad; eyes: readonly [left: Quad, right: Quad] };
type Track = { width: number; height: number; fps: number; frames: readonly Picture[] };
export type Tracks = Record<FilmName, Track>;

/** The picture that a film shows at this moment. */
export function pictureAt(track: Track, seconds: number): Picture {
  const last = track.frames.length - 1;
  return track.frames[Math.min(last, Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * track.fps)))];
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const part = (from: number, to: number, at: number) => clamp((at - from) / (to - from));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (from: number, to: number, at: number) => ((u) => u * u * (3 - 2 * u))(part(from, to, at));
const softer = (from: number, to: number, at: number) => ((u) => u * u * u * (10 + u * (6 * u - 15)))(part(from, to, at));

/** The display on the chest cannot be seen while the hands and the comparison are in front of it. From 0 to 1. */
export function chestSeen(film: FilmName, seconds: number): number {
  if (film === "observe" || film === "idle") return 1;
  if (film === "compare") return 0;
  return clamp(1 - part(5.7, 6.1, seconds) + part(10.3, 10.78, seconds));
}

/** Where the data of the two teams is in the film. The light of the app comes from there, and goes there. */
export type Held = {
  /** In the left and in the right hand. When the hands have joined it, both are the same place. */
  hands: readonly [Point, Point];
  /** How strong the streams from both sides are, from 0 to 1. */
  streams: readonly [number, number];
};

const [MIDDLE, JOINED] = [FILM.w / 2, 476];
const COMPARING: Held = { hands: [[MIDDLE, JOINED], [MIDDLE, JOINED]], streams: [0, 0] }; // prettier-ignore

/** These are the formulas with which the films were made (see source/fx.h and source/model.cpp of the robot's files). */
export function heldAt(film: FilmName, seconds: number): Held {
  if (film === "compare") return COMPARING;
  // A robot that waits holds nothing, as at the start of the long film.
  const t = film === "observe" ? GATHERED : film === "idle" ? 0 : seconds;
  const joined = softer(5.42, 6.85, t);
  const side = (i: 0 | 1): { at: Point; stream: number } => {
    const own = t - i * 0.48;
    const high = 248 + 95 * softer(0, 1.83, own) + 25 * (softer(1.35, 3.3, own) - softer(3.5, 4.8, t));
    const away = mix(418, 224, softer(3.68, 5.46, t)) * (1 - joined);
    const y = mix(FILM.h - mix(high, 141, softer(4.02, 5.76, t)), JOINED, joined);
    const quiet = 1 - smooth(3.73, 4.94, t) + smooth(11.1, 12, t);
    const strong = smooth(0.04, 0.91, t - 0.42 * i) * (1 - smooth(3.69, 4.76, t));
    return { at: [MIDDLE + (i ? away : -away), y], stream: Math.min(1, 0.32 * quiet + 0.68 * strong) };
  };
  const [left, right] = [side(0), side(1)];
  return { hands: [left.at, right.at], streams: [left.stream, right.stream] };
}

/** The streams of the films come in here, in pixels from a side. Further outside, the film has the color of the page. */
export const STREAM = { from: 183, to: 331, y: 275, wide: 56 } as const;
/** While the robot writes, its hands are in front of it, and a stream goes out from here. */
export const WRITTEN = { from: 430, to: 600 } as const;

/** At its end, the robot sends the comparison down to the results. From 0 to 1, or nothing before and after it. */
export function sentAt(film: FilmName, seconds: number): number | undefined {
  const at = film === "performance" ? (seconds - 10.05) / 0.75 : -1;
  return at < 0 || at >= 1 ? undefined : at;
}

/* ───────────── loading ───────────── */

export const srcOf = (film: FilmName) => `/robot/${film}.mp4`;

let loading: Promise<Tracks> | undefined;
/** The places in all films. They are loaded once, and again after an error. */
export function loadTracks(): Promise<Tracks> {
  loading ??= Promise.all(
    FILMS.map(async (film) => {
      const answer = await fetch(`/robot/${film}.json`);
      if (!answer.ok) throw new Error(`The places in the film "${film}" are missing (${answer.status}).`);
      return [film, (await answer.json()) as Track] as const;
    }),
  )
    .then((all) => Object.fromEntries(all) as Tracks)
    .catch((error) => {
      loading = undefined;
      throw error;
    });
  return loading;
}

/* ───────────── the part of the picture with the displays ───────────── */

/** Both eyes and the display on the chest never leave this part of the picture, and there is room for their glow. */
export const PART = { x: 812, y: 170, w: 296, h: 358 } as const;

/** A picture between two others: the displays go straight from one place to the other. `t`: how far, from 0 to 1. */
export function between(a: Picture, b: Picture, t: number): Picture {
  const point = ([x, y]: Point, [u, v]: Point): Point => [mix(x, u, t), mix(y, v, t)];
  const quad = (p: Quad, q: Quad): Quad => [point(p[0], q[0]), point(p[1], q[1]), point(p[2], q[2]), point(p[3], q[3])];
  return { open: mix(a.open, b.open, t), chest: quad(a.chest, b.chest), eyes: [quad(a.eyes[0], b.eyes[0]), quad(a.eyes[1], b.eyes[1])] };
}

/** How far the displays of two pictures are apart: the farthest of all corners, in pixels of the film. */
export function apart(a: Picture, b: Picture): number {
  const corners = (p: Picture) => [p.chest, ...p.eyes].flat();
  const others = corners(b);
  return Math.max(...corners(a).map(([x, y], i) => Math.hypot(x - others[i][0], y - others[i][1])));
}
