import type { Cue, Scene } from "../robot/scene";
import { PACE } from "./script";

/**
 * The run of an analysis: the one source for the checklist, the bar, the charts and the robot. It goes through the
 * stages and reads the numbers of each one, piece by piece, at a speed that people can follow. It waits for numbers that
 * are not there yet and for work that is not done, and it can be paused. After the end (or in between) every finished
 * stage can be shown again.
 */
export type RunView = {
  /** Every start has its own number, so nothing of the last run can go on in the next one. */
  id: number;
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

export type Frame = { stage: number; /** Milliseconds of the stage since it started. */ time: number; /** So many pieces of the stage are read. */ read: number; /** Milliseconds on a watch since the last picture, 0 in a pause. */ dt: number; still: boolean };

/** What a stage reads. The progress counts these pieces, and nothing else. */
export type Work = {
  /** So many pieces there are. */
  total: number;
  /** So many of them are behind the line of light at this moment of the stage. In 3.4, it is just reading the fourth one. */
  passed: (time: number) => number;
  /** Takes the numbers of a piece out of the answers of the API, and says what they show. */
  read: (k: number) => string;
  /** What stands there before the first piece, and after the last one. */
  before?: string;
  after?: string;
};

/** A slow picture must not jump over a part of the stage. The page animations do not wait for it, so this is not too short. */
const LONGEST = 200;
/** Reading takes not more than so many milliseconds of a picture. If there is more to read, the clock waits. */
const SHARE = 6;

type Options = {
  /** The reader wants no motion, so everything is finished as soon as the numbers are there. */
  calm?: boolean;
  /** How long each stage can be seen, in its own milliseconds (see PACE). */
  lengths: readonly number[];
  /** Nobody knows how long the last stage takes. This says how far it is, from 0 to 1, or nothing as long as nobody can count it. The stage ends with `close`. */
  open?: () => number | undefined;
};

let runs = 0;

export function createRun({ calm = false, lengths: planned, open }: Options) {
  const LAST = planned.length - 1;
  let view: RunView = { id: ++runs, stage: 0, finished: 0, state: "run", looking: false, still: calm, visit: 0 };
  let time = 0;
  /** Milliseconds on a watch since the start, without the pauses and the looks back. */
  let spent = 0;
  /** A stage without anything to show is short. */
  const lengths = [...planned];
  const works: (Work | undefined)[] = planned.map(() => undefined);
  /** The pieces of this stage whose reading has begun, those that are read, and what the last one says. */
  let [begun, read, said] = [0, 0, ""];
  /** Nothing is worked on: nobody has started it yet, or it went wrong. */
  let idle = false;
  const readers = new Set<() => void>();
  const drawers = new Set<(f: Frame) => void>();
  const isOpen = () => !!open && view.finished <= LAST;
  const set = (next: Partial<RunView>) => {
    view = { ...view, ...next };
    readers.forEach((notify) => notify());
  };
  const enter = (stage: number, next: Partial<RunView> = {}) => {
    time = 0;
    [begun, read, said] = [0, 0, ""];
    set({ stage, state: "run", still: false, visit: view.visit + 1, ...next });
  };
  const show = (stage: number, looking: boolean) => set({ stage, state: "hold", still: true, looking, visit: view.visit + 1 });

  /** Moves the clock on, and reads what lies on its way. When this computer needs longer for that, the clock stands still. */
  function go(next: number) {
    const work = works[view.stage];
    if (work) {
      const passed = Math.min(work.total, work.passed(next));
      const until = performance.now() + SHARE;
      while (begun < Math.ceil(passed)) {
        said = work.read(begun++);
        if (performance.now() > until && begun < Math.ceil(passed)) return void (read = begun - 1);
      }
      read = Math.floor(passed + 1e-6);
    }
    time = next;
  }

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
    stages: planned.length,
    /** How long a stage can be seen, in its own milliseconds. */
    length: (stage: number) => lengths[stage],
    setLength(stage: number, ms: number) {
      lengths[stage] = ms;
    },
    /** The numbers of a stage are there, or its chart has another size. */
    setWork(stage: number, work: Work | undefined) {
      works[stage] = work;
      if (stage !== view.stage) return;
      const passed = work ? Math.min(work.total, view.still ? work.total : work.passed(time)) : 0;
      [begun, read] = [Math.ceil(passed), Math.floor(passed + 1e-6)];
      said = work && begun ? work.read(begun - 1) : "";
    },
    /** One step of the clock: so many milliseconds on a watch. `ready`: the numbers of the stage are there, or of all stages for a reader who wants no motion. `stuck`: nothing is worked on, because nobody has started it yet or it went wrong. */
    tick(passed: number, ready: boolean, stuck = false) {
      idle = stuck;
      if (calm && ready && view.state === "run") set({ stage: LAST, finished: planned.length, state: "hold", visit: view.visit + 1 });
      const running = view.state === "run";
      const endless = isOpen() && view.stage === LAST;
      const dt = view.state === "paused" ? 0 : Math.min(LONGEST, passed);
      const ms = endless ? Infinity : lengths[view.stage];
      if (view.finished <= LAST && !view.looking && !idle) spent += dt;
      if (running && ready) go(Math.min(ms, time + dt * PACE));
      const total = works[view.stage]?.total ?? 0;
      drawers.forEach((draw) => draw({ stage: view.stage, time: view.still ? lengths[view.stage] : time, read: view.still ? total : read, dt, still: view.still }));
      if (!running || time < ms) return;
      if (view.looking) set({ state: "hold" });
      else if (view.stage < LAST) enter(view.stage + 1, { finished: view.stage + 1 });
      else set({ state: "hold", finished: planned.length });
    },
    /** The part of the running stage that is done, from 0 to 1. Missing when something goes on that nobody can count. */
    part(): number | undefined {
      if (view.looking || view.finished > LAST) return undefined;
      const work = works[view.stage];
      const part = isOpen() && view.stage === LAST ? open!() : work?.total ? read / work.total : undefined;
      return idle ? (part ?? 0) : part;
    },
    /** What is read at this moment, in words. */
    says(): string {
      const work = works[view.stage];
      if (!work) return "";
      return work.after !== undefined && (view.still || read >= work.total) ? work.after : said || (work.before ?? "");
    },
    /** Milliseconds on a watch since the start, without the pauses, the looks back and the time in which nothing is worked on. */
    spent: () => spent,
    /** Stops the clock, or lets it go on. When a stage is over, there is nothing to pause. */
    pause(on: boolean) {
      if (view.state === (on ? "run" : "paused")) set({ state: on ? "paused" : "run" });
    },

    /** Ends the last stage, when nobody knew how long it takes. */
    close() {
      if (isOpen() && view.stage === LAST) set({ state: "hold", finished: planned.length });
    },
    /** Shows a finished stage again. */
    look(stage: number) {
      const looking = stage < LAST || view.finished <= LAST;
      if (calm) show(stage, looking);
      else enter(stage, { looking });
    },
    /** The drawing of the running stage starts anew. Its charts were not on the page for a while. */
    again: () => enter(view.stage),
    /** Back from an earlier stage to where the analysis was. */
    goOn() {
      if (view.finished <= LAST) enter(view.finished, { looking: false });
      else if (calm) show(LAST, false);
      else enter(LAST, { looking: false });
    },
    restart() {
      if (calm) return;
      spent = 0;
      enter(0, { id: ++runs, finished: 0, looking: false });
    },
  };
}

export type Run = ReturnType<typeof createRun>;

/** Something else than the run decides what the screen shows: nobody has started it yet, the numbers are not there, it went wrong, or these filters leave nothing. */
export type Instead = "ready" | "loading" | "failed" | "empty";

/** The state of the run for the robot. It says that it is done only when every stage is. `cue`: the work of the running stage. */
export function sceneOf(run: Run, cue: Cue | undefined, instead?: Instead): Scene {
  const { id, state, looking, finished } = run.get();
  const over = finished >= run.stages;
  if (instead && instead !== "loading") return { run: id, life: instead };
  if (state === "paused") return { run: id, life: "paused", cue };
  if (instead) return { run: id, life: instead };
  if (looking) return { run: id, life: "review", cue: over ? undefined : cue };
  return over ? { run: id, life: "done" } : { run: id, life: "working", cue, part: run.part() };
}
