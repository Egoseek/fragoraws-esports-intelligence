import { loop, REST } from "../loop";
import { ABOVE, BELOW, createEdge } from "./edge";
import type { Style } from "./names";
import { createDust, createFireworks, createPaper, createSmoke, createSnow, type World } from "./sky";
import { between } from "./random";
import type { Switched } from "./store";

/** The picture over the whole window has at most this many pixels. */
const MOST_PIXELS = 3_000_000;

type Options = {
  style: Style;
  /** The whole window. */
  sky: HTMLCanvasElement;
  /** The strip on the upper edge of the board. */
  edge: HTMLCanvasElement;
  /** The click that turned the style on, when it was just now. */
  switched?: Switched;
};

const visible = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((e) => e.checkVisibility());

/** Draws everything that moves in a season, until `stop` is called. */
export function runSeason({ style, sky, edge, switched }: Options) {
  const c = sky.getContext("2d")!;
  const strip = edge.parentElement!;
  const world: World = { w: 1, h: 1, rem: 16, ratio: 1, edge: 0, board: 0, scene: Infinity, wind: 0, mouse: { x: -9999, y: -9999, vx: 0, vy: 0 } };
  const { mouse } = world;
  const start = switched && { x: switched.x, y: switched.y };
  const gold = style === "new-year";
  const upper = createEdge(edge, style, !!switched);

  const measure = () => {
    const box = visible("main .board")?.getBoundingClientRect();
    world.board = box ? box.bottom + world.rem * 2.75 : world.h * 0.5;
    const scene = document.querySelector(".season-scene")?.getBoundingClientRect();
    world.scene = scene?.height ? scene.top : Infinity;
  };
  const resize = () => {
    const [w, h] = [world.w, world.h];
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const size = [sky.clientWidth, sky.clientHeight];
    const ratio = Math.min(window.devicePixelRatio, 1.5, Math.sqrt(MOST_PIXELS / Math.max(1, size[0] * size[1])));
    if (size[0] === w && size[1] === h && ratio === world.ratio && rem === world.rem) return false;
    [world.w, world.h, world.rem, world.ratio] = [size[0], size[1], rem, ratio];
    sky.width = Math.round(world.w * ratio);
    sky.height = Math.round(world.h * ratio);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    upper.resize(edge.clientWidth, (ABOVE + BELOW) * rem, rem, Math.min(window.devicePixelRatio, 2));
    return [w, h] as const;
  };

  resize();
  measure();
  world.edge = strip.getBoundingClientRect().top;
  const falling = gold ? createPaper(world, start) : createSnow(world, style === "winter" ? 1 : 0.62, start, (x, r) => upper.land(x, r));
  const dust = createDust(world, gold ? "255 221 128" : "255 255 255");
  const fire = gold ? createFireworks(world) : undefined;
  const smoke = gold ? undefined : createSmoke(world);
  const chimneys = () =>
    world.scene < world.h
      ? [...document.querySelectorAll(".season-scene [data-chimney]")].map((e) => {
          const box = e.getBoundingClientRect();
          return { x: box.left + box.width / 2, y: box.top };
        })
      : [];

  const observer = new ResizeObserver(() => {
    const before = resize();
    if (before) falling.resized(...before);
  });
  observer.observe(sky);
  observer.observe(edge);

  if (start) {
    // The style comes out of the button that was pressed.
    dust.add(64, () => {
      const [angle, speed] = [Math.random() * Math.PI * 2, world.rem * between(3, 26, Math.random())];
      return { ...start, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, weight: 7, life: between(0.6, 1.5, Math.random()) };
    });
    fire?.show(6);
  }

  let last = performance.now();
  let measured = 0;
  let scroll = window.scrollY;
  let gust = 0;
  let clap = -1;
  let slow = 0;
  let calmSince = 0;
  const began = switched?.at ?? -1e9;

  const draw = (now: number) => {
    const real = Math.max(1, now - last);
    const dt = Math.min(0.05, real / 1000);
    last = now;

    // A computer that cannot follow gets less to draw.
    slow = real > 26 && real < 250 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 45 && now - calmSince > 3000) {
      falling.less();
      slow = 0;
      calmSince = now;
    }

    const t = now / 1000;
    gust *= Math.exp(-1.1 * dt);
    world.wind = world.rem * ((style === "winter" ? 1 : 0.35) * (0.75 * Math.sin(t * 0.13) + 0.5 * Math.sin(t * 0.37 + 1.7) + 0.4) + gust);
    mouse.vx *= Math.exp(-6 * dt);
    mouse.vy *= Math.exp(-6 * dt);
    if (now - measured > 140) {
      measure();
      measured = now;
    }
    world.edge = strip.getBoundingClientRect().top;
    const y = window.scrollY;
    if (Math.abs(y - scroll) > 0.5 && Math.abs(y - scroll) < world.h) {
      falling.scrolled(y - scroll);
      smoke?.scrolled(y - scroll);
    }
    scroll = y;

    // The two halves of a new page have met: what lay on them flies up at the seam.
    if (clap > 0 && now >= clap) {
      clap = -1;
      if (world.edge > -world.rem * 4) {
        const [from, to] = [world.edge, Math.max(world.edge + world.rem * 8, world.board - world.rem * 3)];
        dust.add(54, () => {
          const side = Math.random() < 0.5 ? -1 : 1;
          return { x: world.w / 2, y: between(from, to, Math.random()), vx: side * world.rem * between(1, 17, Math.random() ** 1.6), vy: world.rem * between(-5, 1, Math.random()), life: between(0.5, 1.3, Math.random()), weight: 5 };
        });
      }
    }

    falling.step(dt);
    dust.step(dt);
    fire?.step(dt);
    smoke?.step(dt, chimneys);
    if (world.edge > -world.rem * 3) {
      upper.grow(dt, start?.x ?? 0, (now - began) / 1000);
      upper.paint(dt);
    }
    c.clearRect(0, 0, world.w, world.h);
    smoke?.draw(c);
    falling.draw(c);
    fire?.draw(c);
    dust.draw(c);
  };

  let sleep: (() => void) | undefined;
  const wake = () => {
    sleep?.();
    if (document.hidden) return;
    last = performance.now();
    scroll = window.scrollY;
    sleep = loop(draw, () => REST);
  };

  let moved = 0;
  const move = (e: PointerEvent) => {
    const now = performance.now();
    const time = Math.max(8, now - moved) / 1000;
    const near = now - moved < 120;
    const above = mouse.y;
    if (near) {
      mouse.vx = Math.max(-2400, Math.min(2400, (e.clientX - mouse.x) / time));
      mouse.vy = Math.max(-2400, Math.min(2400, (e.clientY - mouse.y) / time));
    }
    [mouse.x, mouse.y] = [e.clientX, e.clientY];
    moved = now;
    if (!near || (above < world.edge) === (e.clientY < world.edge)) return;
    // The mouse went over the edge of the board.
    const off = upper.brush(e.clientX, mouse.vx);
    if (off > 0.4)
      dust.add(Math.min(34, Math.round(off * 4.5)), () => ({
        x: e.clientX + (Math.random() - 0.5) * world.rem * 3,
        y: world.edge + Math.random() * world.rem * 0.5,
        vx: mouse.vx * 0.12 + (Math.random() - 0.5) * world.rem * 3,
        vy: Math.random() * world.rem * 2,
        weight: 20,
        life: between(0.6, 1.2, Math.random()),
      }));
  };
  const leave = () => void ([mouse.x, mouse.y] = [-9999, -9999]);

  document.addEventListener("visibilitychange", wake);
  window.addEventListener("pointermove", move, { passive: true });
  document.documentElement.addEventListener("pointerleave", leave);
  wake();

  return {
    /** Another page opens. */
    opened() {
      gust += (Math.random() < 0.5 ? -1 : 1) * 2.2;
      clap = performance.now() + 210;
    },
    show: (count: number) => fire?.show(count),
    stop() {
      sleep?.();
      observer.disconnect();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
    },
  };
}

/** For readers who want less motion: the same look as one picture that stands still, without anything that falls. */
export function standSeason({ style, edge }: Pick<Options, "style" | "edge">) {
  const upper = createEdge(edge, style, false);
  const paint = () => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    upper.resize(edge.clientWidth, (ABOVE + BELOW) * rem, rem, Math.min(window.devicePixelRatio, 2));
    upper.paint(0, true);
  };
  const observer = new ResizeObserver(paint);
  observer.observe(edge);
  paint();
  return { stop: () => observer.disconnect() };
}
