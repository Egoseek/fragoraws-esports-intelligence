import type { Eyes } from "./displays";
import { COMPARED, GATHERED, type FilmName } from "./film";
import { cueOf, type Scene } from "./scene";
import { CLOSES, MERGES, SENDS, type HitName } from "./score";

/**
 * Decides what is heard. It gets the same as the pictures: what the analysis does, which film is on the screen and
 * where it is, where the robot looks, and the words in its eyes. So the sound follows the hands and the real work. It
 * has no plan of its own, and the analysis never waits for it. sound.ts plays what it says.
 */

/** What can be seen. */
export type Sight = {
  /** The film on top. "rest": the robot has no work. Missing without films, when the reader wants no motion. */
  film?: Exclude<FilmName, "idle"> | "rest";
  /** Where this film is, in seconds. */
  at: number;
  /** The long film goes on at this speed. 0: it stands still. */
  rate: number;
  /** How far the head is turned, in pixels of the film. Less than 0: to the left. */
  look: number;
  eyes?: Eyes;
};

type Hold = "gather" | "compare";
export type Music = {
  /** The first picture of another analysis. Nothing of the last one goes on. */
  fresh: boolean;
  /** A pause: everything stops here, and goes on from here. */
  still?: boolean;
  /** film: the sound of the long film, up to a place. hold: the hands hold something, as long as it takes. */
  main?: { of: "film"; at: number; until: number } | { of: "hold"; act: Hold; level: number };
  /** The analysis is done. Its end is played from this place on. This is said only once. */
  ending?: number;
  hits: { of: HitName; /** From -1 on the left to 1 on the right. */ pan: number; level: number }[];
  /** How far the running work is, from 0 to 1. The sound gets a little brighter with it. */
  part: number;
};

/** So many ticks can be heard while a stage is read. */
const TICKS = 8;
/** Milliseconds between two of them, at least. */
const APART = 90;
/** The head looks to a side when it is turned farther than this. */
const TURNED = 4;
/** When the film is so many seconds late, its sound is no longer tied to it: this computer is too slow to play it in time. */
const LATE = 0.35;
/** At the start nothing is heard for so many milliseconds: the robot ends the movement in which it waited, or the film is still on its way. */
const PATIENCE = 900;
/** In long work the sound steps back: from this moment on, in so much time, and by such a part. Milliseconds. */
const LONG = { from: 15_000, ms: 60_000, by: 0.45 };

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const START: Sight = { at: 0, rate: 0, look: 0 };

export function createConductor() {
  let run = -1;
  let life: Scene["life"] = "ready";
  /** This analysis was at work while the robot was on the page. */
  let heard = false;
  /** The last analysis that is over. */
  let ended = -1;
  let last = START;
  /** How late the film is, in seconds. */
  let late = 0;
  /** The hands have already let the result go. */
  let sent = false;
  /** Something of this analysis was already heard. */
  let begun = false;
  /** Milliseconds of waiting for the first film, and milliseconds in which the hands held something. */
  let [waited, held] = [0, 0];
  /** The side to which the head is turned, and if it has already looked at the data there. */
  let [side, looked] = [0, false];
  /** What is counted, how much of it is done, and how long ago the last tick was. */
  let [counts, count, quiet] = ["", 0, 0];
  /** Each tick comes from the other side. */
  let turn = 1;

  return {
    /** The robot is on the page again. Nothing that happened meanwhile is played now. */
    join() {
      heard = false;
      last = START;
      late = waited = 0;
    },
    /** One picture later. `dt`: milliseconds since the last one. */
    step(dt: number, scene: Scene, sight: Sight): Music {
      const fresh = scene.run !== run;
      if (fresh) {
        run = scene.run;
        heard = begun = sent = looked = false;
        late = waited = held = side = 0;
        counts = "";
        last = START;
      }
      const music: Music = { fresh, hits: [], part: (scene.life === "working" && scene.part) || 0 };
      const before = life;
      life = scene.life;
      if (life === "paused") return { ...music, still: true };

      const cue = cueOf(scene);
      const act: Hold = cue.act === "gather" ? "gather" : "compare";
      const { film, at, rate, look, eyes } = sight;
      const was = last;
      last = sight;
      const plays = film === "performance" && rate > 0;
      if (!plays) late = 0;
      // Every start takes a moment, so a short delay is forgotten again.
      else if (was.film === film && was.rate && late < LATE) late = Math.max(0, late + dt / 1000 - Math.max(0, at - was.at) / rate) * Math.exp(-dt / 3000);
      const tied = plays && rate === 1 && late < LATE;
      sent ||= film === "performance" && at >= CLOSES;

      if (life === "done") {
        if (heard && ended !== run) music.ending = sent ? CLOSES : tied && at >= COMPARED ? at : SENDS;
        ended = run;
        return music;
      }
      if (life === "review") {
        // The work waits meanwhile. When it is over, there is nothing to hear.
        if (heard && scene.cue) music.main = { of: "hold", act, level: 0.4 };
        return music;
      }
      if (life !== "working" && life !== "loading") {
        if (life === "failed" && before !== life && heard) music.hits.push({ of: "fail", pan: 0, level: 1 });
        heard = false;
        return music;
      }
      heard = true;

      const tired = 1 - LONG.by * clamp((held - LONG.from) / LONG.ms);
      const hit = (of: HitName, pan = 0, level = 1) => void music.hits.push({ of, pan, level: level * tired });
      if (tied && at < CLOSES) {
        const until = cue.act === "release" ? CLOSES : act === "gather" && at < GATHERED + 0.25 ? GATHERED : COMPARED;
        music.main = { of: "film", at, until };
      } else {
        waited += dt;
        const holding = film !== "rest" && film !== "performance";
        if (!begun && !holding && waited < PATIENCE) return music;
        held += dt;
        music.main = { of: "hold", act, level: tired * (cue.act === "release" ? 0.6 : 1) };
        // The hands are in a hurry, or the film is late. This one moment still belongs to them.
        if (plays && was.film === film && was.at < MERGES && at >= MERGES) hit("merge");
      }
      begun = true;
      const holds = music.main.of === "hold";

      // Words come into the eyes with a new stage, with half of the work, and again in long work.
      if (eyes && (!was.eyes || was.eyes.left !== eyes.left || was.eyes.written > eyes.written)) hit("scan", 0, holds ? 1 : 0.55);

      const now = look > TURNED ? 1 : look < -TURNED ? -1 : side;
      if (now !== side) {
        if (holds && side) hit("turn", now * 0.7, act === "gather" ? 1 : 0.6);
        [side, looked] = [now, false];
      } else if (!looked && side && was.film === film && Math.abs(look) < Math.abs(was.look)) {
        looked = true;
        // In this film, a ball of data turns in each hand.
        if (film === "observe") hit("orb", side * 0.7);
      }

      quiet += dt;
      const much = scene.part === undefined ? (cue.beat ?? 0) : Math.floor(clamp(scene.part) * TICKS);
      const what = `${cue.chest} ${scene.part === undefined}`;
      if (what !== counts || much < count) [counts, count] = [what, much];
      else if (much > count && quiet >= APART) {
        if (holds) hit("tick", (turn = -turn) * (act === "gather" ? 0.6 : 0.25));
        [count, quiet] = [much, 0];
      }
      return music;
    },
  };
}
