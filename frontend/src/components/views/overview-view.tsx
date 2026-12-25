"use client";

import { ArrowDownRight, ArrowRight, ArrowUpRight, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, type ReactNode } from "react";
import { ChartFrame, LegendItem, MiniTable } from "@/components/charts/chart-frame";
import { ColumnChart } from "@/components/charts/charts";
import { MapLink, PlayerLink, ScopedLink, TeamLink } from "@/components/domain/links";
import { MatchRow } from "@/components/domain/match-row";
import { TeamPicker } from "@/components/domain/team-picker";
import { CircuitBadge, EvidenceBadge, SampleSize } from "@/components/kit/badges";
import { BarList } from "@/components/kit/bar-list";
import { DataTable } from "@/components/kit/data-table";
import { InfoTip } from "@/components/kit/info-tip";
import { Panel } from "@/components/kit/panel";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { date, mapName, num, pct, plural, shortDate } from "@/lib/format";
import { STRENGTH_METHOD } from "@/lib/metrics";
import { SERIES, SIDE } from "@/lib/palette";
import { roundsHref } from "@/lib/prep";
import { useApi, useFilters } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { averageName, circuitName, homeTeams } from "@/lib/teams";
import { cn } from "@/lib/utils";

const CIRCUIT_NOTE = {
  all: "VCT and Game Changers together. Choose a circuit in the filters to see one of them.",
  vct: "VCT teams only.",
  gc: "Game Changers teams only.",
};

export function OverviewView() {
  const { scope, params } = useScope();
  const q = useApi<S["OverviewOut"]>("/overview", params);
  const id = useId();
  return (
    <div className="flex flex-col gap-8">
      <NextMatch />
      <section aria-labelledby={id}>
        <SectionTitle id={id} title="All teams in the current filters" text={CIRCUIT_NOTE[scope.circuit]} />
        <QueryView
          query={q}
          loading={<OverviewSkeleton />}
          isEmpty={(d) => d.kpis.games === 0}
          empty={
            <EmptyState title="No games in the current filters">
              Widen the dates or reset the filters.{!scope.include_invalid && " Some events only have games that are marked invalid: switch on “Invalid games” in the filters to see them."}
            </EmptyState>
          }
        >
          {(d) => <Overview d={d} withInvalid={!!scope.include_invalid} />}
        </QueryView>
      </section>
    </div>
  );
}

function SectionTitle({ id, title, text }: { id?: string; title: string; text?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
      <h2 id={id} className="text-base font-semibold tracking-tight">
        {title}
      </h2>
      {text && <p className="text-xs text-muted-foreground">{text}</p>}
    </div>
  );
}

/* ───────────── our teams and the next opponent ───────────── */

/** "Jan to Aug 2025", or with both years: "Feb 2025 to Sep 2026". */
function monthSpan(first: string, last: string): string {
  const month = (v: string) => new Date(v).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  const [from, to] = [first.slice(0, 4), last.slice(0, 4)];
  if (from !== to) return `${month(first)} ${from} to ${month(last)} ${to}`;
  return month(first) === month(last) ? `${month(last)} ${to}` : `${month(first)} to ${month(last)} ${to}`;
}

/** The period of the data per circuit: "VCT Jan to Aug 2025, Game Changers Feb 2025 to Sep 2026". */
function dataPeriod(events: S["EventOption"][]): string {
  return (["vct", "gc"] as const)
    .map((c) => events.filter((e) => e.circuit === c))
    .filter((list) => list.length > 0)
    .map((list) => `${circuitName(list[0].circuit)} ${monthSpan(list.map((e) => e.first).sort()[0], list.map((e) => e.last).sort().at(-1)!)}`)
    .join(", ");
}

