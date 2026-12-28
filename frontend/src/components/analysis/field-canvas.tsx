"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createField, type Field } from "@/lib/analysis/field";
import { atEmblems, inHands, inside, sheetOf, type Area, type Cloud } from "@/lib/analysis/layouts";
import type { Ends, LookName, Place } from "@/lib/analysis/look";
import { CALM } from "@/lib/analysis/look-calm";
import { STRONG } from "@/lib/analysis/look-strong";
import type { Frame, Run } from "@/lib/analysis/run";
import { lightOf, PACE, reportLight, restLight, STEPS, type Layout } from "@/lib/analysis/script";
import type { Plan, Room } from "@/lib/analysis/show";
import type { Writer } from "@/lib/analysis/writer";
import { FILM } from "@/lib/robot/film";
import type { Robot } from "@/lib/robot/robot";
import { useFrame } from "./clock";

const LOOKS = { strong: STRONG, calm: CALM };

/** Before the numbers are there. */
const EMPTY: Cloud = { n: 1, place: new Float32Array([0, 0, 0, 1]), look: new Float32Array(4), size: new Float32Array(1), delay: new Float32Array(1) };

/** Every chart has its own places for the points, the emblems and the hands of the robot belong to all. */
const idOf = (stage: number, layout: Layout) => (layout === "emblems" || layout === "hands" ? layout : `${stage} ${layout}`);

/** Where the points stand. It is worked out when a stage needs it, and kept. */
function layoutsOf<D>(plan: Plan<D>, a: D, place: Place, rem: number, look: LookName) {
  const { n, seeds } = plan.points(a);
  const room: Room = { n, calm: look === "calm", rem, chart: place.chart, box: (area) => inside(place.chart, area, rem) };
  const made = new Map<string, Cloud>();
  return (stage: number, layout: Layout): Cloud => {
    const id = idOf(stage, layout);
    const cloud = made.get(id) ?? (id === "emblems" ? atEmblems(n, seeds, place.tips) : id === "hands" ? inHands(n, seeds) : (plan.stages[stage].cloud?.(a, room, layout) ?? inHands(n, seeds)));
    made.set(id, cloud);
    return cloud;
  };
}
type Layouts = ReturnType<typeof layoutsOf>;

/** More pixels than this are hard work for a small graphics card, and nobody sees the difference. */
const MOST_PIXELS = 4_200_000;

type Props<D> = { plan: Plan<D>; a: D | undefined; run: Run; robot: Robot | undefined; place: Place | undefined; rem: number; look: LookName; writer?: Writer; /** It went wrong: everything goes back into the hands. */ stuck: boolean };

