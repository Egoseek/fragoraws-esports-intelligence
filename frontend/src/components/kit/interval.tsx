import type { CSSProperties } from "react";
import { DASH, pct } from "@/lib/format";
import { markTip } from "@/lib/tip";
import { cn } from "@/lib/utils";

/**
 * Marks for rates and differences, with one rule for all of them. A bar always ends at its rate, a thin line over its
 * end is the 90% interval, and the white line is the average. Full color means that the data shows a clear difference
 * (`lit`), otherwise the mark stays dim or hollow. A dashed outline means too few rounds.
 */
export type BarTone = "us" | "them" | "average" | "attack" | "defense" | "plain";

/** [dim, lit] */
const COLOR: Record<BarTone, [string, string]> = {
  us: ["var(--us-dim)", "var(--us)"],
  them: ["var(--them-dim)", "var(--them)"],
  average: ["var(--mid)", "var(--mid)"],
  attack: ["var(--attack-dim)", "var(--attack)"],
  defense: ["var(--defense-dim)", "var(--defense)"],
  plain: ["var(--shape)", "#aab0ba"],
};

const has = (v: number | null | undefined): v is number => v !== null && v !== undefined && !Number.isNaN(v);

/**
 * One rate as a bar, with its 90% interval as a thin line over the end of the bar.
 * `from="right"` lets it grow to the left, for the left side of a pair that meets at the seam.
 */
export function RateBar({
  rate,
  low,
  high,
  average,
  recent,
  tone = "plain",
  lit,
  few,
  from = "left",
  domain = [0, 1],
  label,
  className,
}: {
  rate: number | null | undefined;
  low?: number | null;
  high?: number | null;
  /** What the rate is compared with, as a white line. */
  average?: number | null;
  /** The same rate in the latest maps, as a thin line under the bar. */
  recent?: number | null;
  tone?: BarTone;
  lit?: boolean;
  /** Too few rounds to trust it: only a dashed outline. */
  few?: boolean;
  from?: "left" | "right";
  /** Range of the track. Use the same range for bars that are read together. */
  domain?: [number, number];
  /** Everything that the bar shows, in words: the tooltip, and the text for screen readers. */
  label?: string;
  className?: string;
}) {
  const at = (v: number) => Math.max(0, Math.min(100, ((v - domain[0]) / (domain[1] - domain[0])) * 100));
  const to = (v: number) => `${at(v).toFixed(2)}%`;
  const [dim, full] = COLOR[tone];
  const color = lit ? full : dim;
  const away = from === "right" ? "left" : "right";
  /** One end of the interval: dark on the bar, light beyond it. */
  const reach = (a: number, b: number, end: "start" | "end") =>
    b > a && <i className={cn("whisker", end === "start" ? "border-s-2 text-ink" : "border-e-2 text-foreground")} style={{ insetInlineStart: to(a), width: `${(at(b) - at(a)).toFixed(2)}%` }} />;
  return (
    <div dir={from === "right" ? "rtl" : "ltr"} className={cn("relative h-4 min-w-12 bg-card", className)} {...(label ? markTip(label) : { "aria-hidden": true })}>
      {has(rate) && (
        <>
          <i data-grow={away} className={cn("absolute inset-y-0 start-0", few && "sketched")} style={{ width: to(rate), ...(few ? { "--sketch": full } : { background: color }) } as CSSProperties} />
          {!few && has(low) && reach(Math.max(low, domain[0]), rate, "start")}
          {!few && has(high) && reach(rate, Math.min(high, domain[1]), "end")}
        </>
      )}
      {has(recent) && <i data-grow={away} className="absolute start-0 top-[calc(100%+3px)] h-1" style={{ width: to(recent), background: color }} />}
      {has(average) && <i className="absolute -inset-y-1 w-0.5 bg-foreground" style={{ insetInlineStart: `calc(${to(average)} - 1px)` }} />}
    </div>
  );
}

/** "58.5–79.4%" */
export function intervalText(low: number | null | undefined, high: number | null | undefined, digits = 1): string {
  if (!has(low) || !has(high)) return DASH;
  return `${(low * 100).toFixed(digits)}–${pct(high, digits)}`;
}

/**
 * A difference around the white zero line, drawn as its 90% interval with a mark at the measured value. Filled: it stays
 * clear of the line. Hollow: it touches the line, or something else speaks against it, so the difference is not clear.
 */
export function GapBar({
  diff,
  low,
  high,
  tone = "plain",
  lit,
  reach = 0.4,
  band,
  line = true,
  label,
  className,
}: {
  diff: number;
  low: number;
  high: number;
  /** Whose color it gets when it is lit. */
  tone?: BarTone;
  lit?: boolean;
  /** The track goes from -reach to +reach. Use the same one for bars that are read together. */
  reach?: number;
  /** Differences smaller than this do not count, whatever their interval says: a quiet band around the zero line. */
  band?: number;
  /** Its own zero line. Leave it out when one line runs through all rows. */
  line?: boolean;
  label?: string;
  className?: string;
}) {
  const at = (v: number) => Math.max(0, Math.min(100, ((v + reach) / (2 * reach)) * 100));
  return (
    <div data-grow="seam" className={cn("relative h-4.5 min-w-20", className)} {...(label ? markTip(label) : { "aria-hidden": true })}>
      {band && <i className="absolute -inset-y-2.5 bg-card" style={{ left: `${at(-band).toFixed(2)}%`, width: `${(at(band) - at(-band)).toFixed(2)}%` }} />}
      <i className={cn("absolute inset-y-0", !lit && "border-[1.5px] border-hollow")} style={{ left: `${at(low).toFixed(2)}%`, width: `${(at(high) - at(low)).toFixed(2)}%`, ...(lit ? { background: COLOR[tone][1] } : {}) }} />
      {line && <i className="absolute -inset-y-1 left-1/2 w-0.5 -translate-x-1/2 bg-foreground" />}
      <i className={cn("absolute inset-y-0 w-1 -translate-x-1/2", lit ? "bg-foreground" : "bg-muted-foreground")} style={{ left: `${at(diff).toFixed(2)}%` }} />
    </div>
  );
}

/** What the marks of the bars mean. Put it once above a group of them. */
export function BarLegend({ average = "average", recent, tone = "us", className }: { /** The name of the white line, or null. */ average?: string | null; recent?: string; tone?: BarTone; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted-foreground print:break-after-avoid", className)}>
      <span className="inline-flex items-center gap-2.5">
        <RateBar rate={0.62} low={0.5} high={0.76} tone={tone} lit className="h-3.5 w-20" />
        Rate, with its 90% interval
      </span>
      {average && (
        <span className="inline-flex items-center gap-2.5">
          <RateBar rate={null} average={0.5} className="h-3.5 w-6 min-w-6" />
          {average}
        </span>
      )}
      {recent && (
        <span className="inline-flex items-center gap-2.5">
          <i className="h-1 w-9" style={{ background: COLOR[tone][0] }} aria-hidden />
          {recent}
        </span>
      )}
    </div>
  );
}

/** N of M as squares, for example in how many of the last ten series a map was played. */
export function Pips({ n, of, label, className }: { n: number; of: number; label?: string; className?: string }) {
  return (
    <span className={cn("flex min-w-0 gap-[3px]", className)} {...(label ? markTip(label) : { "aria-hidden": true })}>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={cn("h-2.5 min-w-1 flex-1", i < n ? "bg-mid" : "bg-accent")} />
      ))}
    </span>
  );
}