function NextMatch() {
  const filters = useFilters();
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <SectionTitle id={id} title="Prepare the next match" text={filters.data?.events.length ? `Matches in the data: ${dataPeriod(filters.data.events)}` : undefined} />
      <QueryView
        query={filters}
        loading={<HomeSkeleton />}
        isEmpty={(f) => f.teams.length === 0}
        empty={<EmptyState title="No match data yet">The database is empty. The README explains how to load the match data or the fictional sample.</EmptyState>}
      >
        {(f) => {
          const homes = homeTeams(f.teams);
          return (
            <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-4", homes.length > 1 && "xl:grid-cols-2")}>
              {homes.map((t) => (
                <HomeTeam key={t.id} team={t} />
              ))}
            </div>
          );
        }}
      </QueryView>
    </section>
  );
}

const cardClass = "flex min-w-0 flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-border";
const blockTitle = "flex items-center gap-1.5 text-xs font-medium text-muted-foreground";
const textLink = "underline decoration-border underline-offset-2 hover:text-primary hover:decoration-primary";

/** One of our teams: how it stands, what stands out, and the way to the page for its next match. */
function HomeTeam({ team }: { team: S["TeamOption"] }) {
  const { params } = useScope();
  const q = useApi<S["TeamProfile"]>(`/teams/${encodeURIComponent(team.id)}`, params);
  const latest = q.data?.recent_matches[0];
  return (
    <article className={cn("fade-in", cardClass)} aria-label={team.name}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 className="flex min-w-0 items-center gap-2 text-lg font-semibold tracking-tight">
          <TeamLink id={team.id} name={team.name} className="truncate font-semibold" />
          <CircuitBadge circuit={team.circuit} />
        </h3>
        {latest && <span className="text-[11px] text-muted-foreground">Latest match: {date(latest.scheduled_start)}</span>}
      </div>
      <QueryView query={q} loading={<LoadingBlock rows={6} />} isEmpty={(d) => d.summary.maps === 0} empty={q.data && <NoMaps team={q.data.team} />}>
        {(d) => <HomeTeamBody d={d} />}
      </QueryView>
    </article>
  );
}

function HomeTeamBody({ d }: { d: S["TeamProfile"] }) {
  const { scope } = useScope();
  const s = d.summary;
  return (
    <div className="flex flex-col gap-4">
      <p className="tabular -mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px]">
        {/* With a map filter the series result would cover the other maps too. */}
        {!scope.map && (
          <span>
            Series{" "}
            <span className="font-semibold">
              {s.series_won}–{s.series_lost}
            </span>
          </span>
        )}
        <span>
          Maps{" "}
          <span className="font-semibold">
            {s.maps_won}–{s.maps - s.maps_won}
          </span>
        </span>
        <span>
          Rounds won <span className="font-semibold">{pct(s.round_win_rate, 1)}</span> of {num(s.rounds_played)}
        </span>
      </p>
      <NextOpponent d={d} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-4 sm:grid-cols-2">
        <div>
          <h4 className={blockTitle}>Latest results</h4>
          <ul className="mt-2 flex flex-col gap-1.5">
            {d.recent_matches.slice(0, 5).map((m) => (
              <ResultRow key={m.id} m={m} teamId={d.team.id} />
            ))}
          </ul>
        </div>
        <Flags d={d} />
      </div>
    </div>
  );
}

/** The other team of a match, seen from `teamId`. */
function opponentOf(m: S["MatchItem"], teamId: string) {
  const first = m.team1_id === teamId;
  return first ? { id: m.team2_id, name: m.team2_name, own: m.team1_score, other: m.team2_score } : { id: m.team1_id, name: m.team1_name, own: m.team2_score, other: m.team1_score };
}

function NextOpponent({ d }: { d: S["TeamProfile"] }) {
  const { withScope } = useScope();
  const router = useRouter();
  const us = d.team.id;
  const prep = (them: string) => `/prep?us=${encodeURIComponent(us)}&them=${encodeURIComponent(them)}`;
  const met = new Map<string, string>();
  for (const o of d.recent_matches.map((m) => opponentOf(m, us))) if (o.id && o.name) met.set(o.id, o.name);
  return (
    <div className="rounded-lg bg-primary/[0.06] p-3 ring-1 ring-primary/25">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-[13px] font-medium">Who do you play next?</span>
        <TeamPicker value={undefined} onChange={(them) => router.push(withScope(prep(them)))} exclude={us} label={`Next opponent of ${d.team.name}`} placeholder="Pick the opponent" className="w-full sm:w-56" />
      </div>
      {met.size > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="mr-0.5 text-muted-foreground">Latest opponents:</span>
          {[...met].slice(0, 5).map(([id, name]) => (
            <ScopedLink key={id} href={prep(id)} aria-label={`Prepare for ${name}`} className="rounded-md bg-card px-2 py-1 ring-1 ring-border hover:text-primary hover:ring-primary/50">
              {name}
            </ScopedLink>
          ))}
        </div>
      )}
    </div>
  );
}

