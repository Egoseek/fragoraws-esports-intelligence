"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { formOf, mapRows, roundPoints, STAGES, type Analysis } from "@/lib/analysis/data";
import { createField, type Field, type Place } from "@/lib/analysis/field";
import { atEmblems, board, boards, hill, inCore, inside, onMaps, overTime, piles, waiting, wall, type Area, type Cloud } from "@/lib/analysis/layouts";
import type { Frame, Run } from "@/lib/analysis/run";
import { lightOf, STEPS, type Layout } from "@/lib/analysis/script";
import { useFrame } from "./clock";

/** Before the numbers are there. */
const EMPTY: Cloud = { n: 1, place: new Float32Array([0, 0, 0, 1]), look: new Float32Array(4), size: new Float32Array(1), delay: new Float32Array(1) };

/** So many matches are simulated, and each one gets a point. The points are there before the answer of the API. */
const MATCHES = 10_000;

/** Where the points of each chart stand. They are worked out when a stage needs them, and kept. */
function layoutsOf(a: Analysis, place: Place, rem: number) {
  const rounds = roundPoints(a.logs);
  const s = a.simulation?.available ? a.simulation : undefined;
  const n = Math.max(rounds.length, s?.matches ?? MATCHES);
  const box = (key: Area) => inside(place.chart, key, rem);
  const make: Record<Layout, () => Cloud> = {
    emblems: () => atEmblems(n, rounds, place.tips),
    core: () => inCore(n, rounds),
    wall: () => wall(n, rounds, a.logs, box("wall")),
    maps: () => onMaps(n, rounds, mapRows(a.prep), box("maps"), rem),
    form: () => overTime(n, rounds, [formOf(a.logs[0]), formOf(a.logs[1])], place.chart, rem),
    waiting: () => (s ? waiting(n, s.matches) : inCore(n, rounds)),
    hill: () => (s ? hill(n, s, box("hill")) : inCore(n, rounds)),
    piles: () => (s ? piles(n, s, box("piles")) : inCore(n, rounds)),
    board: () => (s ? board(n, s, box("board")) : boards(n, rounds, box("board"), rem)),
  };
  const made = new Map<Layout, Cloud>();
  return (key: Layout) => {
    const cloud = made.get(key) ?? make[key]();
    made.set(key, cloud);
    return cloud;
  };
}

/** More pixels than this are hard work for a small graphics card, and nobody sees the difference. */
const MOST_PIXELS = 4_200_000;

/** The light above the charts. It listens to the clock of the run and tells the points where to go. */
export function FieldCanvas({ a, run, place, rem, lengthOf }: { a: Analysis | undefined; run: Run; place: Place | undefined; rem: number; lengthOf: (stage: number) => number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<Field>(undefined);
  // A new canvas after the graphics card gave up on the old one.
  const [life, setLife] = useState(0);
  /** The part of the pixels that this computer can draw quickly enough. */
  const [quality, setQuality] = useState(1);
  const state = useRef({ visit: -1, step: 0, slow: 0, layouts: undefined as ReturnType<typeof layoutsOf> | undefined, drawn: undefined as ReturnType<typeof layoutsOf> | undefined, at: undefined as Layout | undefined, stale: true });

  useEffect(() => {
    const made = createField(canvas.current!, () => setLife((n) => n + 1));
    field.current = made;
    Object.assign(state.current, { stale: true, visit: -1 });
    return () => made.drop();
  }, [life]);
  // Next.js hides a page that was left, and "back" shows it again. A canvas that gave its memory back cannot be used twice.
  useEffect(() => () => setLife((n) => n + 1), []);

  useEffect(() => {
    if (!place) return;
    const wanted = Math.min(window.devicePixelRatio, 2, Math.sqrt(MOST_PIXELS / (place.w * place.h)));
    field.current?.size(place, Math.max(0.5, wanted * quality));
  }, [place, quality, life]);
  useEffect(() => {
    state.current.stale = true;
  }, [place, rem, life]);
  useEffect(() => {
    state.current.layouts = a && place ? layoutsOf(a, place, rem) : undefined;
  }, [a, place, rem]);

  useFrame((f: Frame) => {
    const s = state.current;
    const draw = field.current;
    if (!draw || !place) return;
    const { key } = STAGES[f.stage];
    const steps = STEPS[key];
    const { visit, state: running } = run.get();
    if (s.layouts) {
      const passed = steps.filter((step) => f.time >= step.at).length;
      if (f.still || s.stale) {
        // Without a movement: the window has a new size, or the reader wants no motion. The result may then stand there
        // before the simulation has answered, so new numbers are drawn again.
        const step = steps[Math.max(0, passed - 1)];
        if (s.stale || s.drawn !== s.layouts || s.visit !== visit || s.step !== passed) draw.set(s.layouts(step.to));
        [s.at, s.step, s.drawn] = [step.to, passed, s.layouts];
      } else {
        if (s.visit !== visit) s.step = 0;
        if (passed > s.step) {
          const step = steps[passed - 1];
          if (step.to !== s.at) draw.go(s.layouts(step.to), step.ms, step);
          [s.at, s.step] = [step.to, passed];
        }
      }
      s.stale = false;
    } else if (s.stale) {
      draw.set(EMPTY);
      s.stale = false;
    }
    s.visit = visit;

    // Too slow for this computer: fewer pixels.
    if (f.dt) s.slow = s.slow * 0.96 + f.dt * 0.04;
    if (s.slow > 26 && quality > 0.5 && !draw.flat) {
      s.slow = 0;
      setQuality(quality * 0.75);
    }
    // The core only turns slowly when everything is done.
    const light = s.layouts ? lightOf(key, f.time, lengthOf(f.stage), (area) => inside(place.chart, area, rem)) : { flow: 0.3, rain: 0, work: 0.25, ring: 0 };
    draw.draw(f.dt, running === "hold" ? { ...light, flow: Math.min(light.flow, 0.1), work: 0.12, scan: undefined } : light, f.still);
  });

  return <canvas key={life} ref={canvas} className="analysis-light" aria-hidden />;
}

/** The places of the emblems, the core and the chart in the picture, and the size of 1rem. They change with the window. */
export function usePlace(frame: RefObject<HTMLElement | null>): { place?: Place; rem: number } {
  const [found, setFound] = useState<{ place?: Place; rem: number }>({ rem: 16 });
  useEffect(() => {
    const root = frame.current;
    if (!root) return;
    const part = (name: string) => root.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
    const measure = () => {
      const o = part("light").getBoundingClientRect();
      const box = (name: string) => {
        const b = part(name).getBoundingClientRect();
        return { x: b.x - o.x, y: b.y - o.y, w: b.width, h: b.height };
      };
      const [core, chart, us, them] = ["core", "chart", "us", "them"].map(box);
      if (!o.width || !chart.w) return;
      setFound({
        rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
        place: {
          w: o.width,
          h: o.height,
          core: { x: core.x + core.w / 2, y: core.y + core.h / 2, r: core.h / 5.1 },
          tips: [
            { x: us.x + us.w, y: us.y + us.h / 2 },
            { x: them.x, y: them.y + them.h / 2 },
          ],
          tip: us.h / 2,
          chart,
        },
      });
    };
    const watch = new ResizeObserver(measure);
    for (const name of ["light", "core", "chart", "us"]) watch.observe(part(name));
    return () => watch.disconnect();
  }, [frame]);
  return found;
}
