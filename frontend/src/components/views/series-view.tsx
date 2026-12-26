"use client";

import type { ReactNode } from "react";
import { LegendItem } from "@/components/charts/chart-frame";
import { MapSilhouette } from "@/components/charts/map-shape";
import { BoxScores, sumBoxes } from "@/components/domain/box-score";
import { MoreLink, ScopedLink } from "@/components/domain/links";
import { gameHref, MatchBoard, mapTabs } from "@/components/domain/match-board";
import { DataNote, MatchList, MatchRow, REPLAY_NOTE } from "@/components/domain/match-row";
import { LeadBars, reachOf } from "@/components/domain/round-sheet";
import { compareHref, pairActions } from "@/components/domain/team-board";
import { TitleBoard } from "@/components/kit/board";
import { Section, Sections } from "@/components/kit/sections";
import { SeriesScore } from "@/components/kit/split-score";
import { ErrorState, LoadingBlock } from "@/components/kit/states";
import { Desk, PageBody, PageLoading } from "@/components/shell/desk";
import { Skeleton } from "@/components/ui/skeleton";
import { useAddress } from "@/lib/address";
import type { S } from "@/lib/api";
import { date, duration, mapName, plural, title } from "@/lib/format";
import { facing } from "@/lib/match";
import { usePageTitle } from "@/lib/page-title";
import { useApi, useGames, useOurs } from "@/lib/queries";
import { leadsOf } from "@/lib/rounds";
import { circuitName } from "@/lib/teams";
import { cn } from "@/lib/utils";

type Series = S["SeriesDetail"];
type Game = S["GameDetail"];
type Sides = ReturnType<typeof facing>;

/** The API sends at most this many meetings. */
const MAX_MEETINGS = 10;

export function SeriesView() {
  const id = useAddress("seriesId");
  const q = useApi<Series>(`/matches/${encodeURIComponent(id)}`);
  const d = q.data?.id === id ? q.data : undefined;
  if (d) return <SeriesPage d={d} />;
  if (!q.error) return <PageLoading title="Match" size="duel" left="us" right="them" />;
  return (
    <Sections>
      <TitleBoard title="Match" />
      <Desk />
      <PageBody className="pt-10">
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      </PageBody>
    </Sections>
  );
}

function SeriesPage({ d }: { d: Series }) {
  const f = facing(d, useOurs());
  const games = useGames(d.maps.map((m) => m.game_id));
  const loaded = games.flatMap((g) => g.data ?? []);
  usePageTitle(`${f.left.name} vs ${f.right.name}`);
  const format = title(d.format?.replaceAll("-", " "));
  return (
    <Sections>
      <MatchBoard
        label={`${f.left.name} against ${f.right.name}`}
        left={f.left}
        right={f.right}
        series={d.id}
        tabs={mapTabs(d.maps, f.turned)}
        seam={d.format ? format : "Maps won"}
        facts={[
          <>
            <span>{d.event}</span>
            {d.stage && <span>{d.stage}</span>}
          </>,
          <>
            <span>{date(d.scheduled_start)}</span>
            <span>{circuitName(d.circuit)}</span>
          </>,
        ]}
        slim={[d.format ? format : "Maps won", date(d.scheduled_start)]}
      />
      <Desk />
      <PageBody>
        {!d.valid && (
          <DataNote warn className="mt-6">
            GRID marks this match as invalid. The statistics on other pages leave it out, unless you choose &quot;With invalid games&quot; in the filters there.
          </DataNote>
        )}
        <Maps d={d} f={f} games={games.map((g) => g.data)} />
        <Players d={d} f={f} games={loaded} waiting={games.some((g) => g.isLoading)} />
        {d.head_to_head.length > 0 && <Meetings d={d} f={f} />}
      </PageBody>
    </Sections>
  );
}

/* ───────────── the maps ───────────── */

