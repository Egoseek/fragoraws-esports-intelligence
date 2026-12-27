"use client";

import { Pause, Play, RotateCcw, Undo2 } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { Run, RunView } from "@/lib/analysis/run";
import { duration } from "@/lib/format";
import { useFrame, useRunView, write } from "./clock";

/**
 * The way through the whole analysis: one part of the bar for each stage. The part of the running stage grows with every
 * piece that is read. When nobody can count the pieces, it only shows that something is going on.
 */
export function ProgressBar({ run, label, begun }: { run: Run; label: string; begun?: boolean }) {
  const { finished, looking, state } = useRunView(run);
  const bar = useRef<HTMLDivElement>(null);
  // Only what is different from the last picture is written.
  const shown = useRef<string[]>([]);
  useFrame(() => {
    for (let i = 0; i < run.stages; i++) {
      // While the reader looks back, the running stage waits. After that it begins anew.
      const part = i < finished ? 1 : i > finished || looking ? 0 : run.part();
      const next = part === undefined ? "" : part.toFixed(4);
      if (shown.current[i] === next) continue;
      shown.current[i] = next;
      const place = bar.current?.children[i] as HTMLElement | undefined;
      place?.toggleAttribute("data-working", !next);
      place?.style.setProperty("--p", next || "0");
    }
  });
  return (
    <div ref={bar} className="analysis-bar" data-state={state} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={run.stages} aria-valuenow={finished} aria-valuetext={stageText(run, finished, begun)}>
      {Array.from({ length: run.stages }, (_, i) => (
        <span key={i}>
          <i />
        </span>
      ))}
    </div>
  );
}

const stageText = (run: Run, finished: number, begun = true) => (!begun ? `${run.stages} stages` : finished < run.stages ? `Stage ${finished + 1} of ${run.stages}` : "Finished");

export function PauseButton({ paused, onPause, disabled }: { paused: boolean; onPause: (paused: boolean) => void; disabled: boolean }) {
  return (
    <Button variant="outline" size="sm" onClick={() => onPause(!paused)} disabled={disabled} className="w-24">
      {paused ? <Play /> : <Pause />} {paused ? "Go on" : "Pause"}
    </Button>
  );
}

/** Back from an earlier stage. */
export function BackButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick} className="w-24">
      <Undo2 /> {children}
    </Button>
  );
}

/** How long it takes already. `seconds` is asked before every picture. */
export function Elapsed({ seconds }: { seconds: () => number }) {
  const text = useRef<HTMLSpanElement>(null);
  useFrame(() => {
    const s = seconds();
    write(text.current, s > 0 ? duration(Math.max(1, Math.round(s))) : "0:00");
  });
  return <span ref={text} className="run-time type-figure tabular w-13 text-right text-2xl" aria-hidden />;
}

/** The bar below an analysis that ends with a result. */
export function Progress({ run, view, begun, started, children }: { run: Run; view: RunView; /** The reader has started it. */ begun: boolean; /** The numbers are there. */ started: boolean; /** What can be done with the result. */ children: ReactNode }) {
  const done = view.finished >= run.stages;
  return (
    <footer className="analysis-foot">
      {view.looking ? (
        <BackButton onClick={run.goOn}>{done ? "Result" : "Go on"}</BackButton>
      ) : done ? (
        <Button variant="outline" size="sm" onClick={run.restart} disabled={run.calm} className="w-24">
          <RotateCcw /> Again
        </Button>
      ) : (
        <PauseButton paused={view.state === "paused"} onPause={run.pause} disabled={!started || view.state === "hold"} />
      )}
      {!run.calm && <Elapsed seconds={() => run.spent() / 1000} />}
      <ProgressBar run={run} label="Progress of the analysis" begun={begun} />
      <span className="tabular text-sm whitespace-nowrap text-muted-foreground" aria-hidden>
        {stageText(run, view.finished, begun)}
      </span>
      {done && !view.looking && children}
    </footer>
  );
}