function ResultRow({ m, teamId }: { m: S["MatchItem"]; teamId: string }) {
  const o = opponentOf(m, teamId);
  const won = m.winner_team_id ? m.winner_team_id === teamId : null;
  return (
    <li className="flex items-center gap-2 text-[13px]">
      <span className={cn("w-3.5 shrink-0 text-center text-[11px] font-bold", won === null ? "text-muted-foreground" : won ? "text-good" : "text-bad")}>
        <span aria-hidden>{won === null ? "–" : won ? "W" : "L"}</span>
        <span className="sr-only">{won === null ? "No result" : won ? "Won" : "Lost"}</span>
      </span>
      <ScopedLink href={`/matches/${m.id}`} aria-label={`Open the match ${o.own}–${o.other} against ${o.name ?? "an unknown team"}`} className="tabular shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs font-semibold hover:bg-primary/20 hover:text-primary">
        {o.own}–{o.other}
      </ScopedLink>
      <TeamLink id={o.id} name={o.name} className="min-w-0 truncate" />
      <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">{shortDate(m.scheduled_start)}</span>
    </li>
  );
}

const MAX_FLAGS = 4;

function Flags({ d }: { d: S["TeamProfile"] }) {
  const flags = d.strengths_weaknesses;
  const average = averageName(d.baseline_circuit);
  return (
    <div>
      <h4 className={blockTitle}>
        Clear strengths and weaknesses <InfoTip label="How strengths and weaknesses are found">{STRENGTH_METHOD}</InfoTip>
      </h4>
      {flags.length ? (
        <ul className="mt-2 flex flex-col gap-2">
          {flags.slice(0, MAX_FLAGS).map((f) => {
            const strong = f.verdict === "strength";
            const Icon = strong ? ArrowUpRight : ArrowDownRight;
            return (
              <li key={f.metric}>
                <div className="flex flex-wrap items-center gap-x-1.5 text-[13px]">
                  <span className={cn("inline-flex items-center gap-0.5 text-[11px] font-semibold", strong ? "text-good" : "text-bad")}>
                    <Icon className="size-3.5" aria-hidden />
                    {strong ? "Strength" : "Weakness"}
                  </span>
                  <span className="font-medium">{f.label}</span>
                </div>
                <div className="tabular mt-0.5 text-[11px] text-muted-foreground">
                  <span className="font-semibold text-foreground">{pct(f.rate, 1)}</span> of{" "}
                  <ScopedLink href={roundsHref(d.team.id, f.metric)} className={textLink}>
                    {num(f.n)} rounds
                  </ScopedLink>
                  , {average} {pct(f.baseline, 1)}
                </div>
              </li>
            );
          })}
          {flags.length > MAX_FLAGS && (
            <li className="text-[11px]">
              <ScopedLink href={`/teams/${encodeURIComponent(d.team.id)}`} className={textLink}>
                {num(flags.length - MAX_FLAGS)} more on the team page
              </ScopedLink>
            </li>
          )}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-pretty text-muted-foreground">
          No number is clearly above or below the {average} in {plural(d.summary.maps, "map")}. That is not a weakness. With more maps, smaller gaps would show.
        </p>
      )}
    </div>
  );
}

