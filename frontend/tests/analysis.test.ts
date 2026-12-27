import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRun, sceneOf, type Instead, type Run, type Work } from "@/lib/analysis/run";
import { PACE } from "@/lib/analysis/script";
import { createWriter } from "@/lib/analysis/writer";
import { FILMS } from "@/lib/robot/film";
import { CUES, type Cue } from "@/lib/robot/scene";
import { createPage, PICTURE, type Page } from "./robot-page";

/** An analysis with four stages. Each one can be seen for so many milliseconds on a watch. */
const STAGES: readonly { cue: Cue; ms: number; pieces: number }[] = [
  { cue: CUES.rounds, ms: 3000, pieces: 94 },
  { cue: CUES.players, ms: 2500, pieces: 30 },
  { cue: CUES.simulation, ms: 4000, pieces: 10_000 },
  { cue: CUES.result, ms: 1500, pieces: 0 },
];
const read: number[][] = [];
function work(stage: number): Work | undefined {
  const { ms, pieces } = STAGES[stage];
  read[stage] = [];
  if (!pieces) return undefined;
  // The first and the last part of a stage are for its picture, not for reading.
  return { total: pieces, passed: (time) => Math.max(0, (time / PACE / ms - 0.2) / 0.6) * pieces, read: (k) => (read[stage].push(k), `piece ${k}`), before: "before", after: "after" };
}

function start(options: Partial<Parameters<typeof createRun>[0]> = {}): Run {
  const run = createRun({ lengths: STAGES.map(({ ms }) => ms * PACE), ...options });
  STAGES.forEach((_, i) => run.setWork(i, work(i)));
  return run;
}

type Look = { instead?: Instead; page?: Page; each?: () => void };
/** So many milliseconds pass on the screen: first the clock of the run, then the robot, as in components/analysis/screen.tsx. */
function pass(run: Run, ms: number, { instead, page, each }: Look = {}) {
  for (let t = 0; t < ms; t += PICTURE) {
    run.tick(PICTURE, !instead, !!instead && instead !== "loading");
    page?.show(sceneOf(run, STAGES[run.get().stage].cue, instead), run.get().state === "paused" ? 0 : PICTURE);
    each?.();
  }
}
const finished = (run: Run) => run.get().finished === run.stages;
const COMPLETE = ["DONE", "100%", "COMPLETE"];
/** Before the end, the robot does not say that it is done, and it does not let the result go. */
const honest = (run: Run, page: Page) => () => {
  if (finished(run)) return;
  assert.ok(!page.words().some((word) => ["DONE", "COMPLETE"].includes(word)));
  if (page.words().includes("100%")) assert.equal(run.part(), 1);
  // The end of the long film belongs to the result. The last picture of an earlier run may still go out.
  const { currentTime, paused } = page.films.performance;
  if (run.get().stage < 3) assert.ok(currentTime < 9 || paused);
};

