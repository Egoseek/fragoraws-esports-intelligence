"use client";

import { ArrowRight } from "lucide-react";
import { ScopedLink, TeamLink } from "@/components/domain/links";
import { DataNote, REPLAY_NOTE } from "@/components/domain/match-row";
import { Pill } from "@/components/kit/badges";
import { PageHeader } from "@/components/kit/page-header";
import { Panel } from "@/components/kit/panel";
import { LoadingBlock, QueryView } from "@/components/kit/states";
import type { S } from "@/lib/api";
import { date, duration, mapName, plural } from "@/lib/format";
import { usePageTitle } from "@/lib/page-title";
import { useApi } from "@/lib/queries";
import { circuitName } from "@/lib/teams";
import { cn } from "@/lib/utils";

type SeriesDetail = S["SeriesDetail"];

/** The API sends at most this many meetings. */
const MAX_MEETINGS = 10;

export function SeriesView({ id }: { id: string }) {
  const q = useApi<SeriesDetail>(`/matches/${encodeURIComponent(id)}`);
  return (
    <QueryView query={q} loading={<LoadingBlock rows={8} />}>
      {(d) => <Series d={d} />}
    </QueryView>
  );
}

function Series({ d }: { d: SeriesDetail }) {
  usePageTitle(`${d.team1_name ?? "?"} vs ${d.team2_name ?? "?"}`);
  const lost = (teamId: string | null) => !!d.winner_team_id && d.winner_team_id !== teamId;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow={`${d.event}${d.stage ? ` · ${d.stage}` : ""}`}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <TeamLink id={d.team1_id} name={d.team1_name} className={cn(lost(d.team1_id) && "text-muted-foreground")} />
            <span className="tabular rounded-lg bg-muted px-3 py-0.5 text-xl">
              {d.team1_score} – {d.team2_score}
            </span>
            <TeamLink id={d.team2_id} name={d.team2_name} className={cn(lost(d.team2_id) && "text-muted-foreground")} />
          </span>
        }
        description={[date(d.scheduled_start), d.format?.replaceAll("-", " "), circuitName(d.circuit)].filter(Boolean).join(" · ")}
      />
      {!d.valid && <DataNote warn>GRID marks this match as invalid. The statistics on other pages leave it out, unless &quot;Invalid games&quot; is switched on in the filters there.</DataNote>}
      <Panel title="Maps" description="Open a map to go through its rounds." bodyClassName="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-3">
        {d.maps.map((g) => (
          <MapCard key={g.game_id} g={g} d={d} />
        ))}
      </Panel>
      {d.head_to_head.length > 0 && <Meetings d={d} />}
    </div>
  );
}

function MapCard({ g, d }: { g: S["SeriesMap"]; d: SeriesDetail }) {
  const won = (teamId: string | null) => !!g.winner_team_id && g.winner_team_id === teamId;
  const winner = won(d.team1_id) ? d.team1_name : won(d.team2_id) ? d.team2_name : null;
  const facts = [
    g.rounds_played !== null && plural(g.rounds_played, "round"),
    g.duration_s !== null && `${duration(g.duration_s)} min`,
    g.patch && `patch ${g.patch}`,
  ];
  return (
    <ScopedLink href={`/games/${g.game_id}`} className="group rounded-xl bg-muted/40 p-4 ring-1 ring-border transition hover:ring-primary/50">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Map {g.game_number}
          {g.session > 1 && " after the restart"}
        </span>
        {!g.valid && <Pill className="text-warn">invalid</Pill>}
      </div>
      <div className="mt-1 text-lg font-semibold group-hover:text-primary">{mapName(g.map)}</div>
      <div className="tabular mt-2 text-2xl font-semibold">
        <span className={cn(!won(d.team1_id) && "text-muted-foreground")}>{g.team1_score ?? "?"}</span>
        <span className="mx-2 text-muted-foreground">–</span>
        <span className={cn(!won(d.team2_id) && "text-muted-foreground")}>{g.team2_score ?? "?"}</span>
      </div>
      {winner && <div className="mt-1 text-xs">Won by {winner}</div>}
      <div className="tabular mt-2 text-[11px] text-muted-foreground">{facts.filter(Boolean).join(" · ")}</div>
      {g.replay_counted && <p className="mt-2 text-[11px] text-pretty text-warn">{REPLAY_NOTE}</p>}
    </ScopedLink>
  );
}

function Meetings({ d }: { d: SeriesDetail }) {
  const meetings = d.head_to_head;
  const count = meetings.length < MAX_MEETINGS ? `All ${meetings.length} meetings` : `The latest ${MAX_MEETINGS} meetings`;
  const first = d.team1_name ?? "the first team";
  return (
    <Panel
      title="Head-to-head"
      description={meetings.length === 1 ? "This is the only meeting of these teams in the data." : `${count} of these teams in the data, newest first. Scores from ${first}'s side.`}
      info="Other matches of these teams that GRID marks as invalid are not listed."
      action={
        <ScopedLink href={`/teams/compare?a=${d.team1_id}&b=${d.team2_id}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
          Compare these teams <ArrowRight className="size-3" aria-hidden />
        </ScopedLink>
      }
    >
      <ul>
        {meetings.map((h) => (
          <Meeting key={h.id} h={h} d={d} />
        ))}
      </ul>
    </Panel>
  );
}

function Meeting({ h, d }: { h: S["H2H"]; d: SeriesDetail }) {
  const current = h.id === d.id;
  const className = "grid grid-cols-[5rem_2.25rem_minmax(0,1fr)] items-baseline gap-x-3 rounded-md px-2 py-1.5 text-[13px]";
  const row = (
    <>
      <span className="tabular text-xs text-muted-foreground">{date(h.scheduled_start)}</span>
      <span className="tabular font-semibold">{h.team1_id === d.team1_id ? `${h.team1_score}–${h.team2_score}` : `${h.team2_score}–${h.team1_score}`}</span>
      <span className="text-muted-foreground">
        {h.event}
        {current && <Pill className="ml-2 text-foreground">this match</Pill>}
      </span>
    </>
  );
  return (
    <li>
      {current ? (
        <div className={cn(className, "bg-primary/[0.06]")}>{row}</div>
      ) : (
        <ScopedLink href={`/matches/${h.id}`} className={cn(className, "hover:bg-accent/30")}>
          {row}
        </ScopedLink>
      )}
    </li>
  );
}
