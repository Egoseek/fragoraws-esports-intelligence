"use client";

import type { S } from "@/lib/api";
import { date, mapName } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ScopedLink, TeamLink } from "./links";

/**
 * One series in two lines: teams + series score, then per-map scores (team1
 * perspective) and event/date. Works in narrow side panels and wide lists alike.
 */
export function MatchRow({ m, focusTeam, compact }: { m: S["MatchItem"]; focusTeam?: string; compact?: boolean }) {
  const t1won = !!m.winner_team_id && m.winner_team_id === m.team1_id;
  const t2won = !!m.winner_team_id && m.winner_team_id === m.team2_id;
  const focusWon = focusTeam && m.winner_team_id ? m.winner_team_id === focusTeam : null;
  return (
    <div className="flex flex-col gap-1.5 rounded-lg px-3 py-2.5 ring-1 ring-transparent transition-colors hover:bg-accent/30 hover:ring-border">
      <div className="flex items-center gap-2 text-[13px]">
        {focusWon !== null && (
          <span className={cn("w-4 shrink-0 text-center text-[11px] font-bold", focusWon ? "text-good" : "text-bad")} aria-label={focusWon ? "Win" : "Loss"}>
            {focusWon ? "W" : "L"}
          </span>
        )}
        <div className="flex min-w-0 flex-1 justify-end">
          <TeamLink id={m.team1_id} name={m.team1_name} className={cn("truncate text-right", !t1won && m.winner_team_id && "text-muted-foreground")} />
        </div>
        <ScopedLink
          href={`/matches/${m.id}`}
          className="tabular shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs font-semibold hover:bg-primary/20 hover:text-primary"
          aria-label={`Open series ${m.team1_name ?? ""} versus ${m.team2_name ?? ""}`}
        >
          <span className={t1won ? "text-foreground" : "text-muted-foreground"}>{m.team1_score}</span>
          <span className="mx-1 text-muted-foreground">–</span>
          <span className={t2won ? "text-foreground" : "text-muted-foreground"}>{m.team2_score}</span>
        </ScopedLink>
        <div className="flex min-w-0 flex-1">
          <TeamLink id={m.team2_id} name={m.team2_name} className={cn("truncate", !t2won && m.winner_team_id && "text-muted-foreground")} />
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        {!compact ? (
          <div className="flex min-w-0 flex-wrap gap-1">
            {m.maps.map((g) => (
              <ScopedLink
                key={g.game_id}
                href={`/games/${g.game_id}`}
                className={cn(
                  "tabular rounded px-1.5 py-0.5 text-[11px] text-muted-foreground ring-1 ring-border hover:text-foreground hover:ring-primary/50",
                  !g.valid && "opacity-50",
                )}
                title={g.valid ? `Open ${mapName(g.map)}` : "GRID marked this game invalid"}
              >
                {mapName(g.map)} {g.team1_score ?? "?"}–{g.team2_score ?? "?"}
              </ScopedLink>
            ))}
          </div>
        ) : (
          <span />
        )}
        <div className="min-w-0 shrink text-right text-[11px] text-muted-foreground">
          <span className="truncate">{m.event}</span> · {date(m.scheduled_start)}
        </div>
      </div>
    </div>
  );
}
