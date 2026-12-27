import { readFileSync } from "node:fs";
import { FILMS, loadTracks, type FilmName, type Point } from "@/lib/robot/film";
import { createRobot } from "@/lib/robot/robot";
import type { Scene } from "@/lib/robot/scene";

/**
 * A page for the robot, without a browser. Its films run on the clock of the test, so a long analysis takes no time
 * here, and its canvas remembers the words that are written on it. The lists of places in the films are the real ones.
 */

/** From one picture of the page to the next one, in milliseconds. */
export const PICTURE = 1000 / 60;
const LENGTH: Record<FilmName, number> = { performance: 12, observe: 3, compare: 3, idle: 12 };

const look = () => ({ opacity: "", zIndex: "", visibility: "" });

/** What the robot uses of a <video>. `power`: this computer plays it at such a part of its speed. `arrives`: it can be loaded. */
function createFilm(name: FilmName, power: number, arrives: boolean) {
  let at = 0;
  let draw: ((now: number, picture: { mediaTime: number }) => void) | undefined;
  return {
    src: "",
    style: look(),
    paused: true,
    playbackRate: 1,
    seeking: false,
    error: null,
    /** Every jump to another place, and how much of the film could be seen at that moment. */
    jumps: [] as { to: number; seen: number }[],
    get readyState() {
      return this.src && arrives ? 4 : 0;
    },
    get currentTime() {
      return at;
    },
    set currentTime(to: number) {
      this.jumps.push({ to, seen: Number(this.style.opacity) });
      at = to;
    },
    hasAttribute(which: string) {
      return which === "src" && !!this.src;
    },
    removeAttribute() {
      this.src = "";
    },
    load() {
      at = 0;
    },
    pause() {
      this.paused = true;
    },
    async play() {
      this.paused = false;
    },
    requestVideoFrameCallback(call: typeof draw) {
      draw = call;
      return 1;
    },
    cancelVideoFrameCallback() {
      draw = undefined;
    },
    /** So many milliseconds pass. */
    go(ms: number) {
      if (!this.readyState) return;
      if (!this.paused) at += (ms / 1000) * this.playbackRate * power;
      if (name !== "performance") at %= LENGTH[name];
      else if (at >= LENGTH.performance) [at, this.paused] = [LENGTH.performance, true];
      draw?.(0, { mediaTime: Math.min(LENGTH[name] * 60 - 1, Math.floor(at * 60 + 1e-6)) / 60 });
    },
  };
}

/** Says to the robot whether it is in the window. */
let tell: (inside: boolean) => void = () => {};

/** What the robot uses of the browser itself. */
const listens = { addEventListener() {}, removeEventListener() {} };
Object.assign(globalThis, {
  window: { devicePixelRatio: 1, ...listens },
  document: { hidden: false, ...listens },
  HTMLMediaElement: { HAVE_CURRENT_DATA: 2 },
  getComputedStyle: () => ({ fontFamily: "sans-serif" }),
  ResizeObserver: function (told: () => void) {
    return { observe: told, disconnect() {} };
  },
  IntersectionObserver: function (told: (all: { isIntersecting: boolean }[]) => void) {
    tell = (inside) => told([{ isIntersecting: inside }]);
    return { observe() {}, disconnect() {} };
  },
  fetch: async (address: string) => new Response(readFileSync(new URL(`../public${address}`, import.meta.url))),
});

export const tracks = await loadTracks();
/** Everything that has already arrived gets its turn. */
const turn = () => new Promise((next) => setImmediate(next));

/** `wide`: the film on the screen, in pixels. `calm`: the reader wants no motion. */
export async function createPage({ wide = 960, calm = false, power = 1, arrives = true } = {}) {
  let words: { text: string; at: Point }[] = [];
  let at: Point = [0, 0];
  const canvas = { width: 0, height: 0, getContext: () => paint };
  const known: Record<string, unknown> = {
    canvas,
    clearRect: () => void (words = []),
    // The robot goes to the middle of a display before it writes on it.
    transform: (...by: number[]) => void (at = [by[4], by[5]]),
    fillText: (text: string) => void words.push({ text, at }),
    getTransform: () => ({ a: 1 }),
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  const paint: unknown = new Proxy(known, { get: (of, name: string) => of[name] ?? (() => undefined) });
  const films = Object.fromEntries(FILMS.map((name) => [name, createFilm(name, power, arrives)])) as Record<FilmName, ReturnType<typeof createFilm>>;
  const pictures = { ...films, rest: { style: look() }, hold: { style: look() } };
  const parts: Record<string, unknown> = { ...pictures, words: canvas };
  const box = { clientWidth: wide, querySelector: (which: string) => parts[/"(.+)"/.exec(which)![1]] } as unknown as HTMLElement;

  const robot = createRobot();
  let leave = () => {};
  const open = async () => {
    leave = robot.attach(box, calm);
    await turn();
  };
  await open();

  return {
    robot,
    films,
    open,
    close: () => leave(),
    /** The reader scrolls to the results, or back to the robot. */
    scroll: (inside: boolean) => tell(inside),
    /** One picture later. `dt`: 0 in a pause. The films get their time also then, so they have to stand still by themselves. */
    show(scene: Scene, dt = PICTURE) {
      for (const film of Object.values(films)) film.go(PICTURE);
      robot.show(dt, scene);
    },
    /** The words on the robot: in its left eye, in its right eye, and on its chest. */
    words: () => words.map(({ text }) => text),
    /** Where the middle of each of them is, in pixels of the film. */
    places: () => words.map((word) => word.at),
    /** Its pictures that can be seen, from the bottom to the top. */
    seen: () =>
      Object.entries(pictures)
        .map(([name, { style }]) => ({ name, alpha: Number(style.opacity), level: Number(style.zIndex) }))
        .filter(({ alpha }) => alpha > 0)
        .sort((a, b) => a.level - b.level),
  };
}
export type Page = Awaited<ReturnType<typeof createPage>>;
