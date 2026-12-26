import { STAGES } from "./data";

/**
 * The clock of the analysis screen. It runs through the stages, waits for numbers that are not there yet, and can be
 * paused. After the end (or in between) every finished stage can be shown again.
 */
export type RunView = {
  /** The stage on the screen. */
  stage: number;
  /** How many stages are finished. */
  finished: number;
  /** run: the clock runs. paused: by the reader. hold: the stage is over, and nothing follows by itself. */
  state: "run" | "paused" | "hold";
  /** A finished stage is shown again. */
  looking: boolean;
  /** The stage shows its end at once. */
  still: boolean;
  /** Counts every start of a stage, so that its drawing starts anew. */
  visit: number;
};

export type Frame = { stage: number; /** Milliseconds since the stage started. */ time: number; /** Milliseconds since the last picture, 0 in a pause. */ dt: number; still: boolean };

const LAST = STAGES.length - 1;
/** A slow picture must not jump over a part of the stage. */
const LONGEST = 100;

/** `calm`: the reader wants no motion, so everything is finished at once. */
export function createRun(calm: boolean) {
  let view: RunView = calm
    ? { stage: LAST, finished: STAGES.length, state: "hold", looking: false, still: true, visit: 0 }
    : { stage: 0, finished: 0, state: "run", looking: false, still: false, visit: 0 };
  let time = 0;
  /** A stage without anything to show is short. */
  const lengths: number[] = STAGES.map((s) => s.ms);
  const readers = new Set<() => void>();
  const drawers = new Set<(f: Frame) => void>();
  const set = (next: Partial<RunView>) => {
    view = { ...view, ...next };
    readers.forEach((notify) => notify());
  };
  const enter = (stage: number, next: Partial<RunView> = {}) => {
    time = 0;
    set({ stage, state: "run", still: false, visit: view.visit + 1, ...next });
  };
  const show = (stage: number, looking: boolean) => set({ stage, state: "hold", still: true, looking, visit: view.visit + 1 });

  return {
    calm,
    get: () => view,
    subscribe(notify: () => void) {
      readers.add(notify);
      return () => void readers.delete(notify);
    },
    /** Called before every picture. */
    onFrame(draw: (f: Frame) => void) {
      drawers.add(draw);
      return () => void drawers.delete(draw);
    },
    lengthOf: (stage: number) => lengths[stage],
    shorten(stage: number, ms: number) {
      lengths[stage] = ms;
    },
    /** One step of the clock. `ready`: the numbers of the stage are there. */
    tick(passed: number, ready: boolean) {
      const running = view.state === "run";
      const dt = view.state === "paused" ? 0 : Math.min(LONGEST, passed);
      const ms = lengths[view.stage];
      if (running && ready) time = Math.min(ms, time + dt);
      drawers.forEach((draw) => draw({ stage: view.stage, time: view.still ? ms : time, dt, still: view.still }));
      if (!running || time < ms) return;
      if (view.looking) set({ state: "hold" });
      else if (view.stage < LAST) enter(view.stage + 1, { finished: view.stage + 1 });
      else set({ state: "hold", finished: STAGES.length });
    },
    /** How much of the analysis is done: all of it and each stage, from 0 to 1, and the milliseconds that are left. */
    progress() {
      const stages = lengths.map((ms, i) => (i < view.finished ? 1 : i === view.stage && !view.looking ? time / ms : 0));
      const all = lengths.reduce((sum, ms) => sum + ms, 0);
      const done = stages.reduce((sum, part, i) => sum + part * lengths[i], 0);
      return { stages, all: done / all, left: all - done };
    },
    toggle() {
      if (view.state !== "hold") set({ state: view.state === "paused" ? "run" : "paused" });
    },
    /** Goes to the result. */
    skip: () => enter(LAST, { finished: LAST, looking: false }),
    /** Shows a finished stage again. */
    look(stage: number) {
      const looking = stage < LAST || view.finished <= LAST;
      if (calm) show(stage, looking);
      else enter(stage, { looking });
    },
    /** Back from an earlier stage to where the analysis was. */
    goOn() {
      if (view.finished <= LAST) enter(view.finished, { looking: false });
      else if (calm) show(LAST, false);
      else enter(LAST, { looking: false });
    },
    restart() {
      if (!calm) enter(0, { finished: 0, looking: false });
    },
  };
}

export type Run = ReturnType<typeof createRun>;
