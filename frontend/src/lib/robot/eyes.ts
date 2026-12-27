import type { Eyes } from "./displays";
import { cueOf, percent, type Scene, type Words } from "./scene";

/**
 * When there are words in the eyes. They appear when the work changes, stay long enough to be read, and give the place
 * back to the pupils. All times are milliseconds on a watch: they say how long a word can be read, and nothing about
 * the work.
 */
const TIMES = {
  /** A line of light writes the words… */
  write: 200,
  /** …they can be read for so long… */
  stay: 1100,
  /** …and the line takes them away again. */
  leave: 180,
  /** At the end they stay longer. */
  done: 2200,
  /** Numbers that are there at once need no word about their loading. */
  patience: 250,
  /** The pupils are seen for so long before the eyes say how far the work is. */
  between: 600,
  /** In long work, the eyes say again what it is. */
  remind: 8000,
};

type Label = { words: Words | "part"; age: number; stay: number };

export function createEyes() {
  let now = "";
  let label: Label | undefined;
  /** How long there was no word. */
  let quiet = 0;
  /** The eyes have said how far this work is. */
  let counted = false;
  let waits = 0;
  /** The last run for which they have said that it is done. They say it once, also when the reader looks back and returns. */
  let ended = -1;

  return {
    /** One picture later. `dt`: milliseconds since the last one, 0 in a pause. */
    step(dt: number, scene: Scene): Eyes | undefined {
      const { life, part } = scene;
      const { eyes, chest } = cueOf(scene);
      const next = `${scene.run} ${life} ${eyes} ${chest}`;
      const counts = life === "working" && part !== undefined && part > 0 && part < 1;
      if (next !== now) {
        // The old words are wrong from now on, so they do not even fade.
        now = next;
        label = undefined;
        quiet = 0;
        counted = false;
        waits = life === "loading" ? TIMES.patience : 0;
        // In a pause nothing moves, so the words are simply there.
        if (eyes && !waits && !(life === "done" && ended === scene.run)) label = { words: eyes, age: life === "paused" ? TIMES.write : 0, stay: life === "paused" || life === "failed" ? Infinity : life === "done" ? TIMES.done : TIMES.stay };
        if (life === "done") ended = scene.run;
      } else if (label) {
        label.age += dt;
        if (label.age >= TIMES.write + label.stay + TIMES.leave) [label, quiet] = [undefined, 0];
      } else {
        quiet += dt;
        const waited = waits > 0 && quiet >= waits;
        const half = counts && !counted && part >= 0.5 && quiet >= TIMES.between;
        const long = (life === "working" || life === "loading") && quiet >= TIMES.remind;
        if (eyes && (waited || half || long)) {
          label = { words: counts && !waited ? "part" : eyes, age: 0, stay: TIMES.stay };
          waits = 0;
          counted ||= counts;
        }
      }
      if (!label) return undefined;
      const { words, age, stay } = label;
      const [left, right] = words === "part" ? [eyes![0], percent(part ?? 0)] : words;
      return { left, right, written: Math.min(1, age / TIMES.write), gone: Math.min(1, Math.max(0, (age - TIMES.write - stay) / TIMES.leave)) };
    },
  };
}
