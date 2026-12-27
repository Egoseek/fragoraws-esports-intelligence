import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * One map as a bar that is split by the rounds each team won. The winner has the full color. `us` on the left is
 * blue, the other team orange.
 */
export function SplitScore({ name, left, right, winner, className }: { name?: ReactNode; left: number | null; right: number | null; /** Who won it. */ winner: "left" | "right" | null; className?: string }) {
  const a = left ?? 0;
  const b = right ?? 0;
  const share = a + b > 0 ? (a / (a + b)) * 100 : 50;
  const part = "flex h-full min-w-7 items-center px-2.5 font-semibold tabular transition-colors duration-300";
  return (
    <div className={cn("grid h-8.5 items-center bg-card text-sm", name !== undefined && "grid-cols-[6.25rem_1fr] gap-2 pl-3.5", className)}>
      {name !== undefined && <span className="truncate">{name}</span>}
      <span data-grow="seam" className="flex h-full">
        <span className={cn(part, winner === "left" ? "bg-us text-ink" : "bg-us-dim")} style={{ width: `${share.toFixed(2)}%` }}>
          {left ?? "–"}
        </span>
        <span className={cn(part, "justify-end", winner === "right" ? "bg-them text-ink" : "bg-them-dim")} style={{ width: `${(100 - share).toFixed(2)}%` }}>
          {right ?? "–"}
        </span>
      </span>
    </div>
  );
}

/** The score of a series between two teams: two blocks that meet in the middle. */
export function SeriesScore({ left, right, scores, winner, className }: { left: ReactNode; right: ReactNode; scores: [number | null, number | null]; winner: "left" | "right" | null; className?: string }) {
  const side = "flex min-w-0 items-center justify-between gap-3 px-3.5";
  return (
    <div data-grow="seam" className={cn("grid h-16 grid-cols-2", className)}>
      <div className={cn(side, winner === "left" ? "bg-us text-ink" : "bg-us-dim")}>
        <span className="type-wide truncate text-lg leading-none">{left}</span>
        <span className="type-figure text-[2.875rem]">{scores[0] ?? "–"}</span>
      </div>
      <div className={cn(side, "flex-row-reverse", winner === "right" ? "bg-them text-ink" : "bg-them-dim")}>
        <span className="type-wide truncate text-right text-lg leading-none">{right}</span>
        <span className="type-figure text-[2.875rem]">{scores[1] ?? "–"}</span>
      </div>
    </div>
  );
}
