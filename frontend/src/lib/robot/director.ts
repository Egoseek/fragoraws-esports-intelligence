import { COMPARED, GATHERED, RELAXED, type FilmName, type LoopName } from "./film";
import type { Act } from "./scene";

/**
 * Chooses the film. The analysis says what the hands have to do, and this finds the way there from the picture that is
 * on the screen: the long film runs up to a hold, the hold runs as long as the work takes, and then the long film goes
 * on where it stopped. It never waits for the end of a film, and it never tells the analysis anything. When the work
 * is quicker than the hands, only the newest word counts.
 *
 * Without work, the robot waits: it moves calmly in a film of its own, until somebody gives it something to do.
 */

/** What a film shows at the moment. */
export type Reel = { /** The picture on the screen, in seconds from the start. */ time: number; /** It is loaded, and can be shown and played. */ ready: boolean };
type Reels = Readonly<Record<FilmName, Reel>>;
/** What a film has to do. `seek`: go there first, while nobody sees it. */
export type Order = { play: boolean; rate: number; seek?: number };
/** From the bottom to the top. "rest" is the picture of the relaxed robot. */
export type Layer = { of: FilmName | "rest"; alpha: number };
type Shot = { layers: readonly Layer[]; orders: Readonly<Record<FilmName, Order>>; /** Needed now or next. */ wanted: readonly FilmName[] };

type Hold = Exclude<LoopName, "idle">;
/** The moment of the long film that has the pose of a hold. The robot also waits in a pose of the long film: the first one. */
export const MARK: Record<LoopName, number> = { idle: 0, observe: GATHERED, compare: COMPARED };

/** Half a picture of a film, in seconds. */
const HALF = 1 / 120;
/** Milliseconds from one film to the next one, which begins with the same pose, and from any pose to the relaxed one. */
const BLEND = 170;
const SOFT = 280;
/** The result is there early: the hands come together this much faster. */
const HURRY = 3;
/** A hold runs so much faster to the pose from which the long film goes on. */
const QUICK = 1.6;
/**
 * Nothing waits longer than this for the right pose, for a film that is still on its way, or for a computer that is too
 * slow to play it in time. Then the hands go from any pose to the place where the work is.
 */
const PATIENCE = 2400;
/** When there is work for the robot that waits, it ends its movement so much faster… */
const HASTE = 3;
/** …but the work does not wait longer than this for it. Milliseconds. */
const CALLED = 650;

const REST: Layer = { of: "rest", alpha: 1 };

/** Brings one layer to the top. `by`: the part of the way in this picture. The lowest layer is always whole, so it never gets dark. */
function blend(layers: readonly Layer[], of: Layer["of"], by: number): Layer[] {
  const top = layers[layers.length - 1];
  const below = layers.slice(0, -1);
  if (top.of === of) return top.alpha + by >= 1 || !below.length ? [{ of, alpha: 1 }] : [...below, { of, alpha: top.alpha + by }];
  // It lies right below, so the other one goes out again.
  if (below[below.length - 1]?.of === of) return top.alpha - by <= 0 ? below : [...below, { ...top, alpha: top.alpha - by }];
  const [first, ...others] = layers.filter((l) => l.of !== of);
  return first ? [{ ...first, alpha: 1 }, ...others, { of, alpha: Math.min(1, by) }] : [{ of, alpha: 1 }];
}