/** The filters leave nothing of this team: say why, and offer the way out. */
function NoMaps({ team }: { team: S["TeamInfo"] }) {
  const { scope, setParams } = useScope();
  const otherCircuit = scope.circuit !== "all" && team.circuit !== scope.circuit;
  return (
    <div className="flex flex-1 flex-col items-start gap-2.5 rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
      <p className="text-pretty">
        <span className="font-medium text-foreground">No maps in the current filters.</span>{" "}
        {otherCircuit
          ? `${team.name} plays in ${circuitName(team.circuit)}, and the filters show ${circuitName(scope.circuit)} only.`
          : team.first_seen && team.last_seen && `The matches of ${team.name} in the data run from ${date(team.first_seen)} to ${date(team.last_seen)}.`}
      </p>
      <Button size="sm" variant="outline" onClick={() => setParams({ circuit: null, event: null, map: null, date_from: null, date_to: null })}>
        <RotateCcw /> Show all matches
      </Button>
    </div>
  );
}

/* ───────────── all teams ───────────── */

const RECENT = 6;
const AGENTS = 14;
const moreLink = "inline-flex items-center gap-1 text-xs text-primary hover:underline";

function Overview({ d, withInvalid }: { d: S["OverviewOut"]; withInvalid: boolean }) {
  const k = d.kpis;
  return (
    <div className="flex flex-col gap-4">
      <StatGrid>
        <StatTile accent label="Series" value={num(k.series)} sub={k.first && k.last && monthSpan(k.first, k.last)} />
        <StatTile label="Maps played" value={num(k.games)} sub={withInvalid ? "including invalid games" : "valid games only"} />
        <StatTile label="Rounds" value={num(k.rounds)} sub={`${num(k.rounds / k.games, 1)} per map`} />
        <StatTile label="Teams" value={num(k.teams)} sub="with at least one map" />
        <StatTile label="Players" value={num(k.players)} sub="with at least one map" />
        <StatTile label="Kills" value={num(k.kills)} sub={`${num(k.rounds ? k.kills / k.rounds : null, 1)} per round`} />
      </StatGrid>

      <Insights insights={d.insights} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-5">
        <TopPlayers className="xl:col-span-3" d={d} />
        <Panel
          className="xl:col-span-2"
          title="Recent matches"
          action={
            <ScopedLink href="/matches" className={moreLink}>
              All matches <ArrowRight className="size-3" aria-hidden />
            </ScopedLink>
          }
          bodyClassName="p-2"
        >
          {d.recent_matches.slice(0, RECENT).map((m) => (
            <MatchRow key={m.id} m={m} compact />
          ))}
        </Panel>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-5">
        <div className="flex min-w-0 flex-col gap-4 xl:col-span-3">
          <MapPool d={d} withInvalid={withInvalid} />
          <TeamComparison teams={d.team_comparison} />
        </div>
        <AgentMeta className="xl:col-span-2" d={d} />
      </div>
    </div>
  );
}

/** Columns that fill the width for one to five lines. */
const INSIGHT_COLUMNS = ["", "", "md:grid-cols-2", "md:grid-cols-3", "md:grid-cols-2 xl:grid-cols-4", "md:grid-cols-2 xl:grid-cols-5"];

function Insights({ insights }: { insights: S["OverviewOut"]["insights"] }) {
  return (
    <Panel
      title="Scouting insights"
      info="Fixed rules look for the largest differences between maps, agents and teams. An observation is measured. A hypothesis is an interpretation to check on video. Most lines need at least three maps, agents or teams to compare, and a win rate is only named when it is clearly above 50%. Every map counts as two team-maps, one per team."
    >
      {insights.length > 0 && (
        <ul className={cn("grid grid-cols-[minmax(0,1fr)] gap-3", INSIGHT_COLUMNS[Math.min(insights.length, INSIGHT_COLUMNS.length - 1)])}>
          {insights.map((i) => (
            <li key={i.title} className="rounded-lg bg-muted/40 p-3 ring-1 ring-border">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <EvidenceBadge kind={i.kind} />
                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                  <SampleSize n={i.n} unit={i.unit} /> {i.unit}
                </span>
              </div>
              <h3 className="text-[13px] font-medium">{i.title}</h3>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{i.detail}</p>
            </li>
          ))}
        </ul>
      )}
      {insights.length < 3 && (
        <p className={cn("text-xs text-pretty text-muted-foreground", insights.length > 0 && "mt-3")}>
          {insights.length ? "Nothing else stands out" : "Nothing stands out"} in the current filters: there are fewer than three maps, agents or teams to compare, or no win rate is clearly above 50%.
        </p>
      )}
    </Panel>
  );
}

