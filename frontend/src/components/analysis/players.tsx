"use client";

import { PLAYER_MEASURES, WHO } from "@/lib/analysis/data";
import { passes, SCANS } from "@/lib/analysis/script";
import { cn } from "@/lib/utils";
import { Legend, type ChartProps } from "./chart-parts";
import { Count, useMoments } from "./clock";

const STARTS = SCANS.players.map((_, i) => passes("players", 0, i));

/** Ten players, best first. They are sorted anew for each of the three measures. */
export function PlayersChart({ a }: ChartProps) {
  const measure = Math.max(0, useMoments(STARTS) - 1);
  const players = WHO.flatMap((who) => a.prep[who].lineup.map((p) => ({ who, p })));
  const values = PLAYER_MEASURES.map((m) => players.map(({ p }) => m.of(p) ?? 0));
  const places = values.map((list) => list.map((v, i) => list.filter((x, k) => x > v || (x === v && k < i)).length));
  const { show, of } = PLAYER_MEASURES[measure];
  const most = Math.max(...values[measure], 0.001);
  return (
    <div className="flex h-full flex-col gap-3">
      <ol className="flex flex-wrap gap-x-6 gap-y-1 text-sm" aria-hidden>
        {PLAYER_MEASURES.map((m, i) => (
          <li key={m.key} className="measure" data-state={i === measure ? "active" : i < measure ? "done" : "next"}>
            {m.label}
          </li>
        ))}
      </ol>
      <ul className="relative min-h-0 flex-1">
        {players.map(({ who, p }, i) => {
          const place = places[measure][i];
          // The line of light reads the first list from the top to the bottom. After that, all bars move together.
          const moment = STARTS[measure] + (measure ? 180 : (place / players.length) * 900);
          return (
            <li key={`${who}${p.player_id}`} className="player" style={{ top: `${(place / players.length) * 100}%`, height: `${100 / players.length}%` }}>
              <span className={cn("type-figure tabular w-5 text-right text-base", place === 0 ? "text-foreground" : "text-faint")}>{place + 1}</span>
              <span className="type-wide w-[clamp(5.5rem,11vw,9rem)] truncate text-sm">{p.name}</span>
              <span className="player-bar">
                <i data-who={who} style={{ width: `${(values[measure][i] / most) * 100}%`, animationDelay: `${Math.round((places[0][i] / players.length) * 900 + 150)}ms` }} />
              </span>
              <span className="type-figure w-14 text-right text-lg">
                {of(p) === null ? "–" : <Count key={measure} to={values[measure][i]} at={moment} ms={620} show={show} />}
              </span>
            </li>
          );
        })}
      </ul>
      <Legend a={a}>
        <span className="text-faint">The latest five of each team, with all of their rounds</span>
      </Legend>
    </div>
  );
}
