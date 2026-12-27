import { createDirector, MARK, type Layer, type Order, type Reel } from "./director";
import { drawDisplays, LIME, WARM, type Eyes } from "./displays";
import { createEyes } from "./eyes";
import { apart, between, chestSeen, FILM, FILMS, GATHERED, heldAt, loadTracks, PART, pictureAt, sentAt, srcOf, type FilmName, type Held, type Picture, type Tracks } from "./film";
import type { Sight } from "./conductor";
import { cueOf, type Scene } from "./scene";
import { createSound } from "./sound";

/** The displays of a hold are where they are in the long film, if no corner is farther away than this. In pixels of the film. */
const SAME = 12;
/** While one film goes over into another one, the words glide between two poses that are not farther apart than this. */
const NEAR = 24;
/** On a smaller film than this (pixels on the screen for one of its own) nobody can read words in the eyes. The chest gets larger letters instead. */
const SMALL = 0.4;
/** A pause waits for the end of a blink, because closed lids hide the words. */
const OPEN = 0.99;

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** An element shows itself with this strength, above the ones with a lower number. */
function lay(element: HTMLElement, alpha: number, level: number) {
  const { style } = element;
  const [opacity, zIndex, visibility] = [String(alpha), String(level), alpha > 0 ? "visible" : "hidden"];
  if (style.opacity !== opacity) style.opacity = opacity;
  if (style.zIndex !== zIndex) style.zIndex = zIndex;
  if (style.visibility !== visibility) style.visibility = visibility;
}

/** A film on the page: it does what the director says, and knows which of its pictures is on the screen. */
function reelOf(video: HTMLVideoElement, film: FilmName) {
  const exact = typeof video.requestVideoFrameCallback === "function";
  let at = 0;
  let asked = 0;
  /** This browser plays films only after a click. */
  let refused = false;
  const watch = () => {
    asked = video.requestVideoFrameCallback((_, { mediaTime }) => {
      at = mediaTime;
      watch();
    });
  };
  const loaded = () => video.hasAttribute("src");
  return {
    video,
    load() {
      if (loaded()) return;
      video.src = srcOf(film);
      video.load();
      if (exact) watch();
    },
    now: (): Reel => ({ time: exact ? at : video.currentTime, ready: loaded() && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !video.seeking && !video.error }),
    follow({ play, rate, seek }: Order) {
      if (!loaded()) return;
      if (!play && !video.paused) video.pause();
      if (seek !== undefined && !video.seeking) video.currentTime = at = seek;
      if (video.playbackRate !== rate) video.playbackRate = rate;
      if (play && video.paused && !refused) video.play().catch((error: Error) => void (refused ||= error.name === "NotAllowedError"));
    },
    retry: () => void (refused = false),
    drop() {
      if (exact) video.cancelVideoFrameCallback(asked);
      video.pause();
      // This gives the memory of the film back.
      video.removeAttribute("src");
      video.load();
    },
  };
}
type Films = Record<FilmName, ReturnType<typeof reelOf>>;

/** What the robot has on the page, as long as it is there. */
type Page = {
  /** Without films, the robot stands still. */
  films?: Films;
  stills: Record<"rest" | "hold", HTMLElement>;
  paint: CanvasRenderingContext2D;
  font: string;
  /** Pixels on the screen for one of the film. */
  scale: number;
  /** What stands on the displays. */
  written: string;
  /** It is in the window. */
  seen: boolean;
};

type Shown = { film: FilmName; time: number };
/** Shown films that lie on each other, from the bottom to the top. */
type Stack = readonly (Shown & { alpha: number })[];
const RELAXED: Shown = { film: "performance", time: 0 };
const HOLDING: Shown = { film: "performance", time: GATHERED };

/**
 * Where the words are. They have one place, also while one film goes over into another one. When the poses are too
 * different for that, the words go out in one of them before they come in the other one, so nobody sees them twice.
 */
