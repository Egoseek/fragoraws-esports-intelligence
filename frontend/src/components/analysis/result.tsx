"use client";

import { ArrowRight, NotebookPen } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { ScopedLink } from "@/components/domain/links";
import { Button } from "@/components/ui/button";
import { bestMap, sharesOf, WHO, type Analysis } from "@/lib/analysis/data";
import { APART, boardOf, inside, LOW, NARROW } from "@/lib/analysis/layouts";
import type { ChartProps } from "@/lib/analysis/show";
import { mapName, num, pct, plural } from "@/lib/format";
import { edgesOf } from "@/lib/prep";
import { circuitName } from "@/lib/teams";
import { cn } from "@/lib/utils";
import { at, Swatch } from "./chart-parts";
import { SaveResult } from "./save";

/**
 * All simulated matches as one board: the seam between the two colors is the chance. Below it, why, and how good such a
 * number is. Teams that cannot be simulated have a board each, with the rounds they won and lost in their own circuit.
 */
export function ResultChart({ a, w, h, rem }: ChartProps<Analysis>) {
  const s = a.simulation?.available ? a.simulation : undefined;
  const shares = sharesOf(a);
  const box = inside({ x: 0, y: 0, w, h }, "board", rem);
  const board = s ? boardOf(s.matches, box.w, box.h).height : box.h;
  const narrow = w < NARROW * rem;
  const low = !narrow && h < LOW * rem;
  const parts = s
    ? s.results.map((r) => ({ who: r.us > r.them ? "us" : "them", share: r.matches / s.matches, head: `${r.us}–${r.them}`, more: pct(r.matches / s.matches), lost: false }))
    : WHO.flatMap((who) => {
        const { share, won, of } = shares[who];
        const own = [
          { who, share: share / 2, head: num(won), more: "won", lost: false },
          { who, share: (1 - share) / 2, head: num(of - won), more: "lost", lost: true },
        ];
        return who === "us" ? own : own.reverse();
      });
  return (
    <div className="flex h-full flex-col" data-low={low || undefined}>
      <div className="grid grid-cols-2 gap-x-6">
        {WHO.map((who, side) => {
          const { share, won, of } = shares[who];
          return (
            <div key={who} className={cn("min-w-0", side === 1 && "text-right")}>
              <p className={cn("result-figure type-figure tabular", side === 1 && "origin-top-right")}>{pct(share)}</p>
              <p className={cn("result-who chart-pop flex items-baseline gap-1.5 text-sm text-muted-foreground", side === 1 && "justify-end")} style={at(300)}>
                <Swatch tone={who} />
                {/* On a phone the name stands right above, next to the emblem. */}
                {(s || !narrow) && <b className="truncate text-foreground">{a.prep[who].name}</b>}
                <span className="flex-none">
                  {(s || !narrow) && "won "}
                  {num(won)}
                  {s ? !narrow && ` of ${num(of)} matches` : ` of ${num(of)} rounds${narrow ? "" : ` in ${circuitName(a.prep[who].circuit)}`}`}
                </span>
              </p>
            </div>
          );
        })}
      </div>
      {s && (
        <>
          <span className="chart-pop no-print absolute left-1/2 -translate-x-1/2 text-xs text-faint" style={{ top: box.y - 1.75 * rem, ...at(900) }} aria-hidden>
            even
          </span>
          <i className="chart-pop before-light no-print absolute! left-1/2 w-0.5 -translate-x-1/2 bg-foreground shadow-[0_0_0_2px_var(--ground)]" style={{ top: box.y - 0.375 * rem, height: board + 0.75 * rem, ...at(900) }} aria-hidden />
        </>
      )}
      <ul className="result-parts absolute inset-x-0 flex text-xs text-muted-foreground" style={{ top: box.y + board + 0.5 * rem, "--apart": `${s ? 0 : APART}rem` } as CSSProperties} aria-label={s ? "Results of the simulated matches" : "Rounds won and lost"}>
        {parts.map(({ who, share, head, more, lost }, i) => {
          // A rare result has a narrow part. Its words stand below each other there, and in the narrowest part nobody could read them.
          const room = (share * w) / rem;
          return (
            <li key={i} data-who={who} data-lost={lost || undefined} className={cn("chart-pop tabular min-w-0 text-center leading-tight whitespace-nowrap", i === 2 && "ml-(--apart)")} style={{ width: `calc((100% - var(--apart)) * ${share})`, ...at(700) }}>
              <span className={cn(room < 1.4 && "sr-only")}>
                <b className="text-foreground">{head}</b>
                <span className={room < 3.75 ? "block" : "ml-1.5 phone:ml-1"}>{more}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="absolute inset-x-0" style={{ top: box.y + board + (low ? 2.25 : 2.5) * rem }}>
        <Facts a={a} />
        {narrow && (
          <div className="chart-pop no-print mt-5 flex flex-wrap gap-3" style={at(1400)}>
            <Next a={a} />
          </div>
        )}
      </div>
    </div>
  );
}

function Facts({ a }: { a: Analysis }) {
  const { check } = a;
  const simulated = a.simulation?.available;
  return (
    <dl className="grid gap-x-(--g) gap-y-3 wide:grid-cols-[1.1fr_1fr_1.5fr]">
      <Fact title="Clear edges in the data" moment={900}>
        {WHO.map((who) => {
          const edges = edgesOf(a.prep, who);
          return (
            <span key={who} className="line-clamp-2">
              <b>{a.prep[who].name}</b> {edges.length ? edges.map((e) => e.text).join(", ") : "none"}
            </span>
          );
        })}
      </Fact>
      <Fact title={simulated ? "Best map in the simulation" : "Best map, by rounds won"} moment={1050}>
        {WHO.map((who) => {
          const best = bestMap(a, who);
          return (
            <span key={who} className="line-clamp-2">
              <b>{a.prep[who].name}</b> {best ? `${mapName(best.map)}, won ${pct(best.rate)}` : "–"}
            </span>
          );
        })}
      </Fact>
      <Fact title={simulated ? "How good is this number?" : "Why is there no simulation?"} moment={1200}>
        {!simulated
          ? a.simulation?.reason
          : check?.said != null && check.right != null
            ? `Tested on ${plural(check.matches, "past match", "past matches")}, each with older results only: the favorite got ${pct(check.said)} and won ${pct(check.right)} of them.`
            : "The test on past matches is still running."}
      </Fact>
    </dl>
  );
}

function Fact({ title, moment, children }: { title: string; moment: number; children: ReactNode }) {
  return (
    <div className="chart-pop min-w-0" style={at(moment)}>
      <dt className="text-xs text-faint">{title}</dt>
      <dd className="mt-0.5 text-sm leading-snug text-pretty">{children}</dd>
    </div>
  );
}

/** What can be done with the result. On a phone it stands below the facts, on a larger screen in the bar at the bottom. */
export function Next({ a, size }: { a: Analysis; size?: "sm" }) {
  const [us, them] = [encodeURIComponent(a.prep.us.team_id), encodeURIComponent(a.prep.them.team_id)];
  return (
    <>
      <Button asChild size={size} className="analysis-next">
        <ScopedLink href={`/prep?us=${us}&them=${them}`}>
          Open Match Prep <ArrowRight />
        </ScopedLink>
      </Button>
      <SaveResult a={a} size={size} />
      <Button asChild size={size} variant="outline">
        <ScopedLink href={`/assistant?kind=compare&team=${us}&team_b=${them}`}>
          <NotebookPen /> Get a written report
        </ScopedLink>
      </Button>
    </>
  );
}
