"use client";

import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import { ResultMark } from "@/components/kit/badges";
import { InfoTip } from "@/components/kit/info-tip";
import type { S } from "@/lib/api";
import { date, DASH, mapName } from "@/lib/format";
import { facing, type Contestant } from "@/lib/match";
import { useOurs } from "@/lib/queries";
import { tip } from "@/lib/tip";
import { cn } from "@/lib/utils";
import { ScopedLink, TeamLink } from "./links";

/** For maps with `replay_counted`; the match and game pages show the same sentence. */
export const REPLAY_NOTE = "GRID counts a replayed round here, so the official score may differ.";

/** What to know before reading the numbers: one line above them. */
export function DataNote({ warn, children, className }: { warn?: boolean; children: ReactNode; className?: string }) {
  return (
    <p className={cn("flex max-w-[92ch] items-start gap-2.5 text-sm text-pretty text-muted-foreground", className)}>
      <span className={cn("grid size-5 shrink-0 place-items-center", warn ? "bg-warn text-ink" : "bg-mid-dim text-foreground")}>
        <AlertTriangle className="size-3.5" strokeWidth={2.4} aria-hidden />
      </span>
      <span>{children}</span>
    </p>
  );
}

/** Blue is ours, orange is the team that the page is about. Everybody else is white when they won, gray when they lost. */
const SCORE = {
  us: ["bg-us-dim text-foreground", "bg-us text-ink"],
  them: ["bg-them-dim text-foreground", "bg-them text-ink"],
  other: ["bg-accent text-muted-foreground", "bg-foreground text-ink"],
} as const;

/**
 * One series, the two scores in the middle of the row. Our team stands on the left, or `focusTeam` with its result
 * in front. A list over the whole page has one line per match; narrow columns put the maps below the names. The whole
 * row opens the match, team names and maps have links of their own. `compact` leaves the maps out, `note` is a line
 * below the match. On a page about two teams, `rival` is the second one: it is orange and `focusTeam` is blue.
 */
export function MatchRow({ m, focusTeam, rival, compact, note }: { m: S["MatchItem"]; focusTeam?: string; rival?: string; compact?: boolean; note?: string }) {
  const ours = useOurs();
  const f = facing(m, focusTeam ?? ours);
  // Both names fly to the board of the match, where our team stands on the left.
  const seat = facing(m, ours);
  const name = (t: Contestant, className: string) => (
    <TeamLink data-fly data-seat={t.id === seat.right.id ? "right" : "left"} id={t.id} name={t.name} className={cn("relative z-10 min-w-0 truncate text-base leading-6", m.winner_team_id && !t.won && "text-muted-foreground", className)} />
  );
  const score = (t: Contestant) => {
    const tone = SCORE[rival ? (t.id === rival ? "them" : "us") : t.id && ours.has(t.id) ? "us" : focusTeam && t.id === focusTeam ? "them" : "other"];
    return <b className={cn("grid h-7 w-7.5 place-items-center", tone[Number(t.won)])}>{t.score}</b>;
  };
  const maps = !compact && (m.maps ?? []).length > 0 && (
    <span className="flex flex-wrap justify-center gap-x-3 gap-y-0.5 @4xl:justify-end">
      {m.maps!.map((g) => (
        <MapResult key={g.game_id} g={g} {...f.map(g)} />
      ))}
    </span>
  );
  return (
    <div className="@container avoid-break">
      <div data-flight className="relative isolate grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-3.5 gap-y-1 bg-card px-3.5 py-2.5 hover:bg-popover">
        <div className="flex min-w-0 items-center gap-x-3">
          {focusTeam && <ResultMark won={m.winner_team_id ? f.left.won : null} />}
          <span className="hidden min-w-0 flex-1 gap-x-4 text-xs text-muted-foreground @4xl:flex">
            <span className="tabular w-22 shrink-0">{date(m.scheduled_start)}</span>
            <span className="min-w-0 truncate" {...tip(m.event)}>
              {m.event}
            </span>
          </span>
          {name(f.left, "ml-auto max-w-full text-right @4xl:max-w-[60%] @4xl:shrink-0")}
        </div>
        <ScopedLink
          href={`/matches/${encodeURIComponent(m.id)}`}
          className="type-figure flex gap-0.5 text-[1.375rem] after:absolute after:inset-0"
          aria-label={`Open the match ${f.left.name} ${f.left.score}–${f.right.score} ${f.right.name}, ${date(m.scheduled_start)}`}
        >
          {score(f.left)}
          {score(f.right)}
        </ScopedLink>
        <div className="flex min-w-0 items-center gap-x-3">
          {name(f.right, "max-w-full @4xl:max-w-[60%] @4xl:shrink-0")}
          {maps && <span className="ml-auto hidden min-w-0 @4xl:block">{maps}</span>}
        </div>
        <div className="col-span-full flex flex-col items-center gap-x-4 gap-y-0.5 text-xs text-muted-foreground @lg:flex-row @lg:items-baseline @4xl:hidden">
          <span className="order-2 max-w-full truncate @lg:order-none @lg:flex-1" {...tip(m.event)}>
            <span className="tabular @lg:hidden">{date(m.scheduled_start)}, </span>
            {m.event.replace(/^Game Changers /, "GC ")}
          </span>
          {maps}
          <span className="tabular hidden shrink-0 text-right @lg:block @lg:flex-1">{date(m.scheduled_start)}</span>
        </div>
        {note && <p className="col-span-full text-center text-xs text-pretty text-muted-foreground">{note}</p>}
      </div>
    </div>
  );
}

/** "Lotus 13–11", a link to the map. The winner's rounds stand in stronger ink. */
function MapResult({ g, left, right, winner }: { g: S["MapScore"]; left: number | null; right: number | null; winner: "left" | "right" | null }) {
  return (
    <span className="relative z-10 inline-flex items-center gap-1 text-xs text-muted-foreground">
      <ScopedLink href={`/games/${encodeURIComponent(g.game_id)}`} {...(g.valid ? {} : tip("GRID marks this map as invalid"))} className="tabular whitespace-nowrap underline-offset-3 hover:text-foreground hover:underline">
        {mapName(g.map)} <span className={cn(winner === "left" && "font-semibold text-foreground")}>{left ?? DASH}</span>
        <span className="px-px">–</span>
        <span className={cn(winner === "right" && "font-semibold text-foreground")}>{right ?? DASH}</span>
        {!g.valid && <span className="ml-1.5 bg-warn px-1 font-semibold text-ink">invalid</span>}
      </ScopedLink>
      {g.replay_counted && <InfoTip label="About this score">{REPLAY_NOTE}</InfoTip>}
    </span>
  );
}

/** A list of matches. Its rows open one after the other (see lib/opening.ts). */
export function MatchList({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-pieces className={cn("grid gap-[3px]", className)}>
      {children}
    </div>
  );
}