function Maps({ d, f, games }: { d: Series; f: Sides; games: (Game | undefined)[] }) {
  // One scale for all maps of the match, so that a close map and a clear one look different.
  const id = f.left.id;
  const ready = id !== null && games.every((g) => g !== undefined) ? (games as Game[]) : undefined;
  const leads = ready?.map((g) => leadsOf(g.rounds, id!));
  const reach = reachOf(leads?.flat() ?? []);
  const longest = Math.max(24, ...(ready ?? []).map((g) => g.rounds.length));
  return (
    <Section
      id="maps"
      title="Map by map"
      aside={
        <>
          <p>The bars are the lead after every round, with the same scale on every map. Open a map to go through its rounds.</p>
          <p className="flex flex-wrap gap-x-5 text-sm">
            <LegendItem color="var(--us)" label={`${f.left.name} in front`} />
            <LegendItem color="var(--them)" label={`${f.right.name} in front`} />
          </p>
        </>
      }
    >
      <ul className="grid gap-[3px]">
        {d.maps.map((g, i) => {
          const game = ready?.[i];
          const course = game && leads && leads[i].length > 0 && (
            <LeadBars rounds={game.rounds} left={id!} reach={reach} longest={longest} label={`Lead on ${mapName(g.map)}: ${courseOf(leads[i], f)}`} />
          );
          return <MapLine key={g.game_id} g={g} f={f} course={course ?? (games[i] ? null : <Skeleton className="h-full w-full" />)} />;
        })}
      </ul>
    </Section>
  );
}

/** "Cloud9 up to 7 rounds in front, NRG up to 2." */
function courseOf(leads: number[], f: Sides): string {
  const [a, b] = [Math.max(0, ...leads), Math.max(0, ...leads.map((x) => -x))];
  const part = (name: string, by: number) => (by ? `${name} was up to ${plural(by, "round")} in front` : `${name} was never in front`);
  return `${part(f.left.name, a)}, ${part(f.right.name, b)}.`;
}

function MapLine({ g, f, course }: { g: S["SeriesMap"]; f: Sides; course: ReactNode }) {
  const s = f.map(g);
  const winner = s.winner === "left" ? f.left.name : s.winner === "right" ? f.right.name : null;
  const facts = [g.rounds_played !== null && plural(g.rounds_played, "round"), g.duration_s !== null && `${duration(g.duration_s)} min`, g.patch && `patch ${g.patch}`].filter(Boolean);
  return (
    <li>
      <ScopedLink
        href={gameHref(g.game_id)}
        className="group grid items-center gap-x-6 bg-card hover:bg-popover wide:min-h-37 wide:grid-cols-[clamp(8rem,12vw,13rem)_minmax(0,1.05fr)_minmax(0,2.6fr)_auto] wide:pr-6 phone:grid-cols-[5.5rem_minmax(0,1fr)_auto] phone:gap-x-4 phone:px-3.5 phone:py-3.5"
      >
        <MapSilhouette map={g.map} className={cn("h-[clamp(5rem,7.4vw,8rem)] w-full py-1 phone:h-18", s.winner === "left" ? "text-us" : s.winner === "right" && "text-them")} />
        <span className="min-w-0">
          <span className="block text-sm text-muted-foreground">
            Map {g.game_number}
            {g.session > 1 && " after the restart"}
          </span>
          <span className="type-wide mt-0.5 block truncate text-[clamp(1.375rem,2.1vw,2.25rem)] leading-tight underline-offset-4 group-hover:underline">{mapName(g.map)}</span>
          <span className="mt-1 block text-sm text-pretty text-muted-foreground">
            {winner && <b className="text-foreground">{winner} won. </b>}
            <span className="tabular">{facts.join(", ")}</span>
          </span>
          {!g.valid && <span className="mt-1.5 inline-block bg-warn px-1.5 text-xs font-semibold text-ink">invalid</span>}
          {g.replay_counted && <span className="mt-1 block text-xs text-pretty text-muted-foreground">{REPLAY_NOTE}</span>}
        </span>
        <span className="block h-[clamp(5.5rem,7.6vw,8.5rem)] min-w-0 phone:order-last phone:col-span-full phone:mt-3 phone:h-20">{course}</span>
        <span className="type-figure flex items-baseline text-[clamp(2.25rem,4.3vw,4.75rem)] wide:min-w-[2.7em] wide:justify-end">
          <span className={cn(s.winner === "right" && "text-faint")}>{s.left ?? "?"}</span>
          <span className="mx-[0.06em] text-faint">–</span>
          <span className={cn(s.winner === "left" && "text-faint")}>{s.right ?? "?"}</span>
        </span>
      </ScopedLink>
    </li>
  );
}

