"use client";

import { Pause, Play, RotateCcw, SkipForward, Undo2 } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { STAGES } from "@/lib/analysis/data";
import type { Run, RunView } from "@/lib/analysis/run";
import { cn } from "@/lib/utils";
import { useFrame, write } from "./clock";

/** The way through the whole analysis: one part of the bar for each stage, as long as the stage takes. */
export function Progress({ run, view, started }: { run: Run; view: RunView; started: boolean }) {
  const bar = useRef<HTMLDivElement>(null);
  const figure = useRef<HTMLSpanElement>(null);
  const left = useRef<HTMLSpanElement>(null);
  // Only what is different from the last picture is written.
  const shown = useRef<string[]>([]);
  useFrame(() => {
    const { stages, all, left: rest } = run.progress();
    stages.forEach((part, i) => {
      const p = part.toFixed(4);
      if (shown.current[i] !== p) (bar.current?.children[i].firstElementChild as HTMLElement | null)?.style.setProperty("--p", p);
      shown.current[i] = p;
    });
    const percent = String(Math.floor(all * 100));
    if (bar.current?.getAttribute("aria-valuenow") !== percent) bar.current?.setAttribute("aria-valuenow", percent);
    write(figure.current, `${percent}%`);
    write(left.current, all < 1 ? `${Math.max(1, Math.ceil(rest / 1000))} s left` : "Finished");
  });
  const done = view.finished >= STAGES.length;
  return (
    <footer className="analysis-foot">
      {done ? (
        <Button variant="outline" size="sm" onClick={run.restart} disabled={run.calm} className="w-24">
          <RotateCcw /> Again
        </Button>
      ) : (
        <Button variant="outline" size="sm" onClick={run.toggle} disabled={!started || view.state === "hold"} className="w-24">
          {view.state === "paused" ? <Play /> : <Pause />} {view.state === "paused" ? "Go on" : "Pause"}
        </Button>
      )}
      <span ref={figure} className="type-figure tabular w-15 text-right text-2xl" aria-hidden />
      <div ref={bar} className="analysis-bar" role="progressbar" aria-label="Progress of the analysis" aria-valuemin={0} aria-valuemax={100}>
        {STAGES.map((s, i) => (
          <span key={s.key} style={{ flexGrow: run.lengthOf(i) }}>
            <i />
          </span>
        ))}
      </div>
      <span ref={left} className="tabular w-17 text-sm text-muted-foreground phone:hidden" aria-hidden />
      {view.looking ? (
        <Button variant="outline" size="sm" onClick={run.goOn} className="w-32">
          <Undo2 /> {done ? "Result" : "Go on"}
        </Button>
      ) : (
        <Button variant="outline" size="sm" onClick={run.skip} disabled={!started || view.stage === STAGES.length - 1} className={cn("w-32", done && "invisible")}>
          <SkipForward /> <span className="phone:hidden">To the result</span>
          <span className="wide:hidden">Result</span>
        </Button>
      )}
    </footer>
  );
}