/** The light above the charts and between the emblems. It listens to the clock of the run and tells the points where to go. */
export function FieldCanvas<D>({ plan, a, run, robot, place, rem, look, writer, stuck }: Props<D>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<Field>(undefined);
  // A new canvas after the graphics card gave up on the old one.
  const [life, setLife] = useState(0);
  /** The part of the pixels that this computer can draw quickly enough. */
  const [quality, setQuality] = useState(1);
  const state = useRef({ visit: -1, step: 0, slow: 0, layouts: undefined as Layouts | undefined, drawn: undefined as Layouts | undefined, at: "", stale: true });

  useEffect(() => {
    const made = createField(canvas.current!, LOOKS[look], () => setLife((n) => n + 1));
    field.current = made;
    Object.assign(state.current, { stale: true, visit: -1 });
    return () => made.drop();
  }, [life, look]);
  // Next.js hides a page that was left, and "back" shows it again. A canvas that gave its memory back cannot be used twice.
  useEffect(() => () => setLife((n) => n + 1), []);

  useEffect(() => {
    if (!place) return;
    const wanted = Math.min(window.devicePixelRatio, 2, Math.sqrt(MOST_PIXELS / (place.w * place.h)));
    field.current?.size(place, Math.max(0.5, wanted * quality));
  }, [place, quality, life, look]);
  useEffect(() => {
    state.current.stale = true;
  }, [place, rem, life]);
  useEffect(() => {
    state.current.layouts = a !== undefined && place ? layoutsOf(plan, a, place, rem, look) : undefined;
  }, [plan, a, place, rem, look]);

  useFrame((f: Frame) => {
    const s = state.current;
    const draw = field.current;
    if (!draw || !place) return;
    const { timing } = plan.stages[f.stage];
    const steps = STEPS[look][timing];
    const { visit, state: running } = run.get();
    if (s.layouts && stuck) {
      const hands = s.layouts(f.stage, "hands");
      if (f.still || s.stale) draw.set(hands);
      else if (s.at !== "hands") draw.go(hands, 700, { spread: 0.4 });
      Object.assign(s, { at: "hands", step: 0, stale: false });
    } else if (s.layouts) {
      const passed = steps.filter((step) => f.time >= step.at).length;
      const step = steps[Math.max(0, passed - 1)];
      const id = idOf(f.stage, step.to);
      const how = { spread: step.spread, via: step.via, driven: step.written, rise: (step.rise ?? 0) * rem, glide: !!step.glide && s.at.endsWith(step.glide) };
      if (f.still || s.stale) {
        // Without a movement: the window has a new size, or the reader wants no motion. The result may then stand there
        // before the simulation has answered, so new numbers are drawn again.
        if (s.stale || s.drawn !== s.layouts || s.visit !== visit || s.step !== passed) {
          draw.set(s.layouts(f.stage, step.written ? "hands" : step.to));
          if (step.written) draw.go(s.layouts(f.stage, step.to), step.ms / PACE, how);
        }
        [s.at, s.step, s.drawn] = [id, passed, s.layouts];
      } else {
        if (s.visit !== visit) s.step = 0;
        if (passed > s.step) {
          if (id !== s.at) draw.go(s.layouts(f.stage, step.to), step.ms / PACE, how);
          [s.at, s.step] = [id, passed];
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
    const writing = timing === "report" && !stuck ? writer?.get() : undefined;
    if (writing) draw.drive(writing.written, writing.air);
    const areaOf = (area: Area) => inside(place.chart, area, rem);
    const rest = stuck ? "stuck" : !s.layouts ? "waits" : running === "hold" ? "over" : undefined;
    const light = rest ? restLight(look, rest) : writing ? reportLight(look, writing, sheetOf(place.chart, rem)) : lightOf(look, timing, f.time, run.length(f.stage), areaOf);
    draw.draw(f.dt, light, robot?.held(), f.still);
  });

  return <canvas key={`${look} ${life}`} ref={canvas} className="analysis-light" aria-hidden />;
}

/** The ring is so large in its place between the emblems. The rest is for its light. */
const RING = 0.36;

/** The places of the emblems, the robot or the ring between them, and the chart in the picture, and the size of 1rem. They change with the window. */
export function usePlace(frame: RefObject<HTMLElement | null>, ends: Ends): { place?: Place; rem: number } {
  const [found, setFound] = useState<{ place?: Place; rem: number }>({ rem: 16 });
  useEffect(() => {
    const root = frame.current;
    if (!root) return;
    // The robot stands behind the whole page, outside of this part of it.
    const part = (name: string) => root.closest(".analysis")!.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
    const middle = part("robot") ? "robot" : "ring";
    const measure = () => {
      const o = part("light").getBoundingClientRect();
      const box = (name: string) => {
        const b = part(name).getBoundingClientRect();
        return { x: b.x - o.x, y: b.y - o.y, w: b.width, h: b.height };
      };
      const [between, chart, us, them] = [middle, "chart", "us", "them"].map(box);
      if (!o.width || !chart.w) return;
      setFound({
        rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
        place: {
          w: o.width,
          h: o.height,
          ...(middle === "robot" ? { film: { x: between.x, y: between.y, scale: between.w / FILM.w } } : { ring: { x: between.x + between.w / 2, y: between.y + between.h / 2, r: between.h * RING } }),
          tips: [
            { x: us.x + us.w, y: us.y + us.h / 2 },
            { x: them.x, y: them.y + them.h / 2 },
          ],
          tip: us.h / 2,
          chart,
          ends,
        },
      });
    };
    const watch = new ResizeObserver(measure);
    for (const name of ["light", middle, "chart", "us"]) watch.observe(part(name));
    return () => watch.disconnect();
  }, [frame, ends]);
  return found;
}
