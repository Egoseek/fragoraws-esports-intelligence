"use client";

import { api, API_BASE, ApiError, type S } from "./api";
import { useApi } from "./queries";

export type RunBody = S["RunRequest"];
export type RunResult = S["AssistantRunResult"];
export type ReportKind = RunBody["kind"];

export type ToolEvent = {
  id: string;
  name: string;
  label: string;
  status: "running" | "ok" | "error";
  ms?: number;
  error?: string;
  input?: unknown;
};
export type StatusEvent = { message: string; mode?: "claude" | "template"; model?: string | null; scope_text?: string; turn?: number; /** The run is paused, and the AI has finished its step. */ waits?: boolean };
/** What the AI has written so far, several times in a second. `text` is the sentence that it writes now. */
export type Draft = {
  characters: number;
  title: string;
  step: "summary" | "sections" | "review" | "gaps";
  kind: "observation" | "hypothesis" | null;
  text: string;
  sections: { heading: string; findings: number }[];
};

export type RunEvent =
  | { type: "run"; data: { id: string } }
  | { type: "status"; data: StatusEvent }
  | { type: "tool"; data: ToolEvent }
  | { type: "draft"; data: Draft }
  | { type: "report"; data: RunResult }
  | { type: "error"; data: { message: string; retryable: boolean } }
  | { type: "done"; data: Record<string, never> };

export const useAssistantStatus = () => useApi<S["AssistantStatus"]>("/assistant/status", undefined, { staleTime: 30_000 });

/**
 * POST /assistant/run and parse its server-sent events. (EventSource only does GET,
 * and a run is an action, so this reads the fetch body stream instead.)
 */
export async function runAssistant(body: RunBody, onEvent: (e: RunEvent) => void, signal: AbortSignal): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/assistant/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "network", `Cannot reach the API at ${API_BASE}. Is the backend running?`);
  }
  if (!res.ok || !res.body) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const j = await res.json();
      message = typeof j.detail === "string" ? j.detail : Array.isArray(j.detail) ? j.detail.map((d: { msg: string }) => d.msg).join("; ") : message;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, "http_error", message.replace(/^Value error, /, ""));
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value.replace(/\r\n/g, "\n");
    let end: number;
    while ((end = buf.indexOf("\n\n")) >= 0) {
      const chunk = buf.slice(0, end);
      buf = buf.slice(end + 2);
      let event = "message";
      const data: string[] = [];
      for (const line of chunk.split("\n")) {
        if (line.startsWith(":")) continue; // keep-alive comment
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
      }
      if (data.length) onEvent({ type: event, data: JSON.parse(data.join("\n")) } as RunEvent);
    }
  }
}

/** In a pause, the AI finishes the step that it is doing and starts no new one. */
export const pauseRun = (id: string, paused: boolean) => api.post<void>(`/assistant/runs/${id}/pause`, { paused } satisfies S["PauseIn"]);

export const KIND_LABEL: Record<ReportKind, string> = {
  team: "Team report",
  player: "Player report",
  compare: "Matchup",
  question: "Question",
};

export function downloadText(filename: string, text: string, type = "text/markdown") {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function slugify(s: string) {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "report"
  );
}
