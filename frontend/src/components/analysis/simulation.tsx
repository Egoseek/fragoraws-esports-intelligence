"use client";

import { useMemo } from "react";
import type { S } from "@/lib/api";
import { WHO, type Analysis } from "@/lib/analysis/data";
import { hillOf, inside, pilesOf } from "@/lib/analysis/layouts";
import { PILES, simulated } from "@/lib/analysis/script";
import type { ChartProps } from "@/lib/analysis/show";
import { num, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { at } from "./chart-parts";
import { Count, Live } from "./clock";

/** Our wins after each match, in the order of the simulation. */
function winsSoFar(s: S["SimulationOut"]): Uint16Array {
  const wins = new Uint16Array(s.matches + 1);
  const ours = s.results.map((r) => (r.us > r.them ? 1 : 0));
  for (let i = 0; i < s.matches; i++) wins[i + 1] = wins[i] + ours[Number(s.outcomes[i])];
  return wins;
}

/** Marks below the hill: how many rounds a team won more than the other one. */
const MARKS = [20, 10, 0, -10, -20];

/** Every point is one simulated match. It falls on the column of its margin, and at the end on the pile of its result. */
export function SimulationChart(props: ChartProps<Analysis>) {
  const s = props.a.simulation;
  if (!s) return null;
  return s.available ? <Matches {...props} s={s} /> : <p className="chart-pop mt-4 max-w-xl text-lg text-pretty text-muted-foreground">{s.reason}</p>;
}

function Matches({ a, s, w, h, rem }: ChartProps<Analysis> & { s: S["SimulationOut"] }) {
  const wins = useMemo(() => winsSoFar(s), [s]);
  const done = (time: number) => Math.round(simulated(time) * s.matches);
  const won = (side: number, time: number) => (side ? done(time) - wins[done(time)] : wins[done(time)]);
  const hill = hillOf(s.margins, w, inside({ x: 0, y: 0, w, h }, "hill", rem).h);
  const piles = pilesOf(s, w, inside({ x: 0, y: 0, w, h }, "piles", rem).h);
  return (
    <>
      <div className="before-light grid grid-cols-[1fr_auto_1fr] items-start gap-x-4 phone:grid-cols-2">
        {WHO.map((who, side) => (
          <div key={who} className={cn("min-w-0", side === 1 && "wide:order-3 text-right")}>
            <Live className="type-figure tabular block text-[clamp(2.75rem,4.4vw,4.25rem)]" text={(t) => (done(t) ? pct(won(side, t) / done(t), 1) : "–")} />
            <p className="mt-2.5 truncate text-sm text-muted-foreground">
              <i className={cn("mr-1.5 inline-block size-2.5", who === "us" ? "bg-us" : "bg-them")} aria-hidden />
              {a.prep[who].name} won <Live className="tabular text-foreground" text={(t) => num(won(side, t))} />
            </p>
          </div>
        ))}
        <p className="text-center wide:order-2 phone:order-first phone:col-span-2 phone:mb-3 phone:flex phone:items-baseline phone:justify-center phone:gap-2">
          <Live className="type-figure tabular block text-[clamp(1.75rem,2.8vw,2.75rem)]" text={(t) => num(done(t))} />
          <span className="mt-2 block text-sm text-muted-foreground">simulated matches</span>
        </p>
      </div>
      <div className="chart-leave absolute inset-x-0 bottom-0 h-7 border-t border-line text-xs text-faint" style={at(PILES.at)}>
        {MARKS.map((m) => (
          <span key={m} className={cn("tabular absolute top-2 -translate-x-1/2 whitespace-nowrap", Math.abs(m) === 10 && "phone:hidden")} style={{ left: w / 2 - m * hill.bin }}>
            {m === 0 ? "Even" : `${Math.abs(m) === 20 ? `${a.prep[m > 0 ? "us" : "them"].name} ` : ""}+${Math.abs(m)}`}
            {Math.abs(m) === 20 && <span className="phone:hidden"> rounds</span>}
          </span>
        ))}
      </div>
      {s.results.map((r, i) => {
        const moment = PILES.at + 500 + i * 90;
        const height = Math.ceil(r.matches / piles.across) * piles.pitch;
        return (
          <div key={i} className="chart-pop absolute bottom-0 text-center" style={{ left: i * piles.col, width: piles.col, ...at(moment) }}>
            <Count className="type-figure block text-[clamp(1.375rem,2.1vw,2rem)]" to={r.matches / s.matches} at={moment} ms={500} show={(v) => pct(v)} />
            <i className="block" style={{ height: height + 0.6 * rem }} aria-hidden />
            <span className="type-figure block h-8 border-t border-line pt-2.5 text-lg">
              {r.us}–{r.them}
            </span>
          </div>
        );
      })}
    </>
  );
}

/** One of the first simulated matches, map by map: "Haven 13–9, Lotus 7–13, Split 13–11". */
export function sampleAt(a: Analysis, time: number): S["SimulatedScore"][] | undefined {
  const s = a.simulation;
  return s?.available ? s.samples[Math.min(s.samples.length - 1, Math.floor(simulated(time) * s.samples.length))] : undefined;
}
