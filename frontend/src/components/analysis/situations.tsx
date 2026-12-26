"use client";

import { situationName, type Analysis } from "@/lib/analysis/data";
import { passes } from "@/lib/analysis/script";
import type { ChartProps } from "@/lib/analysis/show";
import type { S } from "@/lib/api";
import { pct } from "@/lib/format";
import { isClear } from "@/lib/prep";
import { averageOfBoth } from "@/lib/teams";
import { cn } from "@/lib/utils";
import { at } from "./chart-parts";
import { Count } from "./clock";

/** Ten situations, ours to the left and theirs to the right. The bars grow when the line of light passes them. */
export function SituationsChart({ a: { prep: d } }: ChartProps<Analysis>) {
  return (
    <div className="flex h-full flex-col">
      <ul className="grid min-h-0 flex-1 auto-rows-fr">
        {d.matchups.map((m, i) => {
          const moment = passes("situations", (i + 0.5) / d.matchups.length);
          return (
            <li key={m.key} className="situation" style={at(moment)}>
              <Rate side={m.us} at={moment} />
              <Bar side={m.us} who="us" />
              <span className="situation-name">{situationName(m.key, d.us.name, d.them.name, m.title)}</span>
              <Bar side={m.them} who="them" />
              <Rate side={m.them} at={moment} right />
            </li>
          );
        })}
      </ul>
      <p className="pt-1.5 text-center text-xs text-faint">Rounds won in each situation. White mark: {averageOfBoth(d.us.baseline_circuit, d.them.baseline_circuit)}. Full color: clearly different from it.</p>
    </div>
  );
}

function Bar({ side, who }: { side: S["MatchupSide"]; who: "us" | "them" }) {
  const clear = isClear(side);
  return (
    <span className={cn("situation-bar", who === "us" && "flex-row-reverse")}>
      <i data-who={who} data-clear={clear || undefined} style={{ width: `${(side.rate ?? 0) * 100}%` }} />
      {side.league !== null && <b style={{ [who === "us" ? "right" : "left"]: `${side.league * 100}%` }} />}
    </span>
  );
}

function Rate({ side, at: moment, right }: { side: S["MatchupSide"]; at: number; right?: boolean }) {
  return (
    <span className={cn("situation-rate", right ? "text-left" : "text-right", isClear(side) ? "text-foreground" : "text-muted-foreground")}>
      {side.rate === null ? "–" : <Count to={side.rate} at={moment} ms={650} show={(v) => pct(v, 1)} />}
    </span>
  );
}
