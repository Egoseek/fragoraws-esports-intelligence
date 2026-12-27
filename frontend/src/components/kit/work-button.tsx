"use client";

import { CircleAlert } from "lucide-react";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** It draws itself when something is done. */
export function CheckMark() {
  return (
    <svg viewBox="0 0 24 24" className="work-check" aria-hidden>
      <path d="M4 12.5L9.5 18L20 7" pathLength={1} />
    </svg>
  );
}

/**
 * A button that works for a moment and then says that it is done. Its words take turns in the same place, so it never
 * changes its size. The look is in src/app/work.css.
 */
export function WorkButton({
  icon,
  done,
  failed = "Failed",
  work,
  children,
  className,
  ...props
}: Omit<ComponentProps<"button">, "onClick"> & {
  icon: ReactNode;
  /** What it says when it has worked. Without it, the button is simply ready again. */
  done?: string;
  failed?: string;
  /** What it does. The button says "failed" when this throws. */
  work: (button: HTMLButtonElement) => Promise<unknown>;
}) {
  const [state, setState] = useState<"ready" | "busy" | "done" | "failed">("ready");
  useEffect(() => {
    if (state !== "done" && state !== "failed") return;
    const timer = window.setTimeout(() => setState("ready"), 2400);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function press(button: HTMLButtonElement) {
    setState("busy");
    try {
      await work(button);
      setState(done ? "done" : "ready");
    } catch {
      setState("failed");
    }
  }

  const word = state === "done" || state === "failed" ? state : "ready";
  const words = { ready: children, done, failed };
  return (
    <>
      <button type="button" {...props} className={cn("work", className)} data-state={state} aria-busy={state === "busy"} onClick={(e) => state !== "busy" && void press(e.currentTarget)}>
        <span className="work-sign" aria-hidden>
          {icon}
          <CheckMark />
          <CircleAlert className="work-alert" />
        </span>
        <span className="work-words">
          {(["ready", "done", "failed"] as const).map((w) => (
            <span key={w} data-on={w === word} aria-hidden={w !== word}>
              {words[w]}
            </span>
          ))}
        </span>
      </button>
      <span role="status" className="sr-only">
        {word !== "ready" && words[word]}
      </span>
    </>
  );
}
