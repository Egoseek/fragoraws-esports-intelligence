import { COMPARED, GATHERED } from "./film";

/**
 * The sound of the robot. It was made for the long film, so every moment of it belongs to the same moment of the film.
 * All places here are seconds of that film. scripts/cut_robot_sound.py has cut the sound into these parts.
 */
export const PARTS = {
  /** The eyes light up, and the hands open, catch the data of both teams and lift it. */
  activation: { from: 0, to: GATHERED },
  /** The data turns in the hands, and the head looks from one side to the other. */
  processing: { from: GATHERED, to: 5.4 },
  /** The hands join the data and draw the comparison. */
  comparison: { from: 5.4, to: COMPARED },
  /** The hands let the result go, and two notes say that it is ready. */
  completion: { from: COMPARED, to: 11.5 },
} as const;
export type PartName = keyof typeof PARTS;
export const PART_NAMES = Object.keys(PARTS) as PartName[];
/** After its end, the file of a part goes on for so long. The next part comes in meanwhile. */
export const TAIL = 0.45;

/** A piece of the sound. */
export type Cut = readonly [from: number, to: number];

/** In the last part: the hands begin to let go, it is silent for a moment, and after that come the two last notes. */
export const SENDS = 9.55;
export const CLOSES = 10.9;
export const ENDS = PARTS.completion.to;

/**
 * What is heard as long as the hands hold the data or the comparison. These pieces have no steps and no notes, so they
 * can follow each other without an end, each time a little different. None of them is from the last part.
 */
export const HOLDS: Record<"gather" | "compare", { pieces: readonly Cut[]; /** Lower tones than this are left out: they belong to the movement of the hands. */ above: number }> = {
  gather: { pieces: [[2.86, 3.42], [2.58, 3.22], [5.52, 6.55]], above: 160 }, // prettier-ignore
  compare: { pieces: [[5.52, 6.55], [8.24, 8.7], [2.86, 3.42]], above: 110 }, // prettier-ignore
};

/** Short sounds for something that happens. If there are more pieces, they take turns. */
export type Hit = { cuts: readonly Cut[]; level: number; rate?: number };
export const HITS = {
  /** The line of light writes a word in the eyes. */
  scan: { cuts: [[4.73, 4.99]], level: 0.6 },
  /** So much more is read. */
  tick: { cuts: [[3.68, 3.75], [3.78, 3.85], [3.885, 3.965], [4.04, 4.1], [4.14, 4.2]], level: 0.5 }, // prettier-ignore
  /** The head turns to the other side. */
  turn: { cuts: [[0.78, 1.36]], level: 0.4, rate: 1.2 },
  /** It looks at the data in this hand. */
  orb: { cuts: [[3.02, 3.23]], level: 0.7 },
  /** The data of both sides becomes one. */
  merge: { cuts: [[6.5, 7.5]], level: 0.85 },
  /** It did not work: the low tone from the beginning, but it sinks. */
  fail: { cuts: [[1.53, 2.06]], level: 0.7, rate: 0.72 },
} satisfies Record<string, Hit>;
export type HitName = keyof typeof HITS;

/** The moment of the film in which the data becomes one. */
export const MERGES = HITS.merge.cuts[0][0];
