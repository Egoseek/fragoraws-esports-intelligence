"use client";

import { Pause, Play, RotateCcw, SkipForward, Undo2 } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import type { Run, RunView } from "@/lib/analysis/run";
import { cn } from "@/lib/utils";
import { useFrame, write } from "./clock";

/** The way through the whole analysis: one part of the bar for each stage, as long as the stage takes. */
export function ProgressBar({ run, label, onProgress }: { run: Run; label: string; onProgress?: (p: ReturnType<Run["progress"]>) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  // Only what is different from the last picture is written.
  const shown = useRef<string[]>([]);
  useFrame(() => {
    const progress = run.progress();
    progress.stages.forEach((part, i) => {
      const p = part.toFixed(4);
      if (shown.current[i] !== p) (bar.current?.children[i].firstElementChild as HTMLElement | null)?.style.setProperty("--p", p);
      shown.current[i] = p;
    });
    const percent = String(Math.floor(progress.all * 100));
    if (bar.current?.getAttribute("aria-valuenow") !== percent) bar.current?.setAttribute("aria-valuenow", percent);
    onProgress?.(progress);
  });
  return (
    <div ref={bar} className="analysis-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100}>
      {run.lengths().map((ms, i) => (
        <span key={i} style={{ flexGrow: ms }}>
          <i />
        </span>
      ))}
    </div>
  );
}

export function PauseButton({ run, view, disabled }: { run: Run; view: RunView; disabled: boolean }) {
  const paused = view.state === "paused";
  return (
    <Button variant="outline" size="sm" onClick={run.toggle} disabled={disabled || view.state === "hold"} className="w-24">
      {paused ? <Play /> : <Pause />} {paused ? "Go on" : "Pause"}
    </Button>
  );
}

/** Back from an earlier stage. */
export function BackButton({ run, children }: { run: Run; children: string }) {
  return (
    <Button variant="outline" size="sm" onClick={run.goOn} className="w-32">
      <Undo2 /> {children}
    </Button>
  );
}

/** The bar below an analysis that ends with a result. */
export function Progress({ run, view, started }: { run: Run; view: RunView; started: boolean }) {
  const figure = useRef<HTMLSpanElement>(null);
  const left = useRef<HTMLSpanElement>(null);
  const stages = run.lengths().length;
  const done = view.finished >= stages;
  return (
    <footer className="analysis-foot">
      {done ? (
        <Button variant="outline" size="sm" onClick={run.restart} disabled={run.calm} className="w-24">
          <RotateCcw /> Again
        </Button>
      ) : (
        <PauseButton run={run} view={view} disabled={!started} />
      )}
      <span ref={figure} className="type-figure tabular w-15 text-right text-2xl" aria-hidden />
      <ProgressBar
        run={run}
        label="Progress of the analysis"
        onProgress={({ all, left: rest }) => {
          write(figure.current, `${Math.floor(all * 100)}%`);
          write(left.current, all < 1 ? `${Math.max(1, Math.ceil(rest / 1000))} s left` : "Finished");
        }}
      />
      <span ref={left} className="tabular w-17 text-sm text-muted-foreground phone:hidden" aria-hidden />
      {view.looking ? (
        <BackButton run={run}>{done ? "Result" : "Go on"}</BackButton>
      ) : (
        <Button variant="outline" size="sm" onClick={run.skip} disabled={!started || view.stage === stages - 1} className={cn("w-32", done && "invisible")}>
          <SkipForward /> <span className="phone:hidden">To the result</span>
          <span className="wide:hidden">Result</span>
        </Button>
      )}
    </footer>
  );
}
