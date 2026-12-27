"use client";

import type { ReactNode } from "react";
import type { Work } from "@/lib/analysis/run";
import { passes, scanned, SCANS } from "@/lib/analysis/script";
import { cn } from "@/lib/utils";
import { at, type Tone } from "./chart-parts";
import { Count, useMoments } from "./clock";

export type Row = { key: string; name: string; tone: Tone; /** One value for each measure. */ values: readonly (number | null)[] };
export type Measure = { label: string; show: (v: number) => string };

const STARTS = SCANS.players.map((_, i) => passes("players", 0, i));
/** How long a stage with so many measures takes. */
export const rankingMs = (measures: number) => (measures < STARTS.length ? STARTS[measures] : 5000);

/** Every name is read once for each measure, the best one first, as the line of light goes down the list. */
export function ranking(rows: readonly Row[], measures: readonly Measure[]): Work | undefined {
  if (!rows.length) return undefined;
  const lists = measures.map((_, m) => [...rows].sort((x, y) => (y.values[m] ?? 0) - (x.values[m] ?? 0)));
  return {
    total: rows.length * measures.length,
    passed: (time) => measures.reduce((sum, _, m) => sum + scanned("players", time, m), 0) * rows.length,
    read(k) {
      const m = Math.floor(k / rows.length);
      const { name, values } = lists[m][k % rows.length];
      return `Sorting by ${measures[m].label.toLowerCase()}: ${name}, ${values[m] === null ? "no data" : measures[m].show(values[m])}`;
    },
  };
}

/** A list, best first. It is sorted anew for each measure. */
export function Ranking({ rows, measures, wide, children }: { rows: readonly Row[]; measures: readonly Measure[]; /** Long names. */ wide?: boolean; children: ReactNode }) {
  const starts = STARTS.slice(0, measures.length);
  const measure = Math.max(0, useMoments(starts) - 1);
  const values = measures.map((_, m) => rows.map((r) => r.values[m] ?? 0));
  const places = values.map((list) => list.map((v, i) => list.filter((x, k) => x > v || (x === v && k < i)).length));
  const most = Math.max(...values[measure], 0.001);
  return (
    <div className="flex h-full flex-col gap-3">
      <ol className="flex flex-wrap gap-x-6 gap-y-1 text-sm" aria-hidden>
        {measures.map((m, i) => (
          <li key={m.label} className="measure" data-state={i === measure ? "active" : i < measure ? "done" : "next"}>
            {m.label}
          </li>
        ))}
      </ol>
      <ul className="relative min-h-0 flex-1">
        {rows.map((row, i) => {
          const place = places[measure][i];
          // The line of light reads the first list from the top to the bottom. After that, all bars move together.
          const moment = starts[measure] + (measure ? 180 : (place / rows.length) * 900);
          return (
            <li key={row.key} className="player" style={{ top: `${(place / rows.length) * 100}%`, height: `${100 / rows.length}%` }}>
              <span className={cn("type-figure tabular w-5 text-right text-base", place === 0 ? "text-foreground" : "text-faint")}>{place + 1}</span>
              <span className={cn("type-wide truncate text-sm", wide ? "w-[clamp(7.5rem,20vw,16rem)]" : "w-[clamp(5.5rem,11vw,9rem)]")}>{row.name}</span>
              <span className="player-bar">
                <i data-tone={row.tone} style={{ ...at((places[0][i] / rows.length) * 900 + 150), width: `${(values[measure][i] / most) * 100}%` }} />
              </span>
              <span className="type-figure w-14 text-right text-lg">
                {row.values[measure] === null ? "–" : <Count key={measure} to={values[measure][i]} at={moment} ms={620} show={measures[measure].show} />}
              </span>
            </li>
          );
        })}
      </ul>
      {children}
    </div>
  );
}
