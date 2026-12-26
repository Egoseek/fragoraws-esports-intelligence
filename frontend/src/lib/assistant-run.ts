import type { Params } from "./api";
import type { Draft, RunEvent, RunResult } from "./assistant";

/** Who writes a report. */
export type Engine = "claude" | "template";

export type Step = { key: string; kind: "status" | "tool"; label: string; status: "info" | "running" | "ok" | "error"; ms?: number; error?: string };
export type Saving = { state: "saving" } | { state: "saved"; id: number } | { state: "failed"; message: string };

/** One run of the assistant together with the choice it was started for. */
export type AssistantRun = {
  id: number;
  /** The choice as page parameters, to bring it back, and as text, to compare it with the current one. */
  choice: Params;
  key: string;
  engine: Engine;
  phase: "running" | "done" | "error" | "cancelled";
  steps: Step[];
  /** What is written so far. */
  draft?: Draft;
  startedAt: number;
  finishedAt?: number;
  result?: RunResult;
  error?: string;
  saving?: Saving;
};

export function finish(r: AssistantRun, phase: "done" | "error" | "cancelled", error?: string): AssistantRun {
  return { ...r, phase, error, finishedAt: Date.now() };
}

export function reduce(r: AssistantRun, e: RunEvent): AssistantRun {
  switch (e.type) {
    case "status": {
      const step: Step = { key: `s${r.steps.length}`, kind: "status", label: e.data.message, status: "info" };
      return { ...r, engine: e.data.mode ?? r.engine, steps: [...r.steps, step] };
    }
    case "tool": {
      const t = e.data;
      const step: Step = { key: t.id, kind: "tool", label: t.label, status: t.status, ms: t.ms, error: t.error };
      const known = r.steps.some((s) => s.key === t.id);
      return { ...r, steps: known ? r.steps.map((s) => (s.key === t.id ? step : s)) : [...r.steps, step] };
    }
    case "draft":
      // The last sentence stays until the next one has its first word.
      return { ...r, draft: e.data.text || !r.draft ? e.data : { ...e.data, step: r.draft.step, kind: r.draft.kind, text: r.draft.text } };
    case "report":
      return { ...finish(r, "done"), result: e.data };
    case "error":
      return finish(r, "error", e.data.message);
    default:
      return r;
  }
}

/** What the run does at the moment, in a few words. A question gets an "answer". */
export function doingNow({ phase, engine, steps, draft }: AssistantRun, word: "report" | "answer"): string {
  if (phase === "done") return `The ${word} is ready`;
  if (phase === "error") return `The ${word} could not be generated`;
  if (phase === "cancelled") return "The run was stopped";
  const [last, before] = [steps.at(-1), steps.findLast((s) => s.kind === "status" && s.label !== "Starting")];
  // While the figures are checked, everything is written.
  if (draft && !before?.label.startsWith("Checking")) return "The AI is writing";
  if (last?.kind === "tool" && last.status === "running") return last.label;
  return before?.label.replace("the report", `the ${word}`) ?? (engine === "claude" ? "The AI is starting" : "The rules are reading the data");
}
