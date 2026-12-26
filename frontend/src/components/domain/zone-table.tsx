"use client";

import { useState, type ReactNode } from "react";
import { DataTable, type Column } from "@/components/kit/data-table";
import { cn } from "@/lib/utils";

/** Rows at first, about as high as the drawing next to them. */
const SHOWN = 13;

/** The zone that a drawing shows: the one under the pointer, otherwise the marked one. Share it between <MapPlot> and <ZoneTable>. */
export function useZoneMark(rows: readonly { zone: string }[]) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [marked, setMarked] = useState<string | null>(null);
  // A marked zone can leave the list when the filters change. Then the drawing must not keep it.
  const zone = rows.find((r) => r.zone === (hovered ?? marked))?.zone ?? null;
  return { zone, marked, hover: setHovered, toggle: (z: string) => setMarked(z === marked ? null : z) };
}

/** The zones of a map next to its drawing. Pointing at a row shows the zone there, a click on its name keeps it marked. */
export function ZoneTable<T extends { zone: string }>({
  rows,
  columns,
  mark,
  caption,
  defaultSort,
  sub,
  info,
}: {
  rows: T[];
  columns: Column<T>[];
  mark: ReturnType<typeof useZoneMark>;
  caption: string;
  defaultSort: string;
  /** A second line under the name of the zone, and what it means. */
  sub?: (row: T) => ReactNode;
  info?: ReactNode;
}) {
  return (
    <DataTable
      dense
      limit={SHOWN}
      unit="zones"
      caption={caption}
      rows={rows}
      rowKey={(r) => r.zone}
      defaultSort={defaultSort}
      onRowHover={(r) => mark.hover(r?.zone ?? null)}
      highlight={(r) => r.zone === mark.zone}
      mark="chosen"
      columns={[
        {
          key: "zone",
          header: "Zone",
          info,
          sort: (r) => r.zone,
          cell: (r) => {
            const second = sub?.(r);
            return (
              <>
                <button
                  type="button"
                  aria-pressed={r.zone === mark.marked}
                  onClick={() => mark.toggle(r.zone)}
                  onFocus={() => mark.hover(r.zone)}
                  onBlur={() => mark.hover(null)}
                  className={cn("font-semibold underline-offset-3 hover:underline", second ? "leading-tight" : "min-h-7", r.zone === mark.marked && "underline")}
                >
                  {r.zone}
                </button>
                {second && <span className="block text-xs leading-tight whitespace-normal text-muted-foreground">{second}</span>}
              </>
            );
          },
        },
        ...columns,
      ]}
    />
  );
}
