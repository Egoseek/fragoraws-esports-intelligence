"use client";

import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { takeOff } from "@/lib/flight";
import { num } from "@/lib/format";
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

/** The text of the outer columns stands on the edges of the page. */
const EDGES = "first:pl-0 last:pr-0";

/** [ref, onScroll, wide, hidden]: `wide` when the table is wider than its box (undefined until it is measured), `hidden` while there are columns to the right. */
function useOverflow() {
  const ref = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState<boolean>();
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
 * Client-sortable table on the page background: thin lines between the rows, no box. Null values always sort last.
 * `rowHref` makes rows navigable (click); the first link inside the row stays the accessible target. When the table
 * is wider than its place, the first column stays and the right edge fades to show that there is more to scroll to.
 * Otherwise the header stays under the strip of the page while the rows scroll. A long list starts with its first
 * `limit` rows in the chosen order, and a button below it shows the rest.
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
  limit,
  unit = "rows",
  className,
  caption,
  highlight,
  mark = "ours",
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
  limit?: number;
  /** What the rows are, for the button: "Show all 152 teams". */
  unit?: string;
  className?: string;
  caption?: string;
  highlight?: (row: T) => boolean;
  /** What a highlighted row means: one of our teams (blue), or the row that was chosen. */
  mark?: "ours" | "chosen";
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

  const [open, setOpen] = useState(false);
  // A few more rows than the limit are not worth a button.
  const cut = limit !== undefined && !open && sorted.length > limit * 1.2;
  const shown = cut ? sorted.slice(0, limit) : sorted;

  const toggle = (key: string) => {
    if (sortKey === key) setDir(dir === "asc" ? "desc" : "asc");
    else {
      setSortKey(key);
      setDir("desc");
    }
  };

  return (
    // On paper a short table stays in one piece, and a long one starts where a few rows fit below its head.
    <div className={cn("relative isolate", shown.length <= 8 ? "print:break-inside-avoid" : "long-table", className)}>
      <div
        ref={scrollRef}
        onScroll={onScroll}
        // Before it is measured, a wide table must not stick out: a phone would zoom out, and break off the opening of the page.
        className={cn("relative", wide || maxHeight ? "scrollbar-thin overflow-auto" : wide === undefined && "overflow-x-clip")}
        style={maxHeight ? { maxHeight } : undefined}
      >
        {/* The lines belong to the cells, not the rows: a collapsed border is painted under the fixed first column. */}
        <table className="w-full border-separate border-spacing-0 text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className={cn("sticky z-20 bg-background", wide || maxHeight ? "top-0" : "top-[calc(var(--bug)+var(--desk))]")}>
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
                      "border-b border-line pt-1 pb-2 align-bottom text-xs font-medium text-muted-foreground",
                      // Numeric headers may take two lines, so many-column tables stay narrow.
                      dense ? "px-2" : "px-2.5",
                      EDGES,
                      dense && c.align === "right" ? "leading-tight" : "whitespace-nowrap",
                      ci === 0 && wide && "sticky left-0 z-10 bg-background",
                      c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "text-left",
                      c.headerClassName,
                    )}
                  >
                    <span className={cn("flex min-h-5 items-center gap-1", c.align === "right" ? "flex-row-reverse" : c.align === "center" && "justify-center")}>
                      {c.sort ? (
                        <button type="button" onClick={() => toggle(c.key)} className={cn("inline-flex items-center gap-1 hover:text-foreground focus-visible:-outline-offset-2", c.align === "right" && "text-right", active && "font-semibold text-foreground")}>
                          {c.header}
                          <Icon className={cn("size-3 shrink-0", !active && "opacity-45")} aria-hidden />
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
            {shown.map((row, i) => {
              const href = rowHref?.(row);
              const open = (e: MouseEvent<HTMLElement>) => {
                if (!href || (e.target as HTMLElement).closest("a,button")) return;
                takeOff(e.currentTarget.querySelector("[data-fly]"));
                router.push(href);
              };
              return (
                <tr
                  key={rowKey(row)}
                  data-href={href}
                  onClick={href ? open : undefined}
                  onMouseEnter={onRowHover ? () => onRowHover(row) : undefined}
                  onMouseLeave={onRowHover ? () => onRowHover(null) : undefined}
                  className={cn(
                    "group/row",
                    href && "cursor-pointer",
                    highlight?.(row) ? (mark === "ours" ? "bg-row-mark [--band:var(--row-mark)]" : "bg-accent [--band:var(--accent)]") : (href || onRowHover) && "hover:bg-muted hover:[--band:var(--muted)]",
                  )}
                >
                  {columns.map((c, ci) => (
                    <td
                      key={c.key}
                      className={cn(
                        "border-b border-border whitespace-nowrap",
                        dense ? "h-10 px-2 py-1" : "h-12 px-2.5 py-1.5",
                        EDGES,
                        !wide && !maxHeight && [ci === 0 && "band-start", ci === columns.length - 1 && "band-end"],
                        // Opaque, because the other columns scroll underneath it.
                        ci === 0 && wide && "sticky left-0 z-10 bg-background",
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
      {moreToTheRight && <div aria-hidden className={cn("pointer-events-none absolute top-0 right-0 z-20 w-12 bg-gradient-to-l from-background to-transparent print:hidden", cut ? "bottom-14" : "bottom-0")} />}
      {cut && (
        <button type="button" onClick={() => setOpen(true)} className="no-print mt-3 flex h-11 w-full items-center justify-center bg-card text-sm font-semibold hover:bg-accent">
          Show all {num(sorted.length)} {unit}
        </button>
      )}
    </div>
  );
}