describe("a run", () => {
  it("reads every piece once and in order, and counts nothing else", () => {
    const run = start();
    let last = 0;
    pass(run, 3000 - 2 * PICTURE, {
      each() {
        const part = run.part()!;
        assert.ok(part >= last && part <= 1);
        assert.ok(Math.abs(part * 94 - read[0].length) <= 1 + 1e-6);
        last = part;
      },
    });
    assert.deepEqual(read[0], [...Array(94).keys()]);
    assert.equal(run.part(), 1);
    assert.equal(run.says(), "after");
    assert.equal(run.get().finished, 0);
    pass(run, 100);
    assert.deepEqual([run.get().stage, run.get().finished], [1, 1]);
  });

  it("waits for numbers that are not there yet, as long as it takes", () => {
    const run = start();
    pass(run, 60_000, { instead: "loading" });
    assert.deepEqual([run.get().stage, run.get().finished, run.part(), read[0].length], [0, 0, 0, 0]);
    // The watch of the reader goes on.
    assert.ok(run.spent() > 59_000);
  });

  it("counts no time and shows no work when nothing is chosen yet, or when it went wrong", () => {
    const run = createRun({ lengths: [1000 * PACE, 1000 * PACE] });
    pass(run, 10_000, { instead: "ready" });
    assert.deepEqual([run.spent(), run.part()], [0, 0]);
    // The numbers are on their way: something goes on, and nobody can say how far it is.
    pass(run, 1000, { instead: "loading" });
    assert.equal(run.part(), undefined);
    const spent = run.spent();
    assert.ok(spent >= 1000);
    for (const instead of ["failed", "empty"] as const) {
      pass(run, 10_000, { instead });
      assert.deepEqual([run.spent(), run.part()], [spent, 0]);
    }
  });

  it("keeps its time and what is read when it goes wrong in the middle, also while an AI writes", () => {
    const run = start({ open: () => undefined });
    pass(run, 1500);
    const [part, spent] = [run.part()!, run.spent()];
    assert.ok(part > 0 && part < 1);
    pass(run, 10_000, { instead: "failed" });
    assert.deepEqual([run.part(), run.spent()], [part, spent]);
    pass(run, 10_000);
    assert.deepEqual([run.get().stage, run.part()], [3, undefined]);
    pass(run, 1000, { instead: "failed" });
    assert.equal(run.part(), 0);
  });

  it("goes to the result at once for a reader who wants no motion, but not before the numbers are there", () => {
    const run = start({ calm: true });
    for (const instead of ["ready", "loading", "failed", "empty"] as const) {
      pass(run, 3000, { instead });
      assert.deepEqual([run.get().stage, run.get().finished, sceneOf(run, CUES.rounds, instead).life], [0, 0, instead]);
    }
    pass(run, PICTURE);
    assert.deepEqual([run.get().stage, run.get().still, finished(run), sceneOf(run, CUES.result).life], [3, true, true, "done"]);
  });

  it("does not hurry on when this computer needs long to read", () => {
    const run = createRun({ lengths: [1000 * PACE, 1000 * PACE] });
    let pieces = 0;
    const slow = () => {
      const until = performance.now() + 2;
      while (performance.now() < until);
      return `piece ${pieces++}`;
    };
    run.setWork(0, { total: 40, passed: (time) => (time / PACE / 900) * 40, read: slow });
    pass(run, 700);
    const { stage } = run.get();
    assert.ok(stage === 0 && pieces < 40, `${pieces} pieces`);
    while (run.get().stage === 0) pass(run, PICTURE);
    assert.equal(pieces, 40);
  });

  it("stands still in a pause and goes on from there", () => {
    const run = start();
    pass(run, 1500);
    const [part, spent] = [run.part(), run.spent()];
    run.pause(true);
    pass(run, 120_000);
    assert.deepEqual([run.part(), run.spent(), run.get().stage], [part, spent, 0]);
    run.pause(false);
    pass(run, 300);
    assert.ok(run.part()! > part!);
  });

  it("has no part while nobody can count the work, and ends only when it is told", () => {
    const report: { part?: number } = {};
    const run = start({ open: () => report.part });
    pass(run, 3000 + 2500 + 4000 + 200);
    assert.equal(run.get().stage, 3);
    pass(run, 600_000);
    assert.deepEqual([run.part(), finished(run)], [undefined, false]);
    report.part = 0.4;
    pass(run, 1000);
    assert.deepEqual([run.part(), finished(run)], [0.4, false]);
    run.close();
    assert.ok(finished(run));
  });

  it("cannot be ended by its last stage before that stage is there", () => {
    const run = start({ open: () => 1 });
    run.close();
    pass(run, 1000);
    assert.deepEqual([run.get().stage, finished(run)], [0, false]);
  });

  it("goes back to a finished stage and returns, without counting it again", () => {
    const run = start();
    pass(run, 4000);
    const spent = run.spent();
    run.look(0);
    pass(run, 5000);
    assert.deepEqual([run.get().state, run.get().finished, run.part(), run.spent()], ["hold", 1, undefined, spent]);
    run.goOn();
    pass(run, 1000);
    assert.deepEqual([run.get().stage, run.get().looking], [1, false]);
  });

  it("gives every start its own number", () => {
    const [a, b] = [start(), start()];
    const first = a.get().id;
    assert.notEqual(first, b.get().id);
    a.restart();
    assert.ok(a.get().id > b.get().id);
    assert.equal(a.spent(), 0);
  });
});

describe("the writer of a report", () => {
  it("does not say how far it is before the report is there", () => {
    const writer = createWriter();
    for (const letters of [0, 500, 9000, 40_000]) {
      writer.tell(letters, false);
      for (let i = 0; i < 200; i++) writer.step(PICTURE);
      assert.equal(writer.part(), undefined);
      assert.ok(writer.get().written < 1 && !writer.over());
    }
    writer.tell(40_000, true);
    let part = 0;
    while (!writer.over()) {
      writer.step(PICTURE);
      assert.ok(writer.part()! >= part);
      part = writer.part()!;
    }
    assert.equal(part, 1);
  });
});

