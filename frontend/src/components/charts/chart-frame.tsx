"use client";

import { BarChart3, Table2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Chart with a table-view twin (the accessible equivalent). */
export function ChartFrame({ chart, table, legend, className }: { chart: ReactNode; table: ReactNode; legend?: ReactNode; className?: string }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 text-xs text-muted-foreground">{legend}</div>
        <div className="no-print flex shrink-0 gap-0.5" role="radiogroup" aria-label="View">
          {(["chart", "table"] as const).map((v) => {
            const Icon = v === "chart" ? BarChart3 : Table2;
            return (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={view === v}
                aria-label={v === "chart" ? "Chart view" : "Table view"}
                onClick={() => setView(v)}
                className={cn("grid size-7.5 place-items-center", view === v ? "bg-foreground text-ink" : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground")}
              >
                <Icon className="size-4" aria-hidden />
              </button>
            );
          })}
        </div>
      </div>
      {view === "chart" ? chart : table}
    </div>
  );
}

export function LegendItem({ color, label, dashed, line }: { color: string; label: ReactNode; dashed?: boolean; /** A solid line in the chart, not an area. */ line?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      {line ? (
        <span className="inline-block h-0.5 w-4" style={{ background: color }} aria-hidden />
      ) : dashed ? (
        <span className="inline-block w-4 border-t-2 border-dashed" style={{ borderColor: color }} aria-hidden />
      ) : (
        <span className="inline-block size-3" style={{ background: color }} aria-hidden />
      )}
      {label}
    </span>
  );
}

/** Minimal table used as a chart's table view. */
export function MiniTable({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <div className="relative scrollbar-thin max-h-80 overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-background">
          <tr>
            {head.map((h, i) => (
              <th key={i} className={cn("border-b border-line px-2.5 pt-1 pb-2 text-xs font-medium text-muted-foreground", i === 0 ? "text-left" : "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border">
              {r.map((c, j) => (
                <td key={j} className={cn("h-9 px-2.5 py-1", j === 0 ? "text-left" : "tabular text-right")}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
