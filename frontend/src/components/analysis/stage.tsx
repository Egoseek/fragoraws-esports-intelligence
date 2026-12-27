"use client";

import { useEffect, useState } from "react";
import type { Run, RunView } from "@/lib/analysis/run";
import { say, type ChartProps, type Plan, type Stage } from "@/lib/analysis/show";
import { Live, VisitProvider } from "./clock";

/** For screen readers: what the picture shows, as sentences. */
const describe = <D,>({ title, found }: Stage<D>, a: D) => (found ? { role: "img", "aria-label": `${title}. ${found(a).map((f) => f.text).join(" ")}` } : {});

/** How long a chart needs to leave. */
const LEAVES = 300;

/** The chart of the running stage. The one before it leaves first. */
export function StageChart<D>({ plan, view, chart }: { plan: Plan<D>; view: RunView; chart: ChartProps<D> }) {
  const [now, setNow] = useState(view);
  const [old, setOld] = useState<RunView | null>(null);
  if (view.visit !== now.visit) {
    setOld(now.stage === view.stage ? null : now);
    setNow(view);
  }
  useEffect(() => {
    if (!old) return;
    const timer = window.setTimeout(() => setOld(null), LEAVES);
    return () => window.clearTimeout(timer);
  }, [old]);

  return [old, now].map((v) => {
    if (!v) return null;
    const stage = plan.stages[v.stage];
    const leaving = v !== now;
    return (
      <VisitProvider key={v.visit} value={v.visit}>
        <div className="stage-part" data-leaving={leaving || undefined} inert={leaving} {...describe(stage, chart.a)}>
          <stage.Chart {...chart} />
        </div>
      </VisitProvider>
    );
  });
}

/** The name of the stage, and what is being read. */
export function StageHead<D>({ plan, run, view, chart, stuck, works }: { plan: Plan<D>; run: Run; view: RunView; chart: ChartProps<D> | undefined; /** The headline when something is missing. */ stuck: string | undefined; /** This stage has something to read. */ works: boolean }) {
  const stage = plan.stages[view.stage];
  if (stage.Head && !stuck) return <stage.Head />;
  const title = stuck ?? (!chart ? plan.loading : stage.verdict && view.state === "hold" ? stage.verdict(chart.a) : say(stage.doing, chart.a));
  return (
    <header className="stage-head">
      <h2 key={title} className="type-wide chart-pop text-xl leading-tight wide:text-2xl">
        {title}
      </h2>
      {works && !stuck && (
        <p key={`live${view.visit}`} className="stage-live" aria-hidden>
          <VisitProvider value={view.visit}>
            <Live className="tabular truncate" text={run.says} />
          </VisitProvider>
        </p>
      )}
    </header>
  );
}