function TopPlayers({ d, className }: { d: S["OverviewOut"]; className?: string }) {
  return (
    <Panel
      className={className}
      title="Top players by ADR"
      description={`The highest average damage per round, among players with at least ${num(d.top_players_min_rounds)} rounds`}
      action={
        <ScopedLink href="/players" className={moreLink}>
          All players <ArrowRight className="size-3" aria-hidden />
        </ScopedLink>
      }
    >
      {d.top_players.length ? (
        <DataTable
          dense
          caption="Top players by ADR"
          rows={d.top_players}
          rowKey={(r) => r.player_id}
          columns={[
            {
              key: "name",
              header: "Player",
              cell: (r, i) => (
                <span className="flex items-baseline gap-2.5">
                  <span className="tabular w-4 shrink-0 text-right text-[11px] text-muted-foreground">{i + 1}</span>
                  <PlayerLink id={r.player_id} name={r.name} />
                </span>
              ),
            },
            {
              key: "team",
              header: "Latest team",
              info: "The team of the player's latest map in the current filters. The numbers cover all teams the player played for in these filters.",
              cell: (r) => <TeamLink id={r.team_id} name={r.team_name} className="text-xs font-normal text-muted-foreground" />,
            },
            { key: "rounds", header: "Rounds", align: "right", cell: (r) => num(r.rounds) },
            { key: "adr", header: "ADR", align: "right", info: "Average damage per round.", cell: (r) => <span className="font-semibold">{num(r.adr, 1)}</span> },
            { key: "kd", header: "K/D", align: "right", cell: (r) => num(r.kd, 2) },
            { key: "kast", header: "KAST", align: "right", info: "Share of rounds with a kill, an assist, survival, or a death that a teammate traded within 5 seconds.", cell: (r) => pct(r.kast) },
            { key: "fkpr", header: "FK/R", align: "right", info: "First kills per round.", cell: (r) => num(r.fkpr, 2) },
          ]}
        />
      ) : (
        <EmptyState title="No players to rank">
          Nobody has {num(d.top_players_min_rounds)} rounds in the current filters.{" "}
          <ScopedLink href="/players?min_rounds=0" className="text-primary underline-offset-2 hover:underline">
            See everyone who played
          </ScopedLink>
        </EmptyState>
      )}
    </Panel>
  );
}

function MapPool({ d, withInvalid }: { d: S["OverviewOut"]; withInvalid: boolean }) {
  return (
    <Panel
      title="Map pool"
      description="How often each map was played"
      info={`${withInvalid ? "All games in the current filters, including those marked invalid." : "Valid games in the current filters."} The table also shows how many rounds the attacking side won.`}
    >
      <ChartFrame
        chart={
          <ColumnChart
            data={d.map_frequency.map((m) => ({ ...m, label: mapName(m.map) }))}
            x="label"
            series={[{ key: "games", label: "Times played", color: SERIES[0] }]}
            height={220}
            allTicks
            tipLabel={(m) => (
              <>
                {m.label}
                <span className="block font-normal text-muted-foreground">
                  Attack wins {pct(m.atk_round_win_rate, 1)} of {num(m.rounds)} rounds
                </span>
              </>
            )}
          />
        }
        table={
          <MiniTable
            head={["Map", "Times played", "Rounds", "Won by attack"]}
            rows={d.map_frequency.map((m) => [<MapLink key={m.map} map={m.map} />, num(m.games), num(m.rounds), pct(m.atk_round_win_rate, 1)])}
          />
        }
      />
    </Panel>
  );
}

