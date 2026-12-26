import type { CSSProperties, ReactNode } from "react";
import { WHO, type Analysis, type Who } from "@/lib/analysis/data";
import { cn } from "@/lib/utils";

/** What every chart gets: the numbers, and the size of its place in pixels. */
export type ChartProps = { a: Analysis; w: number; h: number; rem: number };

/** The moment (in milliseconds from the start of the stage) at which a part appears. */
export const at = (ms: number): CSSProperties => ({ "--at": `${Math.round(ms)}ms` }) as CSSProperties;

/** Who is who, for charts in which the teams do not have a side of their own. */
export function Legend({ a, children, className }: { a: Analysis; children?: ReactNode; className?: string }) {
  return (
    <p className={cn("flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-muted-foreground", className)}>
      {WHO.map((who) => (
        <span key={who} className="flex items-center gap-1.5">
          <Swatch who={who} />
          {a.prep[who].name}
        </span>
      ))}
      {children}
    </p>
  );
}

export const Swatch = ({ who, className }: { who: Who; className?: string }) => <i className={cn("size-2.5 shrink-0", who === "us" ? "bg-us" : "bg-them", className)} aria-hidden />;
