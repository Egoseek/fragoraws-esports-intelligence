"use client";

import { withCode } from "./access";
import { send, type S } from "./api";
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

/** A run of the assistant, and what its reader can do with it. */
export type LiveRun = {
  /** Resolves after the last event. A stop rejects it with an AbortError, everything else that cuts the run off with another one. */
  over: Promise<void>;
  /** In a pause, the AI finishes the step that it is doing and starts no new one. */
  pause: (on: boolean) => void;
  /** Ends the run at once. After its end, this does nothing. */
  stop: () => void;
};

type Listener = {
  onEvent: (e: RunEvent) => void;
  /** A pause, or its end, did not reach the API: this is how the run goes on. */
  onUntold: (paused: boolean) => void;
  /** The access code of the public demo. */
  code?: string;
};

/**
 * Starts a run and passes on its events.
 *
 * The AI costs money, and not every server notices that nobody reads a run any more. So the API is also told what the
 * reader wants, by the name of the run. The name is the first thing that a run sends: when it is stopped even earlier,
 * the connection stays open until then.
 */
export function startRun(body: RunBody, { onEvent, onUntold, code }: Listener): LiveRun {
  const connection = new AbortController();
  const rules = body.mode === "template"; // they are ready at once, so there is nothing to tell them
  let line: Line | undefined;
  let paused = false;
  let stopped = false;
  let finished = false;
  let reject!: (reason: unknown) => void;

  const hangUp = () => {
    if (connection.signal.aborted) return;
    connection.abort();
    line?.stop();
  };
  const over = new Promise<void>((resolve, no) => {
    reject = no;
    readRun(body, code, connection.signal, (e) => {
      if (e.type === "run" && !rules) line = openLine(e.data.id, !!code, onUntold);
      if (stopped) return hangUp();
      if (e.type === "run") line?.pause(paused);
      onEvent(e);
    })
      .then(resolve, (error) => {
        hangUp();
        reject(error);
      })
      .finally(() => {
        finished = true;
        line?.close();
      });
  });
  return {
    over,
    pause: (on) => {
      paused = on;
      line?.pause(on);
    },
    stop: () => {
      if (stopped || finished) return;
      stopped = true;
      reject(new DOMException("The reader has stopped the run.", "AbortError"));
      if (line || rules) hangUp();
    },
  };
}

/**
 * The public demo runs as functions that may not notice a closed page. So the page of a run says every few seconds that
 * it is still open, and a run without these signs ends (backend/app/assistant/gate.py).
 */
const SIGN_EVERY_MS = 10_000;
/** What did not arrive is told again after so many milliseconds. */
const AGAIN_AFTER_MS = 2_000;
/** So many times. Then the page shows again how the run really goes on. */
const TRIES = 3;
/** A stop is worth more patience. */
const STOP_AGAIN_AFTER_MS = [2_000, 5_000, 10_000, 20_000];
const PATIENCE_MS = 10_000;

type Line = ReturnType<typeof openLine>;

/** The line to a run at the API. One thing is told after the other, so nothing old can arrive after something newer. */
function openLine(id: string, signs: boolean, onUntold: Listener["onUntold"]) {
  let wanted = false;
  /** What has arrived at the API. A run begins without a pause. */
  let known = false;
  /** The last try failed, but perhaps only its answer was lost. */
  let unsure = false;
  let failed = 0;
  let busy = false;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function tell() {
    clearTimeout(timer);
    if (busy || closed || (wanted === known && !unsure && !signs)) return;
    busy = true;
    const telling = wanted;
    const arrived = await order(id, "pause", { paused: telling });
    busy = false;
    if (closed) return;
    unsure = !arrived;
    if (arrived) {
      known = telling;
      failed = 0;
      if (wanted !== known) void tell();
      else if (signs) timer = setTimeout(tell, SIGN_EVERY_MS);
      return;
    }
    if (++failed >= TRIES && wanted !== known) {
      wanted = known;
      failed = 0;
      onUntold(known);
      if (!signs) return;
    }
    timer = setTimeout(tell, AGAIN_AFTER_MS);
  }

  function close() {
    closed = true;
    clearTimeout(timer);
  }

  return {
    close,
    /** With signs, the first call also tells that the page is open. */
    pause(on: boolean) {
      wanted = on;
      failed = 0;
      void tell();
    },
    /** The first try leaves at once, because the page may be closing. */
    async stop() {
      close();
      for (const wait of [...STOP_AGAIN_AFTER_MS, 0]) {
        if (await order(id, "stop")) return;
        await new Promise((again) => setTimeout(again, wait));
      }
    },
  };
}

/** Tells a run something. False when it did not arrive, or when that is not sure. */
async function order(id: string, what: "pause" | "stop", body?: S["PauseIn"]): Promise<boolean> {
  try {
    await send(`/assistant/runs/${id}/${what}`, {
      method: "POST",
      keepalive: what === "stop", // it also arrives when the page is closed
      signal: AbortSignal.timeout(PATIENCE_MS),
      ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * POST /assistant/run and parse its server-sent events. (EventSource only does GET,
 * and a run is an action, so this reads the fetch body stream instead.)
 */
async function readRun(body: RunBody, code: string | undefined, signal: AbortSignal, onEvent: (e: RunEvent) => void): Promise<void> {
  const res = await send("/assistant/run", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...withCode(code) },
    body: JSON.stringify(body),
    signal,
  });
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let complete = false;
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf = (buf + value).replace(/\r\n/g, "\n");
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
      if (event === "done") complete = true;
      if (data.length) onEvent({ type: event, data: JSON.parse(data.join("\n")) } as RunEvent);
    }
  }
  if (!complete) throw new Error("Something on the way has cut the run off.");
}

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
