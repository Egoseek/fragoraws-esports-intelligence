import { DASH, pct } from "@/lib/format";
import { cn } from "@/lib/utils";

export type IntervalTone = "good" | "bad" | "neutral";
const TONE: Record<IntervalTone, string> = { good: "bg-good", bad: "bg-bad", neutral: "bg-muted-foreground" };

type Rate = { rate: number | null; low?: number | null; high?: number | null; n: number };

/**
 * One rate as a dot, its 90% interval as a line and the average it is compared with as a tick.
 * The line shows how much the sample allows: when it covers the tick, the gap is not established.
 * Color is only for established differences, so pass a tone only when the API gives a verdict.
 */
export function IntervalBar({
  rate,
  low,
  high,
  league,
  tone = "neutral",
  domain = [0, 1],
  className,
}: {
  rate: number | null;
  low?: number | null;
  high?: number | null;
  league?: number | null;
  tone?: IntervalTone;
  /** Range of the track. Use the same range for bars that are read together. */
  domain?: [number, number];
  className?: string;
}) {
  const at = (v: number) => `${(Math.max(0, Math.min(1, (v - domain[0]) / (domain[1] - domain[0]))) * 100).toFixed(2)}%`;
  const hasInterval = low !== null && low !== undefined && high !== null && high !== undefined;
  return (
    <div className={cn("relative h-4 w-full min-w-16", className)} aria-hidden>
      <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border" />
      {hasInterval && (
        <div className={cn("absolute top-1/2 h-1 -translate-y-1/2 rounded-full opacity-45", TONE[tone])} style={{ left: at(low), right: `calc(100% - ${at(high)})` }} />
      )}
      {league !== null && league !== undefined && <div className="absolute inset-y-0 w-0.5 -translate-x-1/2 rounded-full bg-foreground/75" style={{ left: at(league) }} />}
      {rate !== null && (
        <div className={cn("absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card", TONE[tone])} style={{ left: at(rate) }} />
      )}
    </div>
  );
}

/** A range that fits all bars of one table, rounded to 5 points, so small differences stay visible. */
export function sharedDomain(rates: (Rate & { league?: number | null })[]): [number, number] {
  const values = rates.flatMap((r) => [r.low ?? r.rate, r.high ?? r.rate, r.league]).filter((v): v is number => v !== null && v !== undefined);
  if (!values.length) return [0, 1];
  return [Math.max(0, Math.floor((Math.min(...values) - 0.02) * 20) / 20), Math.min(1, Math.ceil((Math.max(...values) + 0.02) * 20) / 20)];
}

/** "58.5–79.4%" */
export function intervalText(low: number | null | undefined, high: number | null | undefined, digits = 1): string {
  if (low === null || low === undefined || high === null || high === undefined) return DASH;
  return `${(low * 100).toFixed(digits)}–${pct(high, digits)}`;
}

/**
 * A difference between two rates around a zero line, with its 90% interval. Pass it so that
 * "left is better" matches the layout: negative values point to the team on the left.
 */
export function GapBar({ diff, low, high, tone = "neutral", reach = 0.4, className }: { diff: number; low: number; high: number; tone?: IntervalTone; /** The track goes from -reach to +reach. */ reach?: number; className?: string }) {
  const at = (v: number) => `${(Math.max(0, Math.min(1, (v + reach) / (2 * reach))) * 100).toFixed(2)}%`;
  return (
    <div className={cn("relative h-4 w-full min-w-24", className)} aria-hidden>
      <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border" />
      <div className="absolute inset-y-0 left-1/2 w-px bg-foreground/60" />
      <div className={cn("absolute top-1/2 h-1 -translate-y-1/2 rounded-full opacity-45", TONE[tone])} style={{ left: at(low), right: `calc(100% - ${at(high)})` }} />
      <div className={cn("absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card", TONE[tone])} style={{ left: at(diff) }} />
    </div>
  );
}

/** What the marks of an IntervalBar mean; put it once under a group of bars. */
export function IntervalLegend({ league = "average", className }: { league?: string; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground", className)}>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="relative inline-block h-3 w-7">
          <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-muted-foreground opacity-45" />
          <span className="absolute top-1/2 left-1/2 size-2 -translate-1/2 rounded-full bg-muted-foreground" />
        </span>
        Rate and its 90% interval
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="inline-block h-3 w-0.5 rounded-full bg-foreground/75" />
        {league}
      </span>
      <span>Colored only when the interval does not reach the {league}.</span>
    </div>
  );
}
