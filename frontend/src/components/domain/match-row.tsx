"use client";

import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import { InfoTip } from "@/components/kit/info-tip";
import type { S } from "@/lib/api";
import { date, mapName } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ScopedLink, TeamLink } from "./links";

/** For maps with `replay_counted`; the match and game pages show the same sentence. */
export const REPLAY_NOTE = "GRID counts a replayed round here, so the official score may differ.";

/** What to know before reading the numbers: one line above them. */
export function DataNote({ warn, children }: { warn?: boolean; children: ReactNode }) {
  return (
    <p className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-xs text-pretty ring-1", warn ? "bg-warn/10 text-warn ring-warn/30" : "bg-muted/60 text-muted-foreground ring-border")}>
      <AlertTriangle className="size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/**
 * One series. A wide list shows it on one line in fixed columns; narrow panels and phones put the
 * teams first and wrap the rest below. The whole row opens the series, team names and maps have
 * links of their own. With `focusTeam`, W and L are the results of that team.
 */
export function MatchRow({ m, focusTeam, compact }: { m: S["MatchItem"]; focusTeam?: string; compact?: boolean }) {
  const won = (teamId: string | null) => !!m.winner_team_id && m.winner_team_id === teamId;
  const team = (id: string | null, name: string | null, className: string) => (
    <TeamLink id={id} name={name} className={cn("relative z-10 max-w-full truncate", !!m.winner_team_id && !won(id) && "text-muted-foreground", className)} />
  );
  return (
    <div className="@container border-t border-border/60 first:border-t-0">
      <div className="relative isolate flex gap-2.5 px-3 py-2.5 transition-colors hover:bg-accent/30 @4xl:items-center">
        {focusTeam && <Result won={m.winner_team_id ? won(focusTeam) : null} />}
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1.5 @4xl:grid @4xl:gap-x-4",
            compact ? "@4xl:grid-cols-[5rem_14.5rem_minmax(0,1fr)]" : "@4xl:grid-cols-[4.5rem_12.5rem_minmax(0,1fr)_17.25rem] @5xl:grid-cols-[5rem_14.5rem_minmax(0,1fr)_18.5rem]",
          )}
        >
          {/* From a middle width on, the first line keeps room for the date. */}
          <div className="flex min-w-0 basis-full items-center gap-2 text-[13px] @sm:basis-[calc(100%-6rem)] @4xl:order-3 @4xl:grid @4xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
            {team(m.team1_id, m.team1_name, "@4xl:justify-self-end")}
            <ScopedLink
              href={`/matches/${m.id}`}
              className="tabular shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs font-semibold after:absolute after:inset-0 hover:bg-primary/20"
              aria-label={`Open the match ${m.team1_name ?? "?"} ${m.team1_score}–${m.team2_score} ${m.team2_name ?? "?"}`}
            >
              <span className={cn(!won(m.team1_id) && "text-muted-foreground")}>{m.team1_score}</span>
              <span className="mx-1 text-muted-foreground">–</span>
              <span className={cn(!won(m.team2_id) && "text-muted-foreground")}>{m.team2_score}</span>
            </ScopedLink>
            {team(m.team2_id, m.team2_name, "@4xl:justify-self-start")}
          </div>
          <span className="tabular shrink-0 text-[11px] whitespace-nowrap text-muted-foreground @sm:ml-auto @4xl:order-1 @4xl:ml-0">{date(m.scheduled_start)}</span>
          <span title={m.event} className="min-w-0 text-[11px] text-foreground/75 @sm:grow @4xl:order-2 @4xl:truncate">
            {m.event}
          </span>
          {!compact && (
            <div className="flex basis-full flex-wrap gap-1 @sm:basis-auto @4xl:order-4">
              {m.maps.map((g) => (
                <MapChip key={g.game_id} g={g} team1={m.team1_id} team2={m.team2_id} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Result({ won }: { won: boolean | null }) {
  return (
    <span className={cn("w-4 shrink-0 text-center text-[11px] leading-5 font-bold", won === null ? "text-muted-foreground" : won ? "text-good" : "text-bad")}>
      <span aria-hidden>{won === null ? "–" : won ? "W" : "L"}</span>
      <span className="sr-only">{won === null ? "No result" : won ? "Won" : "Lost"}</span>
    </span>
  );
}

/** Map and score in the order of the row's teams, with the winner's rounds in stronger ink. */
function MapChip({ g, team1, team2 }: { g: S["MapScore"]; team1: string | null; team2: string | null }) {
  const score = (value: number | null, teamId: string | null) => <span className={cn(g.winner_team_id && g.winner_team_id === teamId && "text-foreground")}>{value ?? "?"}</span>;
  return (
    <span className="relative z-10 inline-flex items-center gap-1">
      <ScopedLink
        href={`/games/${g.game_id}`}
        className="tabular inline-flex justify-between gap-1.5 rounded px-1.5 py-1 text-[11px] text-muted-foreground ring-1 ring-border hover:text-foreground hover:ring-primary/50 @4xl:min-w-[5.5rem] @4xl:py-0.5"
        title={g.valid ? undefined : "GRID marks this map as invalid"}
      >
        <span>
          {mapName(g.map)}
          {!g.valid && <span className="text-warn"> invalid</span>}
        </span>
        <span>
          {score(g.team1_score, team1)}–{score(g.team2_score, team2)}
        </span>
      </ScopedLink>
      {g.replay_counted && <InfoTip label="About this score">{REPLAY_NOTE}</InfoTip>}
    </span>
  );
}
