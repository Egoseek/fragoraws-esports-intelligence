"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createField, type Field } from "@/lib/analysis/field";
import { atEmblems, inCore, inside, sheetOf, type Area, type Cloud } from "@/lib/analysis/layouts";
import type { Ends, LookName, Place } from "@/lib/analysis/look";
import { CORE } from "@/lib/analysis/look-core";
import { RIBBON } from "@/lib/analysis/look-ribbon";
import type { Frame, Run } from "@/lib/analysis/run";
import { lightOf, reportLight, STEPS, type Layout } from "@/lib/analysis/script";
import type { Plan, Room } from "@/lib/analysis/show";
import type { Writer } from "@/lib/analysis/writer";
import { useFrame } from "./clock";

const LOOKS = { core: CORE, ribbon: RIBBON };

/** Before the numbers are there. */
const EMPTY: Cloud = { n: 1, place: new Float32Array([0, 0, 0, 1]), look: new Float32Array(4), size: new Float32Array(1), delay: new Float32Array(1) };

/** Every chart has its own places for the points, the emblems and the core belong to all. */
const idOf = (stage: number, layout: Layout) => (layout === "emblems" || layout === "core" ? layout : `${stage} ${layout}`);

/** Where the points stand. It is worked out when a stage needs it, and kept. */
function layoutsOf<D>(plan: Plan<D>, a: D, place: Place, rem: number, look: LookName) {
  const { n, seeds } = plan.points(a);
  const room: Room = { n, calm: look === "ribbon", rem, chart: place.chart, box: (area) => inside(place.chart, area, rem) };
  const made = new Map<string, Cloud>();
  return (stage: number, layout: Layout): Cloud => {
    const id = idOf(stage, layout);
    const cloud = made.get(id) ?? (id === "emblems" ? atEmblems(n, seeds, place.tips) : id === "core" ? inCore(n, seeds) : (plan.stages[stage].cloud?.(a, room, layout) ?? inCore(n, seeds)));
    made.set(id, cloud);
    return cloud;
  };
}
type Layouts = ReturnType<typeof layoutsOf>;

/** More pixels than this are hard work for a small graphics card, and nobody sees the difference. */
const MOST_PIXELS = 4_200_000;

type Props<D> = { plan: Plan<D>; a: D | undefined; run: Run; place: Place | undefined; rem: number; look: LookName; writer?: Writer; /** It went wrong: everything goes back into the core. */ stuck: boolean };

/** The light above the charts. It listens to the clock of the run and tells the points where to go. */
export function FieldCanvas<D>({ plan, a, run, place, rem, look, writer, stuck }: Props<D>) {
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
      const core = s.layouts(f.stage, "core");
      if (f.still || s.stale) draw.set(core);
      else if (s.at !== "core") draw.go(core, 700, { spread: 0.4 });
      Object.assign(s, { at: "core", step: 0, stale: false });
    } else if (s.layouts) {
      const passed = steps.filter((step) => f.time >= step.at).length;
      const step = steps[Math.max(0, passed - 1)];
      const id = idOf(f.stage, step.to);
      const how = { spread: step.spread, via: step.via, driven: step.written, rise: (step.rise ?? 0) * rem, glide: !!step.glide && s.at.endsWith(step.glide) };
      if (f.still || s.stale) {
        // Without a movement: the window has a new size, or the reader wants no motion. The result may then stand there
        // before the simulation has answered, so new numbers are drawn again.
        if (s.stale || s.drawn !== s.layouts || s.visit !== visit || s.step !== passed) {
          draw.set(s.layouts(f.stage, step.written ? "core" : step.to));
          if (step.written) draw.go(s.layouts(f.stage, step.to), step.ms, how);
        }
        [s.at, s.step, s.drawn] = [id, passed, s.layouts];
      } else {
        if (s.visit !== visit) s.step = 0;
        if (passed > s.step) {
          if (id !== s.at) draw.go(s.layouts(f.stage, step.to), step.ms, how);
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
    const light = !s.layouts || stuck ? { flow: stuck ? 0.1 : 0.3, out: 0, rain: 0, work: 0.25, ring: 0 } : writing ? reportLight(writing, sheetOf(place.chart, rem)) : lightOf(timing, f.time, run.lengths()[f.stage], areaOf);
    // The core only turns slowly when everything is done.
    draw.draw(f.dt, running === "hold" ? { ...light, flow: Math.min(light.flow, 0.1), out: Math.min(light.out, 0.1), work: 0.12, scan: undefined } : light, f.still);
  });

  return <canvas key={`${look} ${life}`} ref={canvas} className="analysis-light" aria-hidden />;
}

/** The places of the emblems, the core and the chart in the picture, and the size of 1rem. They change with the window. */
export function usePlace(frame: RefObject<HTMLElement | null>, ends: Ends): { place?: Place; rem: number } {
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
          ends,
        },
      });
    };
    const watch = new ResizeObserver(measure);
    for (const name of ["light", "core", "chart", "us"]) watch.observe(part(name));
    return () => watch.disconnect();
  }, [frame, ends]);
  return found;
}
