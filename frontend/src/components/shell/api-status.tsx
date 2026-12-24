"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { date, num } from "@/lib/format";
import { useStatus } from "@/lib/queries";
import { cn } from "@/lib/utils";

/** Small connection + data-freshness indicator. */
export function ApiStatus() {
  const { data, error, isPending } = useStatus();
  const last = data?.ingest_runs.find((r) => r.status === "ok");
  const state = error ? "down" : isPending ? "pending" : data && data.counts.series > 0 ? "ok" : "empty";
  const label = { down: "API offline", pending: "Connecting", ok: "Live data", empty: "No data ingested" }[state];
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
          {label}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">
        {error ? (
          error.message
        ) : data ? (
          <span>
            {num(data.counts.series)} series · {num(data.counts.games)} maps · {num(data.counts.rounds)} rounds.
            {last ? ` Last ingest ${date(last.finished_at ?? last.started_at)}.` : " No completed ingest yet."}
          </span>
        ) : (
          "Checking the API…"
        )}
      </TooltipContent>
    </Tooltip>
  );
}
