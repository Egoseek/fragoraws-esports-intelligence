import type { Writing } from "./script";

/** A report has about so many characters, and only at its end it is clear how many. */
const USUAL = 13_000;
/** From this part on, the page fills ever more slowly, so that there is room for a longer report. */
const SURE = 0.7;

/** Milliseconds on a watch: how long a letter flies, how long an empty page takes when the report is there, and the check. */
const FLIGHT = 700;
const PAGE = 1400;
const CHECK = 900;

const START: Writing = { written: 0, air: 0.02, check: 0 };

/**
 * How far the page with the report is on the screen. It follows the real text: `tell` gets the number of characters
 * that are written, and `done` when the report is there. Then the line that checks the figures goes down the page.
 */
export function createWriter() {
  let now = START;
  let told = { part: 0, done: false };
  /** Parts of the page in a millisecond. */
  let speed = 0;

  return {
    get: () => now,
    /** The page is full and checked. */
    over: () => now.check >= 1,
    /** How far that is, from 0 to 1. As long as the report is not there, nobody knows how long it will be. */
    part: () => (told.done ? (now.written + now.check) / 2 : undefined),
    tell(characters: number, done: boolean) {
      const part = characters / USUAL;
      told = { done, part: done ? 1 : part < SURE ? part : SURE + (1 - SURE) * 0.92 * (1 - Math.exp((SURE - part) / (1 - SURE))) };
    },
    /** The page starts empty again and catches up. */
    restart() {
      now = START;
      speed = 0;
    },
    /** One picture later. */
    step(dt: number) {
      if (!dt) return;
      const { written, check } = now;
      const next = Math.min(1, written + (told.done ? dt / PAGE : Math.max(0, told.part - written) * (1 - Math.exp(-dt / 450))));
      speed += ((next - written) / dt - speed) * (1 - Math.exp(-dt / 300));
      // So many letters are in the air that each one flies for the same time.
      now = { written: next, air: Math.min(1, Math.max(0.012, speed * FLIGHT)), check: written < 1 ? 0 : Math.min(1, check + dt / CHECK) };
    },
  };
}
export type Writer = ReturnType<typeof createWriter>;
