"use client";

import { MapSilhouette } from "@/components/charts/map-shape";
import { mapRows, WHO } from "@/lib/analysis/data";
import { inside, mapsOf, NARROW } from "@/lib/analysis/layouts";
import { passes } from "@/lib/analysis/script";
import { mapName, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { at, Legend, type ChartProps } from "./chart-parts";
import { Count } from "./clock";

/** The points of the rounds pile up at their maps: ours above, theirs below. The won ones lie next to the map. */
export function MapsChart({ a, w, h, rem }: ChartProps) {
  const rows = mapRows(a.prep);
  const g = mapsOf(rows, w, inside({ x: 0, y: 0, w, h }, "maps", rem).h, rem);
  return (
    <>
      {rows.map((m, i) => {
        const moment = passes("maps", (i + 0.6) / rows.length);
        return (
          <div key={m.map} className="absolute inset-y-0" style={{ left: i * g.col, width: g.col, ...at(moment) }}>
            <div className="before-light flex flex-col items-center" style={{ top: g.top }}>
              <span className="chart-pop" style={{ width: g.shape, height: g.shape }}>
                <MapSilhouette map={m.map} className="size-full" />
              </span>
              <span className={cn("max-w-full truncate", w < NARROW * rem ? "text-[0.6875rem] font-semibold" : "type-wide text-sm")} style={{ lineHeight: `${g.name}px` }}>
                {mapName(m.map)}
              </span>
            </div>
            {WHO.map((who) => {
              const team = m[who];
              const pile = g.heightOf(team?.rounds_played ?? 0);
              return (
                <div
                  key={who}
                  className={cn("chart-pop absolute inset-x-0 flex items-center gap-1", who === "us" ? "flex-col-reverse" : "flex-col")}
                  style={who === "us" ? { bottom: h - g.top + pile + 0.375 * rem } : { top: g.bottom + pile + 0.375 * rem }}
                >
                  <span className={cn("type-figure tabular px-1.5 py-1.5 text-[clamp(1.125rem,1.7vw,1.625rem)]", m.edge === who && (who === "us" ? "bg-us text-ink" : "bg-them text-ink"))}>
                    {team?.round_win_rate == null ? "–" : <Count to={team.round_win_rate} at={moment} ms={650} show={(v) => pct(v)} />}
                  </span>
                  <span className="text-xs leading-none text-faint">{team ? `${team.maps_won}–${team.maps - team.maps_won}` : "0–0"}</span>
                </div>
              );
            })}
          </div>
        );
      })}
      <Legend a={a} className="absolute bottom-0 left-0 bg-(--ground)">
        <span className="text-faint">Rounds won in percent, maps won and lost. In color: a clear edge.</span>
      </Legend>
    </>
  );
}