function TeamComparison({ teams }: { teams: S["OverviewOut"]["team_comparison"] }) {
  // Most teams stay below 80%, so the axis only goes to 100% when one of them does not.
  const top = teams.some((t) => Math.max(t.atk_round_win_rate ?? 0, t.def_round_win_rate ?? 0) > 0.8) ? 1 : 0.8;
  const share = (rate: number | null, n: number) => `${pct(rate, 1)} of ${num(n)}`;
  return (
    <Panel
      title="Team comparison"
      description={`Rounds won on attack and on defense, for the ${plural(teams.length, "team")} with the most maps`}
      info="Attack: rounds won ÷ rounds played on attack. Defense: the same on defense. The table shows how many rounds each rate is based on."
    >
      <ChartFrame
        legend={
          <span className="flex gap-3">
            <LegendItem color={SIDE.attacker} label="Attack" />
            <LegendItem color={SIDE.defender} label="Defense" />
          </span>
        }
        chart={
          <ColumnChart
            data={teams.map((t) => ({ name: t.name, atk: t.atk_round_win_rate, def: t.def_round_win_rate, atkRounds: t.atk_rounds, defRounds: t.def_rounds }))}
            x="name"
            series={[
              { key: "atk", label: "Attack", color: SIDE.attacker },
              { key: "def", label: "Defense", color: SIDE.defender },
            ]}
            fmt={(v) => pct(v)}
            yDomain={[0, top]}
            reference={{ value: 0.5, label: "Even" }}
            height={250}
            allTicks
            tipLabel={(t) => (
              <>
                {t.name}
                <span className="block font-normal text-muted-foreground">
                  {num(t.atkRounds)} attack and {num(t.defRounds)} defense rounds
                </span>
              </>
            )}
          />
        }
        table={
          <MiniTable
            head={["Team", "Maps won", "Rounds won", "Attack rounds", "Defense rounds", "Pistol rounds"]}
            rows={teams.map((t) => [
              <TeamLink key={t.team_id} id={t.team_id} name={t.name} />,
              `${num(t.maps_won)} of ${num(t.maps)}`,
              share(t.round_win_rate, t.rounds_played),
              share(t.atk_round_win_rate, t.atk_rounds),
              share(t.def_round_win_rate, t.def_rounds),
              share(t.pistol_win_rate, t.pistols_played),
            ])}
          />
        }
      />
    </Panel>
  );
}

function AgentMeta({ d, className }: { d: S["OverviewOut"]; className?: string }) {
  const agents = d.agent_meta.slice(0, AGENTS);
  return (
    <Panel
      // A short list keeps its own height instead of leaving half of the card empty.
      className={cn(className, agents.length < AGENTS && "xl:self-start")}
      title="Agent meta"
      description={`How often agents were picked, in ${num(d.kpis.games * 2)} line-ups`}
      info="A line-up is the five agents of one team on one map. The bar shows the share of line-ups with the agent, the small line how many picks that is and how many of them won the map. Both teams can pick the same agent, so an agent can have more picks than there are maps."
    >
      <BarList
        max={1}
        rows={agents.map((a) => ({
          key: a.agent,
          label: (
            <>
              {a.name} {a.role && <span className="text-[11px] text-muted-foreground">{a.role}</span>}
            </>
          ),
          sub: `${plural(a.picks, "pick")}, ${pct(a.win_rate)} won`,
          value: a.pick_rate,
          display: pct(a.pick_rate),
        }))}
      />
    </Panel>
  );
}

/* ───────────── before the data is there ───────────── */

function HomeSkeleton() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
      {[0, 1].map((i) => (
        <div key={i} className={cn(cardClass, "min-h-80")}>
          <LoadingBlock rows={7} />
        </div>
      ))}
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <StatGrid>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-[92px] animate-pulse rounded-xl bg-card ring-1 ring-border" />
        ))}
      </StatGrid>
      <div className={cn(cardClass, "min-h-44")}>
        <LoadingBlock rows={4} />
      </div>
    </div>
  );
}

/** The page before the browser takes over: the same blocks in the same places. */
export function OverviewFallback() {
  return (
    <div className="flex flex-col gap-8">
      <div>
        <SectionTitle title="Prepare the next match" />
        <HomeSkeleton />
      </div>
      <div>
        <SectionTitle title="All teams in the current filters" />
        <OverviewSkeleton />
      </div>
    </div>
  );
}
