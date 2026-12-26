"use client";

import { Check } from "lucide-react";
import { useRef } from "react";
import { doneText, findingsOf, STAGES, type Analysis } from "@/lib/analysis/data";
import type { Run, RunView } from "@/lib/analysis/run";
import { cn } from "@/lib/utils";
import { useFrame } from "./clock";

/** Every stage of the analysis: finished, running or still to come. A finished one can be shown again. */
export function Checklist({ a, run, view, lengthOf }: { a: Analysis | undefined; run: Run; view: RunView; lengthOf: (stage: number) => number }) {
  const list = useRef<HTMLOListElement>(null);
  useFrame(({ stage, time }) => {
    if (view.looking || view.finished >= STAGES.length) return;
    list.current?.children[stage]?.querySelector<HTMLElement>(".check-way")?.style.setProperty("--stage", Math.min(1, time / lengthOf(stage)).toFixed(4));
  });
  return (
    <nav aria-label="Stages of the analysis" className="analysis-list">
      <ol ref={list}>
        {STAGES.map((s, i) => {
          const state = i < view.finished ? "done" : i === view.finished ? "active" : "next";
          const shown = view.stage === i;
          const words = (
            <>
              <span className="check-mark" aria-hidden>
                {state === "done" && <Check strokeWidth={3.5} />}
              </span>
              <span className="min-w-0">
                <span className="check-title">{s.title}</span>
                <span className="check-note">{state === "done" && a ? doneText(s.key, a) : state === "active" ? s.doing : s.soon}</span>
              </span>
            </>
          );
          return (
            <li key={s.key} data-state={state} data-shown={shown || undefined}>
              {i < STAGES.length - 1 && <i className="check-way" aria-hidden />}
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
export function Findings({ a, finished }: { a: Analysis | undefined; finished: number }) {
  const found = a ? STAGES.slice(0, finished).flatMap((s) => findingsOf(s.key, a).map((f, i) => ({ ...f, key: `${s.key}${i}`, stage: s.title }))) : [];
  return (
    <section aria-label="What was found" className="analysis-found">
      <h2 className="text-sm font-semibold text-muted-foreground">{finished < STAGES.length ? "Found so far" : "What was found"}</h2>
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
