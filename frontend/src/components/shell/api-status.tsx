"use client";

import { localDate, num } from "@/lib/format";
import { useStatus } from "@/lib/queries";
import { tip } from "@/lib/tip";
import { cn } from "@/lib/utils";

const LIGHT = { ok: "bg-good", down: "bg-bad", empty: "bg-warn", pending: "animate-pulse bg-line" } as const;

/** Whether the numbers can be loaded, and which data they come from. In narrow windows only when something is wrong. */
export function ApiStatus() {
  const { data, error, isPending } = useStatus();
  const last = data?.ingest_runs.find((r) => r.status === "ok" || r.status === "partial");
  const state = error ? "down" : isPending ? "pending" : data && data.counts.series > 0 ? "ok" : "empty";
  const label = { down: "API offline", pending: "Connecting", ok: data?.sample_data ? "Sample data" : "Data loaded", empty: "No data loaded" }[state];
  const about = error
    ? error.message
    : data
      ? `${data.sample_data ? "Fictional sample data:" : "Historical match data:"} ${num(data.counts.series)} series, ${num(data.counts.game)} maps, ${num(data.counts.round)} rounds.${last ? ` Loaded on ${localDate(last.finished_at ?? last.started_at)}.` : ""}`
      : "Checking the API";
  return (
    <span className={cn("flex h-7.5 shrink-0 items-center gap-2 pr-2.5 text-xs whitespace-nowrap", (state === "ok" || state === "pending") && "max-[1399px]:hidden")} role="status" tabIndex={0} {...tip(about)}>
      <span aria-hidden className={cn("size-2", LIGHT[state])} />
      {label}
    </span>
  );
}
