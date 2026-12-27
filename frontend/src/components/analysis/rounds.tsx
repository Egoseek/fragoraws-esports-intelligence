"use client";

import { useMemo } from "react";
import type { S } from "@/lib/api";
import { WHO, type Analysis } from "@/lib/analysis/data";
import { inside, wallOf } from "@/lib/analysis/layouts";
import type { Work } from "@/lib/analysis/run";
import { scanned, sorted } from "@/lib/analysis/script";
import type { ChartProps, Size } from "@/lib/analysis/show";
import { mapName, num, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Live } from "./clock";
import { addingUp } from "./plans/work";

type Read = { /** Pixels from the middle. */ away: number; /** The rounds of this map. */ own: number; /** The sums up to this map. */ rounds: number; won: number; text: string };

/** The maps in the order in which the two lines of light read them: from the edge to the middle. The numbers add up. */
function inOrder(log: S["RoundLog"], g: ReturnType<typeof wallOf>): Read[] {
  let [rounds, won] = [0, 0];
  return log.maps
    .map((m, i) => ({ m, away: g.seam + ((log.maps.length - 1 - i) % g.perBand) * g.cell }))
    .sort((x, y) => y.away - x.away)
    .map(({ m, away }) => {
      rounds += m.rounds.length;
      won += m.own;
      return { away, own: m.rounds.length, rounds, won, text: `${mapName(m.map)} ${m.own}–${m.other} against ${m.opponent_name}` };
    });
}

/** First the rounds of every map are taken out of both logs, then the two lines read who won them. `after`: what stands there at the end. */
export function readingRounds(logs: Analysis["logs"], { w, h, rem }: Size, after: string): Work | undefined {
  const box = inside({ x: 0, y: 0, w, h }, "wall", rem);
  const g = wallOf(logs, box.w, box.h);
  const maps = logs.flatMap((log) => inOrder(log, g)).sort((x, y) => y.away - x.away);
  const n = maps.length;
  if (!n) return undefined;
  const taken = addingUp(maps, (m) => m.own, "rounds");
  return {
    total: n * 2,
    passed(time) {
      const part = scanned("rounds", time);
      return sorted("rounds", time) * n + (part >= 1 ? n : part > 0 ? maps.filter((m) => m.away >= ((1 - part) * box.w) / 2).length : 0);
    },
    read: (k) => (k < n ? taken(maps[k], k) : "Reading who won them"),
    after,
  };
}

/** Every round of both teams is one point. Two lines of light read them from the outside to the middle. */
export function RoundsChart({ a, w, h, rem }: ChartProps<Analysis>) {
  const box = inside({ x: 0, y: 0, w, h }, "wall", rem);
  const g = useMemo(() => wallOf(a.logs, box.w, box.h), [a.logs, box.w, box.h]);
  const order = useMemo(() => a.logs.map((log) => inOrder(log, g)), [a.logs, g]);
  const read = (side: number, time: number) => {
    const part = scanned("rounds", time);
    return part >= 1 ? order[side].at(-1) : order[side].findLast((r) => part > 0 && r.away >= ((1 - part) * box.w) / 2);
  };
  return (
    <>
      <div className="before-light grid grid-cols-2 gap-x-10">
        {WHO.map((who, side) => (
          <div key={who} className={cn("min-w-0", side === 0 && "text-right")}>
            <p className={cn("flex items-baseline gap-x-2.5 phone:flex-col phone:gap-y-1", side === 0 ? "justify-end phone:items-end" : "phone:items-start")}>
              <Live className="type-figure tabular text-[clamp(2.25rem,3.6vw,3.25rem)]" text={(t) => num(read(side, t)?.rounds ?? 0)} />
              <span className="text-sm text-muted-foreground">
                rounds, <Live className="tabular font-semibold text-foreground" text={(t) => ((r) => (r ? pct(r.won / r.rounds, 1) : "–"))(read(side, t))} /> won
              </span>
            </p>
            <Live className="mt-2 block text-xs text-faint wide:truncate phone:line-clamp-2 phone:min-h-[2lh]" text={(t) => read(side, t)?.text ?? "Waiting for the first round"} />
          </div>
        ))}
      </div>
      <i className="absolute w-px bg-line" style={{ left: w / 2, top: box.y, height: box.h }} aria-hidden />
      <p className="absolute inset-x-0 bottom-0 flex justify-between text-xs text-faint">
        <span>Older maps</span>
        <span className="phone:hidden">One point is one round, one column is one map. Bright: won. Dim: lost.</span>
        <span className="wide:hidden">Latest maps</span>
        <span>Older maps</span>
      </p>
    </>
  );
}
