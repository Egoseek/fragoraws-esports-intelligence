"use client";

import { AlertTriangle } from "lucide-react";
import { ScopedLink, TeamLink } from "@/components/domain/links";
import { Pill } from "@/components/kit/badges";
import { PageHeader } from "@/components/kit/page-header";
import { Panel } from "@/components/kit/panel";
import { LoadingBlock, QueryView } from "@/components/kit/states";
import type { S } from "@/lib/api";
import { date, duration, mapName } from "@/lib/format";
import { useApi } from "@/lib/queries";
import { cn } from "@/lib/utils";

export function SeriesView({ id }: { id: string }) {
  const q = useApi<S["SeriesDetail"]>(`/matches/${encodeURIComponent(id)}`);
  return (
    <QueryView query={q} loading={<LoadingBlock rows={8} />}>
      {(d) => <Series d={d} />}
    </QueryView>
  );
}

function Series({ d }: { d: S["SeriesDetail"] }) {
  const t1won = d.winner_team_id === d.team1_id;
  const t2won = d.winner_team_id === d.team2_id;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow={`${d.event}${d.stage ? ` · ${d.stage}` : ""}`}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <TeamLink id={d.team1_id} name={d.team1_name} className={cn(!t1won && d.winner_team_id && "text-muted-foreground")} />
            <span className="tabular rounded-lg bg-muted px-3 py-0.5 text-xl">
              {d.team1_score} – {d.team2_score}
            </span>
            <TeamLink id={d.team2_id} name={d.team2_name} className={cn(!t2won && d.winner_team_id && "text-muted-foreground")} />
          </span>
        }
        description={
          <>
            {date(d.scheduled_start)} · {d.format ?? "format unknown"} · {d.circuit === "gc" ? "Game Changers" : "VCT"}
            {d.has_supplement && " · positional supplement available"}
          </>
        }
      />
      {!d.valid && (
        <div className="flex items-center gap-2 rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn ring-1 ring-warn/30">
          <AlertTriangle className="size-4" /> GRID marked at least one game in this series invalid. Its maps are excluded from aggregate statistics.
        </div>
      )}
      {d.low_rate_positions && (
        <div className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground ring-1 ring-border">
          <AlertTriangle className="size-4" /> Player positions in this series were sampled about once per second, so plotted positions are approximate.
        </div>
      )}
      <Panel title="Maps" bodyClassName="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {d.maps.map((g) => {
          const w1 = g.winner_team_id === d.team1_id;
          return (
            <ScopedLink
              key={g.game_id}
              href={`/games/${g.game_id}`}
              className={cn("group rounded-xl bg-muted/40 p-4 ring-1 ring-border transition hover:ring-primary/50", !g.valid && "opacity-60")}
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Map {g.game_number}
                  {g.session > 1 && ` · session ${g.session}`}
                </span>
                {!g.valid && <Pill className="text-warn">invalid</Pill>}
              </div>
              <div className="mt-1 text-lg font-semibold group-hover:text-primary">{mapName(g.map)}</div>
              <div className="tabular mt-2 text-2xl font-semibold">
                <span className={w1 ? "text-foreground" : "text-muted-foreground"}>{g.team1_score ?? "?"}</span>
                <span className="mx-2 text-muted-foreground">–</span>
                <span className={!w1 && g.winner_team_id ? "text-foreground" : "text-muted-foreground"}>{g.team2_score ?? "?"}</span>
              </div>
              <div className="mt-2 text-[11px] text-muted-foreground">
                {g.rounds_played ?? "?"} rounds · {duration(g.duration_s)} · patch {g.patch ?? "?"}
              </div>
            </ScopedLink>
          );
        })}
      </Panel>
      <Panel title="Head-to-head history" description="All meetings between these teams in the dataset">
        <div className="flex flex-col gap-1">
          {d.head_to_head.map((h) => (
            <ScopedLink key={h.id} href={`/matches/${h.id}`} className={cn("flex items-center gap-3 rounded-md px-2 py-1.5 text-[13px] hover:bg-accent/30", h.id === d.id && "bg-primary/[0.06]")}>
              <span className="w-28 text-xs text-muted-foreground">{date(h.scheduled_start)}</span>
              <span className="tabular w-14 font-semibold">
                {h.team1_id === d.team1_id ? `${h.team1_score}–${h.team2_score}` : `${h.team2_score}–${h.team1_score}`}
              </span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{h.event}</span>
            </ScopedLink>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">Scores shown from {d.team1_name}&apos;s perspective.</p>
      </Panel>
    </div>
  );
}
