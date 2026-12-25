"use client";

import { BarChart3, Table2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Chart with a table-view twin (the accessible equivalent). */
export function ChartFrame({ chart, table, legend, className }: { chart: ReactNode; table: ReactNode; legend?: ReactNode; className?: string }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 text-[11px] text-muted-foreground">{legend}</div>
        <div className="flex shrink-0 rounded-md p-0.5 ring-1 ring-border" role="radiogroup" aria-label="View">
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
                className={cn("grid size-6 place-items-center rounded text-muted-foreground hover:text-foreground", view === v && "bg-muted text-foreground")}
              >
                <Icon className="size-3.5" />
              </button>
            );
          })}
        </div>
      </div>
      {view === "chart" ? chart : table}
    </div>
  );
}

export function LegendItem({ color, label, dashed }: { color: string; label: ReactNode; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {dashed ? (
        <span className="inline-block w-4 border-t-[1.5px] border-dashed" style={{ borderColor: color }} aria-hidden />
      ) : (
        <span className="inline-block size-2.5 rounded-[3px]" style={{ background: color }} aria-hidden />
      )}
      {label}
    </span>
  );
}

/** Minimal table used as a chart's table view. */
export function MiniTable({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <div className="relative scrollbar-thin max-h-72 overflow-auto rounded-md ring-1 ring-border">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-panel">
          <tr>
            {head.map((h, i) => (
              <th key={i} className={cn("border-b border-border px-2.5 py-1.5 font-semibold text-muted-foreground", i === 0 ? "text-left" : "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border/50 last:border-0">
              {r.map((c, j) => (
                <td key={j} className={cn("px-2.5 py-1.5", j === 0 ? "text-left" : "tabular text-right")}>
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
