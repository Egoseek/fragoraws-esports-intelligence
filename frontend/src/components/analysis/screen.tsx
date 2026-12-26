"use client";

import { useEffect, useEffectEvent, useRef, type ReactNode } from "react";
import type { Ends, LookName } from "@/lib/analysis/look";
import type { Run } from "@/lib/analysis/run";
import type { ChartProps, Plan } from "@/lib/analysis/show";
import type { Writer } from "@/lib/analysis/writer";
import { opening } from "@/lib/flight";
import { loop, REST } from "@/lib/loop";
import { useRunView } from "./clock";
import { LookContext } from "./emblem";
import { FieldCanvas, usePlace } from "./field-canvas";
import { Checklist, Findings } from "./side-lists";
import { StageChart, StageHead } from "./stage";

/**
 * An analysis between its title and its progress: the emblems with the core, the checklist, the chart of the running
 * stage, what was found, and the light above all of it. It keeps the clock of the run going.
 */
export function Screen<D>({
  plan,
  a,
  run,
  ends,
  band,
  look = "core",
  stuck,
  writer,
}: {
  plan: Plan<D>;
  /** Missing while the numbers are loading. */
  a: D | undefined;
  run: Run;
  ends: Ends;
  /** The two emblems, with a free place for the core between them. */
  band: ReactNode;
  look?: LookName;
  /** There is nothing to analyze, or it went wrong: a headline, and what takes the place of the chart. "before": it has not begun yet. */
  stuck?: { title: string; body: ReactNode; before?: boolean };
  writer?: Writer;
}) {
  const view = useRunView(run);
  const frame = useRef<HTMLDivElement>(null);
  const { place, rem } = usePlace(frame, ends);
  const { stages } = plan;

  // The clock waits until the page stands, and until the numbers of a stage are there.
  const isReady = useEffectEvent((stage: number) => !stuck && a !== undefined && !!place && (stages[stage].ready?.(a) ?? true) && !opening());
  useEffect(() => {
    let last = performance.now();
    return loop(
      (now) => {
        // Behind the sheets nobody sees it, and the browser can put the files together undisturbed.
        if (document.documentElement.dataset.room !== "sheets") run.tick(now - last, isReady(run.get().stage));
        last = now;
      },
      () => (run.get().state === "hold" ? REST : 0),
    );
  }, [run]);
  useEffect(() => {
    if (a !== undefined) stages.forEach((s, i) => s.lasts && run.setLength(i, s.lasts(a)));
  }, [run, stages, a]);

  const chart: ChartProps<D> | undefined = a !== undefined && place ? { a, w: place.chart.w, h: place.chart.h, rem } : undefined;
  return (
    <div className="analysis-field" ref={frame} data-state={view.state} data-still={view.still || undefined} data-stuck={!!stuck || undefined} data-stage={stages[view.stage].timing}>
      <LookContext value={look}>{band}</LookContext>
      <Checklist plan={plan} a={a} run={run} view={view} begun={!stuck?.before} />
      <div className="analysis-stage">
        <StageHead plan={plan} view={view} chart={chart} stuck={stuck?.title} />
        <div className="stage-chart" data-part="chart">
          {stuck ? stuck.body : chart && <StageChart plan={plan} view={view} chart={chart} />}
        </div>
      </div>
      <Findings plan={plan} a={a} finished={view.finished} />
      <div className="analysis-lights" data-part="light">
        <FieldCanvas plan={plan} a={a} run={run} place={place} rem={rem} look={look} writer={writer} stuck={!!stuck} />
      </div>
    </div>
  );
}
