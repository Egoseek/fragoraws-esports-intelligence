"use client";

import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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

/** [ref, onScroll, wide, hidden]: `wide` when the table is wider than its box, `hidden` while there are columns to the right. */
function useOverflow() {
  const ref = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  const [hidden, setHidden] = useState(false);
  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setWide(el.scrollWidth > el.clientWidth);
    setHidden(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [update]);
  return [ref, update, wide, hidden] as const;
}

/**
 * Client-sortable table. Null values always sort last. `rowHref` makes rows
 * navigable (click / Enter); the first link inside the row stays the accessible target.
 * When the table is wider than its panel, the first column stays in place and the right
 * edge fades to show that there is more to scroll to.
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
  const [scrollRef, onScroll, wide, moreToTheRight] = useOverflow();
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
    <div className={cn("relative", className)}>
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="relative scrollbar-thin overflow-auto rounded-lg ring-1 ring-border"
        style={maxHeight ? { maxHeight } : undefined}
      >
        {/* The lines belong to the cells, not the rows: a collapsed border is painted under the fixed first column. */}
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className="sticky top-0 z-20 bg-panel">
            <tr>
              {columns.map((c, ci) => {
                const active = sortKey === c.key;
                const Icon = active ? (dir === "asc" ? ArrowUp : ArrowDown) : ChevronsUpDown;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : undefined}
                    className={cn(
                      "border-b border-border py-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase",
                      // Numeric headers may take two lines, so many-column tables stay narrow.
                      dense ? "px-2 first:pl-3 last:pr-3" : "px-3",
                      dense && c.align === "right" ? "leading-tight" : "whitespace-nowrap",
                      ci === 0 && wide && "sticky left-0 z-10 bg-panel",
                      c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "text-left",
                      c.headerClassName,
                    )}
                  >
                    <span className={cn("inline-flex items-center gap-1", c.align === "right" && "flex-row-reverse")}>
                      {c.sort ? (
                        <button type="button" onClick={() => toggle(c.key)} className={cn("inline-flex items-center gap-1 uppercase hover:text-foreground", c.align === "right" && "text-right", active && "text-foreground")}>
                          {c.header}
                          <Icon className={cn("size-3 shrink-0", !active && "opacity-40")} aria-hidden />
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
                    "group/row",
                    href && "cursor-pointer hover:bg-row-hover",
                    onRowHover && !href && "hover:bg-row-hover",
                    highlight?.(row) && "bg-row-mark",
                  )}
                >
                  {columns.map((c, ci) => (
                    <td
                      key={c.key}
                      className={cn(
                        "border-b border-border/60 whitespace-nowrap group-last/row:border-b-0",
                        dense ? "px-2 py-1.5 first:pl-3 last:pr-3" : "px-3 py-2.5",
                        // Opaque, because the other columns scroll underneath it.
                        ci === 0 && wide && "sticky left-0 z-10 bg-card",
                        ci === 0 && wide && (href || onRowHover) && "group-hover/row:bg-inherit",
                        ci === 0 && wide && highlight?.(row) && "bg-inherit",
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
      {moreToTheRight && <div aria-hidden className="pointer-events-none absolute inset-y-px right-px z-20 w-10 rounded-r-lg bg-gradient-to-l from-card to-transparent print:hidden" />}
    </div>
  );
}