function placesOf(tracks: Tracks, stack: Stack) {
  const places: { picture: Picture; /** How well the display on the chest can be seen. */ chest: number; alpha: number }[] = [];
  for (const { film, time, alpha } of stack) {
    const [picture, chest] = [pictureAt(tracks[film], time), chestSeen(film, time)];
    const below = places[places.length - 1];
    if (!below) places.push({ picture, chest, alpha: 1 });
    else if (apart(below.picture, picture) <= NEAR) {
      below.picture = between(below.picture, picture, alpha);
      below.chest += (chest - below.chest) * alpha;
    } else {
      below.alpha *= clamp(1 - 2 * alpha);
      places.push({ picture, chest, alpha: clamp(2 * alpha - 1) });
    }
  }
  return places;
}

/**
 * The robot above an analysis. The page gives it films and a canvas (components/analysis/robot.tsx), and the analysis
 * says before every picture what is going on. It outlives both of them: the next analysis takes over the same robot, and
 * a screen that was closed gets it back where the work is.
 */
export function createRobot() {
  let tracks: Tracks | undefined;
  let page: Page | undefined;
  /** For the small bars on its chest, in seconds. They stand still in a pause. */
  let clock = 0;
  /** Milliseconds from one picture of the page to the next one. On a slow computer, the films run on in this time. */
  let gap = 0;
  /** The picture on top. */
  let shown = RELAXED;
  const eyes = createEyes();
  const sound = createSound();
  const director = createDirector((film, seconds) => !tracks || apart(pictureAt(tracks[film], seconds), pictureAt(tracks.performance, MARK[film])) <= SAME);

  /** Writes on the displays. */
  function write(p: Page, stack: Stack, scene: Scene, words: Eyes | undefined) {
    if (!tracks) return;
    const cue = cueOf(scene);
    const small = p.scale < SMALL;
    const failed = scene.life === "failed";
    const part = scene.life === "working" ? scene.part : undefined;
    const next = JSON.stringify([stack, words, cue, part, failed, clock, p.scale]);
    if (next === p.written) return;
    p.written = next;
    const { paint: c } = p;
    const { width, height } = c.canvas;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, width, height);
    c.setTransform(width / PART.w, 0, 0, height / PART.h, (-PART.x * width) / PART.w, (-PART.y * height) / PART.h);
    for (const { picture, chest, alpha } of placesOf(tracks, stack))
      drawDisplays(c, picture, {
        eyes: small ? undefined : words,
        chest: { text: (small && cue.short) || cue.chest, part, seen: chest },
        alpha,
        clock,
        color: failed ? WARM : LIME,
        font: p.font,
        small,
      });
  }

  /** How far the head is turned, in pixels of the film. Less than 0: to the left. */
  function lookOf({ film, time }: Shown) {
    if (!tracks) return 0;
    const corners = pictureAt(tracks[film], time).eyes.flat();
    return corners.reduce((sum, [x]) => sum + x, 0) / corners.length - FILM.w / 2;
  }

  function direct(films: Films, { stills, seen }: Page, dt: number, scene: Scene): { stack: Stack; sight: Sight } {
    const now = Object.fromEntries(FILMS.map((film) => [film, films[film].now()])) as Record<FilmName, Reel>;
    const blinks = !!tracks && pictureAt(tracks[shown.film], shown.time).open < OPEN;
    const { layers, orders, wanted } = director.step(dt, { run: scene.run, act: cueOf(scene).act, frozen: scene.life === "paused" && !blinks }, now);
    wanted.forEach((film) => films[film].load());
    // The reader has scrolled to the results: the robot need not wait there for nobody.
    if (!seen) orders.idle.play = false;
    const level = (of: Layer["of"]) => layers.findIndex((l) => l.of === of);
    for (const film of FILMS) {
      films[film].follow(orders[film]);
      lay(films[film].video, layers[level(film)]?.alpha ?? 0, level(film) + 1);
    }
    lay(stills.rest, layers[level("rest")]?.alpha ?? 0, level("rest") + 1);
    // The words can be seen until the next picture of the page, so they go where the film is in the middle of this time.
    const ahead = Math.max(0, gap / 1000 - 1 / 60) / 2;
    const stack = layers.map(({ of, alpha }) => ({ ...(of === "rest" ? RELAXED : { film: of, time: now[of].time + (orders[of].play ? ahead * orders[of].rate : 0) }), alpha }));
    const { of } = layers[layers.length - 1];
    // As long as it waits, nothing is heard.
    if (of === "rest" || of === "idle") return { stack, sight: { film: "rest", at: 0, rate: 0, look: 0 } };
    const at = { film: of, time: now[of].time };
    return { stack, sight: { film: of, at: at.time, rate: orders.performance.play ? orders.performance.rate : 0, look: lookOf(at) } };
  }

  return {
    /** The robot is on the page, until the returned function is called. `calm`: the reader wants no motion. */
    attach(box: HTMLElement, calm: boolean): () => void {
      const part = <T extends HTMLElement>(name: string) => box.querySelector<T>(`[data-robot="${name}"]`)!;
      const canvas = part<HTMLCanvasElement>("words");
      const films = calm ? undefined : (Object.fromEntries(FILMS.map((film) => [film, reelOf(part(film), film)])) as Films);
      const p: Page = { films, stills: { rest: part("rest"), hold: part("hold") }, paint: canvas.getContext("2d")!, font: getComputedStyle(box).fontFamily, scale: 1, written: "", seen: true };
      page = p;
      director.join();
      const leave = sound.attach();
      // Without the places in the films nothing is written on the robot. The page itself says everything, too.
      loadTracks().then((all) => (tracks = all), () => undefined);

      const fit = () => {
        p.scale = box.clientWidth / FILM.w;
        const sharp = p.scale * Math.min(window.devicePixelRatio, 2);
        [canvas.width, canvas.height] = [PART.w, PART.h].map((v) => Math.max(1, Math.round(v * sharp)));
        p.written = "";
      };
      const size = new ResizeObserver(fit);
      size.observe(box);
      const view = new IntersectionObserver((told) => void (p.seen = told[told.length - 1].isIntersecting));
      view.observe(box);
      const all = Object.values(films ?? {});
      // Nobody sees the films in the background, and the analysis stands still there.
      const hide = () => document.hidden && all.forEach(({ video }) => video.pause());
      const retry = () => all.forEach((film) => film.retry());
      document.addEventListener("visibilitychange", hide);
      window.addEventListener("pointerdown", retry);
      window.addEventListener("keydown", retry);
      return () => {
        page = undefined;
        leave();
        size.disconnect();
        view.disconnect();
        document.removeEventListener("visibilitychange", hide);
        window.removeEventListener("pointerdown", retry);
        window.removeEventListener("keydown", retry);
        all.forEach((film) => film.drop());
      };
    },

    /** One picture later. `dt`: milliseconds since the last one, 0 in a pause. */
    show(dt: number, scene: Scene) {
      if (!page) return;
      clock += dt / 1000;
      if (dt) gap += (dt - gap) * 0.2;
      const words = eyes.step(dt, scene);
      if (page.films) {
        const { stack, sight } = direct(page.films, page, dt, scene);
        shown = stack[stack.length - 1];
        write(page, stack, scene, words);
        sound.step(dt, scene, { ...sight, eyes: words });
        return;
      }
      const { act } = cueOf(scene);
      shown = act === "gather" || act === "compare" ? HOLDING : RELAXED;
      lay(page.stills.rest, shown === RELAXED ? 1 : 0, 1);
      lay(page.stills.hold, shown === HOLDING ? 1 : 0, 1);
      write(page, [{ ...shown, alpha: 1 }], scene, words);
      sound.step(dt, scene, { at: 0, rate: 0, look: 0, eyes: words });
    },

    /** Something else lies over the page. The films stand still until the next picture. */
    halt: () => Object.values(page?.films ?? {}).forEach(({ video }) => video.pause()),

    /** Where the data of both teams is in the picture, for the light of the app. `sent`: the comparison falls to the results, from 0 to 1. */
    held: (): Held & { sent?: number } => ({ ...heldAt(shown.film, shown.time), sent: sentAt(shown.film, shown.time) }),
  };
}
export type Robot = ReturnType<typeof createRobot>;