describe("the run and the robot", () => {
  it("show the same work from the start to the end, and nothing is done too early", async () => {
    const page = await createPage();
    const run = start();
    const chests: string[] = [];
    const check = honest(run, page);
    pass(run, 16_000, {
      page,
      each() {
        check();
        const chest = page.words().at(-1);
        if (chest && chest.length > 4 && chests.at(-1) !== chest) chests.push(chest);
      },
    });
    assert.ok(finished(run));
    // The comparison is in front of the chest during the simulation.
    assert.deepEqual(chests, ["READING ROUNDS", "PLAYERS", "SIMULATING", "COMPLETE"]);
    // It waits for the next work.
    assert.equal(page.seen().at(-1)!.name, "idle");
  });

  it("say how much of the simulation is counted, and never more", async () => {
    const page = await createPage();
    const run = start();
    let said = 0;
    pass(run, 9500 - PICTURE, {
      page,
      each() {
        const [left, right] = page.words();
        if (left !== "SIM" || !right.endsWith("%")) return;
        said++;
        assert.equal(right, `${Math.floor(run.part()! * 100)}%`);
      },
    });
    assert.ok(said > 30);
  });

  it("keep the robot at work while the numbers or the AI take long", async () => {
    const page = await createPage();
    const run = start({ open: () => undefined });
    const moves = () => FILMS.filter((film) => !page.films[film].paused);
    pass(run, 20_000, { page, instead: "loading", each: honest(run, page) });
    assert.deepEqual([moves(), page.words().at(-1)], [["observe"], "LOADING"]);
    pass(run, 9700, { page, each: honest(run, page) });
    // The last stage is open, and the hands compare as long as the AI writes.
    for (let t = 0; t < 120_000; t += PICTURE) page.show(sceneOf(run, CUES.writing));
    assert.deepEqual([moves(), finished(run)], [["compare"], false]);
    assert.ok(!page.words().includes("100%"));
  });

  it("freeze together in a pause, and go on together", async () => {
    const page = await createPage();
    const run = start();
    pass(run, 1400, { page });
    run.pause(true);
    pass(run, 500, { page });
    const [part, at] = [run.part(), page.films.performance.currentTime];
    pass(run, 30_000, { page });
    assert.deepEqual([run.part(), page.films.performance.currentTime, page.words()], [part, at, ["HOLD", "II", "PAUSED"]]);
    run.pause(false);
    pass(run, 200, { page });
    assert.equal(page.words().at(-1), "READING ROUNDS");
    assert.ok(run.part()! > part! && page.films.performance.currentTime > at);
  });

  it("never say that a failed run is done, and start anew with the next try", async () => {
    const page = await createPage();
    const run = start();
    pass(run, 4000, { page });
    pass(run, 6000, { page, instead: "failed", each: honest(run, page) });
    assert.deepEqual(page.words(), ["ERR", "STOP", "FAILED"]);
    assert.equal(page.seen().at(-1)!.name, "idle");
    const next = start();
    pass(next, 1000, { page, each: honest(next, page) });
    assert.equal(page.words().at(-1), "READING ROUNDS");
    assert.ok(page.films.performance.currentTime < 1.1);
    pass(next, 16_000, { page });
    assert.ok(COMPLETE.includes(page.words().at(-1)!));
  });

  it("stop at once when the reader cancels, and nothing comes later", async () => {
    const page = await createPage();
    const run = start();
    pass(run, 10_000, { page });
    page.close();
    const words = [...page.words()];
    pass(run, 5000, { page });
    assert.ok(finished(run));
    assert.deepEqual(page.words(), words);
    for (const film of FILMS) assert.deepEqual([page.films[film].src, page.films[film].paused], ["", true]);
  });

  it("show only the newest of several runs", async () => {
    const page = await createPage();
    for (const ms of [300, 2900, 9000, 11_500, 700]) {
      const run = start();
      pass(run, ms, { page, each: honest(run, page) });
    }
    assert.equal(page.words().at(-1), "READING ROUNDS");
    assert.ok(page.films.performance.currentTime < 0.8);
  });
});
