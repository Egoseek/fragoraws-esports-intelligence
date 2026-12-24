"use client";

import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { InfoTip } from "./info-tip";

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T, index: number) => ReactNode;
  sort?: (row: T) => number | string | null | undefined;
  align?: "left" | "right" | "center";
  info?: ReactNode;
  className?: string;
  headerClassName?: string;
};

/**
 * Client-sortable table. Null values always sort last. `rowHref` makes rows
 * navigable (click / Enter); the first link inside the row stays the accessible target.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  rowHref,
  defaultSort,
  defaultDir = "desc",
  dense,
  maxHeight,
  className,
  caption,
  highlight,
  onRowHover,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  rowHref?: (row: T) => string | undefined;
  defaultSort?: string;
  defaultDir?: "asc" | "desc";
  dense?: boolean;
  maxHeight?: number;
  className?: string;
  caption?: string;
  highlight?: (row: T) => boolean;
  /** Hover/focus callback (null on leave), e.g. to highlight the row's item in a linked chart. */
  onRowHover?: (row: T | null) => void;
}) {
  const router = useRouter();
  const [sortKey, setSortKey] = useState<string | undefined>(defaultSort);
  const [dir, setDir] = useState<"asc" | "desc">(defaultDir);

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sort) return rows;
    const f = col.sort;
    return [...rows].sort((a, b) => {
      const va = f(a);
      const vb = f(b);
      if (va === null || va === undefined) return vb === null || vb === undefined ? 0 : 1;
      if (vb === null || vb === undefined) return -1;
      const c = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
      return dir === "asc" ? c : -c;
    });
  }, [rows, columns, sortKey, dir]);

  const toggle = (key: string) => {
    if (sortKey === key) setDir(dir === "asc" ? "desc" : "asc");
    else {
      setSortKey(key);
      setDir("desc");
    }
  };

  return (
    <div className={cn("scrollbar-thin relative overflow-auto rounded-lg ring-1 ring-border", className)} style={maxHeight ? { maxHeight } : undefined}>
      <table className="w-full border-collapse text-[13px]">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="sticky top-0 z-10 bg-panel/95 backdrop-blur">
          <tr>
            {columns.map((c) => {
              const active = sortKey === c.key;
              const Icon = active ? (dir === "asc" ? ArrowUp : ArrowDown) : ChevronsUpDown;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : undefined}
                  className={cn(
                    "border-b border-border px-3 py-2 text-[11px] font-semibold tracking-wide whitespace-nowrap text-muted-foreground uppercase",
                    c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "text-left",
                    c.headerClassName,
                  )}
                >
                  <span className={cn("inline-flex items-center gap-1", c.align === "right" && "flex-row-reverse")}>
                    {c.sort ? (
                      <button type="button" onClick={() => toggle(c.key)} className={cn("inline-flex items-center gap-1 uppercase hover:text-foreground", active && "text-foreground")}>
                        {c.header}
                        <Icon className={cn("size-3", !active && "opacity-40")} aria-hidden />
                      </button>
                    ) : (
                      c.header
                    )}
                    {c.info && <InfoTip>{c.info}</InfoTip>}
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, i) => {
            const href = rowHref?.(row);
            return (
              <tr
                key={rowKey(row)}
                onClick={href ? (e) => !(e.target as HTMLElement).closest("a,button") && router.push(href) : undefined}
                onMouseEnter={onRowHover ? () => onRowHover(row) : undefined}
                onMouseLeave={onRowHover ? () => onRowHover(null) : undefined}
                className={cn(
                  "border-b border-border/60 last:border-0",
                  href && "cursor-pointer hover:bg-accent/40",
                  onRowHover && !href && "hover:bg-accent/30",
                  highlight?.(row) && "bg-primary/[0.06]",
                )}
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      dense ? "px-3 py-1.5" : "px-3 py-2.5",
                      "whitespace-nowrap",
                      c.align === "right" ? "tabular text-right" : c.align === "center" ? "text-center" : "text-left",
                      c.className,
                    )}
                  >
                    {c.cell(row, i)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