/** `near`: this film is at the pose from which the long film goes on, or nearly. */
export function createDirector(near: (film: LoopName, seconds: number) => boolean) {
  let run = -1;
  let layers: Layer[] = [REST];
  /** What belongs on top, and how long it takes to get there. */
  let on: Layer["of"] = "rest";
  let pace = SOFT;
  /** The hands have begun with this run. */
  let begun = false;
  /** The screen was closed for a while, and the work went on. */
  let joins = false;
  /** So many milliseconds the hands are behind the work. */
  let waited = 0;
  let last = 0;
  const go = (to: Layer["of"], ms = BLEND) => {
    [on, pace, waited] = [to, ms, 0];
  };

  return {
    /** The films are on the page again: the hands are at once where the work is, and nothing is played a second time. */
    join() {
      joins = begun;
      begun = false;
      go("rest");
      layers = [REST];
    },
    /** One picture later. `dt`: milliseconds since the last one. `frozen`: a pause, everything stays as it is. */
    step(dt: number, { run: id, act, frozen }: { run: number; act: Act; frozen: boolean }, reels: Reels): Shot {
      const still = (): Order => ({ play: false, rate: 1 });
      const orders: Record<FilmName, Order> = { performance: still(), observe: still(), compare: still(), idle: still() };
      const wanted: FilmName[] = act === "gather" ? ["performance", "observe"] : act === "compare" ? ["performance", "compare"] : ["performance", "idle"];
      const shown = (of: Layer["of"]) => layers.some((l) => l.of === of);
      if (id !== run) {
        run = id;
        begun = joins = false;
        // A robot that waits has its own way to the work.
        if (on !== "idle") go("rest", SOFT);
        waited = 0;
      }
      if (frozen) return { layers, orders, wanted };

      const [long, film] = [reels.performance, orders.performance];
      const late = waited > PATIENCE;
      // The film in which it waits begins with the relaxed robot, so the picture of it stands there until the film has come.
      const free = on === "idle" || (reels.idle.ready && (shown("idle") || reels.idle.time <= HALF)) ? "idle" : "rest";
      if (act === "rest") {
        begun = joins = false;
        if (on !== free) go(free, SOFT);
      } else if (!begun) {
        // Where the hands are when this work goes on. When the result is out, they have nothing to do.
        const place = act === "gather" ? "observe" : act === "compare" ? "compare" : free;
        waited += dt;
        if (joins || (late && (place === "rest" || reels[place].ready))) {
          begun = true;
          go(place, joins ? BLEND : SOFT);
        } else if (!shown("performance")) {
          // The relaxed robot is the first picture of the long film.
          if (long.time > HALF) film.seek = 0;
          else if (long.ready) {
            const close = on !== "idle" || near(on, reels.idle.time);
            if (close || waited > CALLED) {
              begun = true;
              go("performance", close ? BLEND : SOFT);
            } else orders.idle.rate = HASTE;
          }
        }
        joins = false;
      } else if (on === "performance") {
        const hold: Hold = act === "gather" && long.time < GATHERED + 0.25 ? "observe" : "compare";
        const next = act === "release" ? free : hold;
        film.play = long.time < (act === "release" ? RELAXED : MARK[hold]) - HALF;
        if (act === "release" && long.time < COMPARED - HALF) film.rate = HURRY;
        // Only the time in which the film did not get on counts.
        if (film.play) waited = Math.max(0, waited + dt - (Math.max(0, long.time - last) * 1000) / film.rate);
        if ((!film.play || late) && (next === "rest" || reels[next].ready)) go(next, film.play ? SOFT : BLEND);
      } else if (on === "rest" || on === "idle") {
        // The hands have let the result go.
        if (on !== free) go(free, SOFT);
      } else {
        const hold = on;
        orders[hold].play = true;
        // The long film stands below it, where it will go on.
        const there = Math.abs(long.time - MARK[hold]) < 0.1;
        if (!there && !shown("performance")) film.seek = MARK[hold];
        if (act === "release" || (act === "compare" && hold === "observe")) {
          waited += dt;
          orders[hold].rate = QUICK;
          const close = near(hold, reels[hold].time);
          const next = act === "release" ? free : "compare";
          if (there && long.ready && (close || late)) go("performance", close ? BLEND : SOFT);
          else if (late && (next === "rest" || reels[next].ready)) go(next, SOFT);
        }
      }
      if (on === "idle") orders.idle.play = true;
      last = long.time;
      // All of them always begin at their start.
      for (const loop of ["observe", "compare", "idle"] as const) if (on !== loop && !shown(loop) && reels[loop].time > HALF) orders[loop].seek = 0;

      if (on === "rest" || shown(on) || reels[on].ready) layers = blend(layers, on, dt / pace);
      return { layers, orders, wanted };
    },
  };
}
