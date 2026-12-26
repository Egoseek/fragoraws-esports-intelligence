"use client";

import { Check } from "lucide-react";
import { useRef } from "react";
import type { Run, RunView } from "@/lib/analysis/run";
import { say, type Plan } from "@/lib/analysis/show";
import { cn } from "@/lib/utils";
import { useFrame } from "./clock";

/** Every stage of the analysis: finished, running or still to come. A finished one can be shown again. */
export function Checklist<D>({ plan: { stages }, a, run, view, begun }: { plan: Plan<D>; a: D | undefined; run: Run; view: RunView; /** Before it begins, every stage is still to come. */ begun: boolean }) {
  const list = useRef<HTMLOListElement>(null);
  useFrame(({ stage }) => {
    if (view.looking || view.finished >= stages.length) return;
    list.current?.children[stage]?.querySelector<HTMLElement>(".check-way")?.style.setProperty("--stage", run.progress().stages[stage].toFixed(4));
  });
  return (
    <nav aria-label="Stages of the analysis" className="analysis-list">
      <ol ref={list}>
        {stages.map((s, i) => {
          const state = i < view.finished ? "done" : begun && i === view.finished ? "active" : "next";
          const shown = begun && view.stage === i;
          const words = (
            <>
              <span className="check-mark" aria-hidden>
                {state === "done" && <Check strokeWidth={3.5} />}
              </span>
              <span className="min-w-0">
                <span className="check-title">{s.title}</span>
                <span className="check-note">{state === "next" || a === undefined ? s.soon : say(state === "done" ? s.done : s.doing, a)}</span>
              </span>
            </>
          );
          return (
            <li key={s.key} data-state={state} data-shown={shown || undefined}>
              {i < stages.length - 1 && <i className="check-way" aria-hidden />}
              {state === "next" ? (
                <div className="check-row">{words}</div>
              ) : (
                <button type="button" className="check-row" aria-current={shown ? "step" : undefined} onClick={() => (state === "active" ? run.goOn() : run.look(i))} disabled={state === "active" && !view.looking}>
                  {words}
                  <span className="sr-only">{state === "done" ? ", finished. Show it again" : ", running"}</span>
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** What the finished stages have found, the newest first. */
export function Findings<D>({ plan: { stages }, a, finished }: { plan: Plan<D>; a: D | undefined; finished: number }) {
  const found = a === undefined ? [] : stages.slice(0, finished).flatMap((s) => (s.found?.(a) ?? []).map((f, i) => ({ ...f, key: `${s.key}${i}`, stage: s.title })));
  return (
    <section aria-label="What was found" className="analysis-found">
      <h2 className="text-sm font-semibold text-muted-foreground">{finished < stages.length ? "Found so far" : "What was found"}</h2>
      {found.length === 0 && <p className="mt-3 text-sm text-pretty text-faint">Each finished stage writes its result here.</p>}
      <ul className="no-scrollbar">
        {found.reverse().map((f) => (
          <li key={f.key} data-who={f.who}>
            <span className="block text-xs text-faint">{f.stage}</span>
            <span className={cn("block text-sm leading-snug text-pretty", !f.who && "text-muted-foreground")}>{f.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
