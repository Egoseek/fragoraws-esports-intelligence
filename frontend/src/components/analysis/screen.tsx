"use client";

import { useEffect, useEffectEvent, useMemo, useRef, type ReactNode } from "react";
import type { Ends, LookName } from "@/lib/analysis/look";
import { sceneOf, type Instead, type Run } from "@/lib/analysis/run";
import { cueFor, type ChartProps, type Plan } from "@/lib/analysis/show";
import type { Writer } from "@/lib/analysis/writer";
import { opening } from "@/lib/flight";
import { loop, REST } from "@/lib/loop";
import type { Robot } from "@/lib/robot/robot";
import type { Cue } from "@/lib/robot/scene";
import { useFrame, useRunView } from "./clock";
import { LookContext } from "./emblem";
import { FieldCanvas, usePlace } from "./field-canvas";
import { Checklist, Findings } from "./side-lists";
import { StageChart, StageHead } from "./stage";

/**
 * An analysis between its title and its progress: the emblems, the checklist, the chart of the running stage, what was
 * found, and the light above all of it. It keeps the clock of the run going, and tells the robot what happens. Without a
 * robot it has the calm look, with a ring between the emblems.
 */
export function Screen<D>({
  plan,
  a: numbers,
  run,
  robot,
  doing,
  ends,
  band,
  begun = true,
  stuck,
  writer,
}: {
  plan: Plan<D>;
  /** Missing while the numbers are loading. */
  a: D | undefined;
  run: Run;
  /** Only where an AI works, and in the match analysis. */
  robot?: Robot;
  /** What the robot does in the last stage, when the plan cannot know it. Asked before every picture. */
  doing?: () => Cue;
  ends: Ends;
  /** The two emblems. Between them is a free place for the robot, or the place of the ring: <div data-part="ring" />. */
  band: ReactNode;
  /** The reader has started it. */
  begun?: boolean;
  /** There is nothing to analyze, or it went wrong: a headline, and what takes the place of the chart. "ready": it waits for the reader. */
  stuck?: { title: string; body: ReactNode; why: Exclude<Instead, "loading"> };
  writer?: Writer;
}) {
  const view = useRunView(run);
  const frame = useRef<HTMLDivElement>(null);
  const { place, rem } = usePlace(frame, ends);
  const { stages } = plan;
  const look: LookName = robot ? "strong" : "calm";
  // Without motion nothing is shown before the result, and that needs the numbers of all stages.
  const a = run.calm && !view.finished ? undefined : numbers;

  // The clock waits until the page stands, and until the numbers of a stage are there.
  const tick = useEffectEvent((passed: number) => {
    const needed = run.calm ? stages : [stages[run.get().stage]];
    const ready = !stuck && numbers !== undefined && !!place && needed.every((s) => s.ready?.(numbers) ?? true) && !opening();
    run.tick(passed, ready, !!stuck);
  });
  useEffect(() => {
    let last = performance.now();
    return loop(
      (now) => {
        // Behind the sheets nobody sees it, and the browser can put the files together undisturbed.
        if (document.documentElement.dataset.room !== "sheets") tick(now - last);
        else robot?.halt();
        last = now;
      },
      () => (run.get().state === "hold" ? REST : 0),
    );
  }, [run, robot]);
  useEffect(() => {
    if (a !== undefined) stages.forEach((s, i) => s.lasts && run.setLength(i, s.lasts(a)));
  }, [run, stages, a]);

  const chart = useMemo<ChartProps<D> | undefined>(() => (a !== undefined && place ? { a, w: place.chart.w, h: place.chart.h, rem } : undefined), [a, place, rem]);
  // What there is to read in each stage. The clock, the bar and the words follow it.
  const works = useMemo(() => stages.map((s) => (chart ? s.work?.(chart) : undefined)), [stages, chart]);
  useEffect(() => works.forEach((work, i) => run.setWork(i, work)), [run, works]);

  const running = Math.min(view.finished, stages.length - 1);
  useFrame(({ dt }) => {
    if (!robot) return;
    const cue = doing && running === stages.length - 1 ? doing() : cueFor(stages[running], a);
    robot.show(dt, sceneOf(run, cue, stuck?.why ?? (chart ? undefined : "loading")));
  });

  return (
    <div className="analysis-field" ref={frame} data-state={view.state} data-still={view.still || undefined} data-stuck={!!stuck || undefined} data-stage={stages[view.stage].timing}>
      <LookContext value={look}>{band}</LookContext>
      <Checklist plan={plan} a={a} run={run} view={view} begun={begun} />
      <div className="analysis-stage">
        <StageHead plan={plan} run={run} view={view} chart={chart} stuck={stuck?.title} works={!!works[view.stage]} />
        <div className="stage-chart" data-part="chart">
          {stuck ? stuck.body : chart && <StageChart plan={plan} view={view} chart={chart} />}
        </div>
      </div>
      <Findings plan={plan} a={a} finished={view.finished} />
      <div className="analysis-lights" data-part="light">
        <FieldCanvas plan={plan} a={a} run={run} robot={robot} place={place} rem={rem} look={look} writer={writer} stuck={!!stuck} />
      </div>
    </div>
  );
}