/* ───────────── the players over all maps ───────────── */

function Players({ d, f, games, waiting }: { d: Series; f: Sides; games: Game[]; waiting: boolean }) {
  // A map that does not count would change the numbers of a match that does.
  const counted = d.valid ? games.filter((g) => g.valid) : games;
  if (!waiting && !counted.length) return null;
  const left = d.maps.length - counted.length;
  return (
    <Section
      id="players"
      title="Players over the match"
      aside={
        <p>
          All {counted.length === 1 ? "rounds of the map" : `${counted.length || d.maps.length} maps`} together{left > 0 && !waiting ? `, without ${plural(left, "map")} that GRID marks as invalid` : ""}. The number in front of a name is the place by damage per round among all players of both teams.
        </p>
      }
    >
      {waiting ? <LoadingBlock rows={12} /> : <BoxScores lines={sumBoxes(counted)} left={f.left} right={f.right} on="in this match" />}
    </Section>
  );
}

/* ───────────── earlier and later matches of the two teams ───────────── */

function Meetings({ d, f }: { d: Series; f: Sides }) {
  const list = d.head_to_head;
  const names = new Map([
    [d.team1_id, d.team1_name],
    [d.team2_id, d.team2_name],
  ]);
  const won = (id: string | null) => list.filter((h) => h.winner_team_id && h.winner_team_id === id).length;
  const [a, b] = [won(f.left.id), won(f.right.id)];
  const count = list.length === 1 ? "This is the only meeting of these teams in the data." : `${list.length < MAX_MEETINGS ? `All ${list.length} meetings` : `The latest ${MAX_MEETINGS} meetings`} of these teams in the data, newest first.`;
  const both = f.left.id && f.right.id;
  return (
    <Section id="meetings" label="Head-to-head" title="Head-to-head" info="Other matches of these teams that GRID marks as invalid are not listed." aside={<p>{count}</p>}>
      <div className="halves items-start gap-y-6">
        <div>
          <SeriesScore left={f.left.name} right={f.right.name} scores={[a, b]} winner={a === b ? null : a > b ? "left" : "right"} />
          <p className="mt-2 text-sm text-muted-foreground">Matches won{list.length > 1 ? " in these meetings" : ""}</p>
          {both && (
            <div className="no-print mt-4 flex flex-wrap gap-x-6 gap-y-1">
              <MoreLink href={compareHref(f.left.id!, f.right.id!)}>Compare these teams</MoreLink>
              <MoreLink href={pairActions(f.left.id!, f.right.id!)[0].href}>Prepare a match between them</MoreLink>
            </div>
          )}
        </div>
        <MatchList>
          {list.map((h) => (
            <MatchRow
              key={h.id}
              m={{ ...d, ...h, stage: null, team1_name: names.get(h.team1_id) ?? null, team2_name: names.get(h.team2_id) ?? null, maps: [] }}
              focusTeam={f.left.id ?? undefined}
              rival={f.right.id ?? undefined}
              compact
              note={h.id === d.id ? "This match" : undefined}
            />
          ))}
        </MatchList>
      </div>
    </Section>
  );
}
