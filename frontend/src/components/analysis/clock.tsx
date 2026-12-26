"use client";

import { createContext, use, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import type { Frame, Run, RunView } from "@/lib/analysis/run";
import { cn } from "@/lib/utils";

const RunContext = createContext<Run | null>(null);
export const RunProvider = RunContext.Provider;

export const useRunView = (run: Run): RunView => useSyncExternalStore(run.subscribe, run.get, run.get);

/** The start of a stage to which a chart belongs. A chart that is on its way out does not follow the next stage. */
const VisitContext = createContext<number | null>(null);
export const VisitProvider = VisitContext.Provider;

/** Calls `draw` before every picture. Numbers and lines are written straight to the page: a new React tree for each picture would be too slow. */
export function useFrame(draw: (f: Frame) => void) {
  const run = use(RunContext);
  const visit = use(VisitContext);
  const onFrame = useEffectEvent((f: Frame) => {
    if (visit === null || run?.get().visit === visit) draw(f);
  });
  useEffect(() => run?.onFrame((f) => onFrame(f)), [run]);
}

/** How many of these moments of the stage are over. */
export function useMoments(moments: readonly number[]): number {
  const [passed, setPassed] = useState(0);
  useFrame(({ time }) => setPassed(moments.filter((m) => time >= m).length));
  return passed;
}

const softly = (p: number) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 3;

/** Keeps the place of a number that is not there yet. */
const EMPTY = "\u00a0";

/** A number that runs to its value, from the moment `at` on. Before that its place is empty, also on a computer that is too slow for the clock. */
export function Count({ to, from = 0, at = 0, ms = 800, show, className }: { to: number; from?: number; at?: number; ms?: number; show: (v: number) => string; className?: string }) {
  return <Live className={cn("tabular", className)} text={(time) => (time < at ? EMPTY : show(from + (to - from) * softly((time - at) / ms)))} />;
}

/** Changes a text. Only the letters: a new piece of text would make the browser check its styles again, for every picture. */
export function write(place: HTMLElement | null, text: string) {
  if (!place) return;
  if (place.firstChild instanceof Text) {
    if (place.firstChild.data !== text) place.firstChild.data = text;
  } else place.textContent = text;
}

/** A text that is written anew for every picture. */
export function Live({ text, className }: { text: (time: number) => string; className?: string }) {
  const place = useRef<HTMLSpanElement>(null);
  useFrame(({ time }) => write(place.current, text(time)));
  return <span ref={place} className={className} />;
}
