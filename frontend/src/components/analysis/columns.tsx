"use client";

import type { ReactNode } from "react";
import { MapSilhouette } from "@/components/charts/map-shape";
import { columnsOf, inside, namedColumns, NARROW, type Seats } from "@/lib/analysis/layouts";
import { passes } from "@/lib/analysis/script";
import type { Size } from "@/lib/analysis/show";
import { cn } from "@/lib/utils";
import { at, litGround, type Tone } from "./chart-parts";
import { Count } from "./clock";

/** What stands at the end of a pile: a figure, and a small line behind it. */
export type PileEnd = { value: number | null; show: (v: number) => string; note?: string; /** A clear difference: the figure stands on this color. */ lit?: Tone };
export type Column = { key: string; name: string; /** Its shape stands above the name. */ map?: string; up: PileEnd; down?: PileEnd };

/** Points in piles above and below a name. The bright ones lie next to it, so the bright part is the share that was won. */
export function Columns({ w, h, rem, columns, seats, timing = "columns", children }: Size & { columns: readonly Column[]; seats: Seats; timing?: "columns" | "opening"; children: ReactNode }) {
  const room = inside({ x: 0, y: 0, w, h }, "columns", rem);
  const stand = namedColumns(columns.length, columns.some((c) => c.map), room.w, room.h, rem);
  const g = columnsOf(seats, room.w, room.h, stand);
  const small = w < NARROW * rem || g.col < 5 * rem;
  /** A wide letter takes 0.6rem. When the longest name has no place, all names of the chart get normal letters. */
  const wide = Math.max(...columns.map((c) => c.name.length)) * 0.6 * rem <= g.col;
  return (
    <>
      {columns.map(({ key, name, map, up, down }, i) => {
        const moment = passes(timing, (i + 0.6) / columns.length);
        return (
          <div key={key} className="absolute inset-y-0" style={{ left: i * g.col, width: g.col, ...at(moment) }}>
            <div className="before-light flex flex-col items-center" style={{ top: g.top }}>
              {map && (
                <span className="chart-pop" style={{ width: stand.picture, height: stand.picture }}>
                  <MapSilhouette map={map} className="size-full" />
                </span>
              )}
              <span className={cn("max-w-full truncate", small ? "text-[0.6875rem] font-semibold" : wide ? "type-wide text-sm" : "text-sm font-semibold")} style={{ lineHeight: `${stand.name}px` }}>
                {name}
              </span>
            </div>
            {[up, down].map((end, k) => {
              if (!end) return null;
              const pile = g.heightOf(g.piles[i][k ? "down" : "up"]);
              return (
                <div key={k} className={cn("chart-pop absolute inset-x-0 flex items-center gap-1", k ? "flex-col" : "flex-col-reverse")} style={k ? { top: g.bottom + pile + 0.375 * rem } : { bottom: h - g.top + pile + 0.375 * rem }}>
                  <span className={cn("type-figure tabular px-1.5 py-1.5 text-[clamp(1.125rem,1.7vw,1.625rem)]", end.lit && litGround(end.lit))}>{end.value === null ? "–" : <Count to={end.value} at={moment} ms={650} show={end.show} />}</span>
                  {end.note && <span className="text-xs leading-none text-faint">{end.note}</span>}
                </div>
              );
            })}
          </div>
        );
      })}
      {children}
    </>
  );
}
