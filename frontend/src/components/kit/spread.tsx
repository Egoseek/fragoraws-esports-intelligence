import type { ReactNode } from "react";
import { pct, points } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Rate } from "./figure";
import { InfoTip } from "./info-tip";
import { GapBar, type BarTone } from "./interval";

export type SpreadRow = {
  key: string;
  label: string;
  /** What the metric means, behind an "i". */
  info?: ReactNode;
  rate: number | null;
  low: number | null | undefined;
  high: number | null | undefined;
  average: number | null;
  /** The figure, when it is not a rate. */
  display?: ReactNode;
  averageDisplay?: ReactNode;
  gapDisplay?: ReactNode;
  count: ReactNode;
  /** A clear difference. The row is bigger and gets its color. */
  lit?: boolean;
  verdict?: ReactNode;
  tip?: string;
};

/** "+6.7": a difference in points with its sign. */
export function signedPoints(v: number | null | undefined): string {
  if (v === null || v === undefined) return points(v);
  const s = points(Math.abs(v));
  return s === "0.0" ? s : `${v > 0 ? "+" : "−"}${s}`;
}

/**
 * Metrics against the average: the seam is the average, and more is always to the right. A filled box stays clear of
 * the line, a hollow one touches it.
 *
 * Values with different units can stand together as shares of their average: `rate` is value ÷ average, `average` is 1,
 * and `display`, `averageDisplay` and `gapDisplay` show the real numbers.
 */
export function Spread({
  rows,
  name,
  average,
  tone = "us",
  counts = "Rounds",
  gap: gapName = "Points",
  verb = "better",
  band,
  className,
}: {
  rows: SpreadRow[];
  /** Who the rows are about. */
  name: string;
  /** The name of the average: "VCT average". */
  average: string;
  tone?: BarTone;
  counts?: string;
  /** The heading of the differences. */
  gap?: string;
  /** What a side of the line says: "Cloud9 better". Measures of style are only "higher". */
  verb?: string;
  /** Differences smaller than this never count. */
  band?: number;
  className?: string;
}) {
  const reach = Math.max(0.05, (band ?? 0) * 1.6, ...rows.flatMap((r) => (r.average === null ? [] : [r.low ?? r.rate, r.high ?? r.rate].map((v) => (v === null || v === undefined ? 0 : Math.abs(v - r.average!)))))) * 1.14;
  return (
    <div className={className}>
      <div className="spread-head">
        <span>Metric</span>
        <span>{name}</span>
        <span>
          <span>
            {average} {verb}
          </span>
          <span>
            {name} {verb}
          </span>
        </span>
        <span>{counts}</span>
        <span>Average</span>
        <span>{gapName}</span>
        <span>Verdict</span>
      </div>
      <ul className="spread">
        {rows.map((r) => {
          const gap = r.rate === null || r.average === null ? null : r.rate - r.average;
          return (
            <li key={r.key} className="spread-row" data-lit={r.lit ? "" : undefined}>
              <h3>
                {r.label}
                {r.info && <InfoTip label={`What ${r.label} means`}>{r.info}</InfoTip>}
              </h3>
              <span className="spread-figure type-figure">{r.display ?? <Rate value={r.rate} />}</span>
              {gap !== null && r.average !== null ? (
                <GapBar
                  diff={gap}
                  low={(r.low ?? r.rate!) - r.average}
                  high={(r.high ?? r.rate!) - r.average}
                  reach={reach}
                  band={band}
                  tone={tone}
                  lit={r.lit}
                  line={false}
                  label={r.tip}
                  className="spread-bar phone:before:absolute phone:before:z-1 phone:before:-inset-y-1 phone:before:left-1/2 phone:before:w-0.5 phone:before:bg-foreground"
                />
              ) : (
                <span className="spread-bar" />
              )}
              <span data-phone="">{r.count}</span>
              <span data-phone="Average">{r.averageDisplay ?? pct(r.average, 1)}</span>
              <span data-phone={gapName} className={cn(r.lit && "font-semibold text-foreground")}>
                {r.gapDisplay ?? signedPoints(gap)}
              </span>
              <span>{r.verdict ?? <span className="text-faint">Not clear</span>}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
