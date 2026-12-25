"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { localDate, num } from "@/lib/format";
import { useStatus } from "@/lib/queries";
import { cn } from "@/lib/utils";

/** Small connection + data-freshness indicator. */
export function ApiStatus() {
  const { data, error, isPending } = useStatus();
  const last = data?.ingest_runs.find((r) => r.status === "ok" || r.status === "partial");
  const state = error ? "down" : isPending ? "pending" : data && data.counts.series > 0 ? "ok" : "empty";
  const label = { down: "API offline", pending: "Connecting", ok: data?.sample_data ? "Sample data" : "Data loaded", empty: "No data loaded" }[state];
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex h-8 items-center gap-2 rounded-lg px-2.5 text-xs text-muted-foreground ring-1 ring-border" role="status">
          <span
            aria-hidden
            className={cn(
              "size-2 rounded-full",
              state === "ok" && "bg-good shadow-[0_0_8px] shadow-good/60",
              state === "down" && "bg-bad",
              state === "empty" && "bg-warn",
              state === "pending" && "animate-pulse bg-muted-foreground",
            )}
          />
          <span className="sr-only sm:not-sr-only">{label}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">
        {error ? (
          error.message
        ) : data ? (
          <span>
            {data.sample_data ? "Fictional sample data:" : "Historical match data:"} {num(data.counts.series)} series · {num(data.counts.game)} maps · {num(data.counts.round)} rounds.
            {last ? ` Loaded on ${localDate(last.finished_at ?? last.started_at)}.` : ""}
          </span>
        ) : (
          "Checking the API…"
        )}
      </TooltipContent>
    </Tooltip>
  );
}
