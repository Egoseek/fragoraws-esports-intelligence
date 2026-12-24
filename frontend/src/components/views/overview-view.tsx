"use client";

import { ArrowRight } from "lucide-react";
import { ChartFrame, LegendItem, MiniTable } from "@/components/charts/chart-frame";
import { ColumnChart } from "@/components/charts/charts";
import { PlayerLink, ScopedLink, TeamLink } from "@/components/domain/links";
import { MatchRow } from "@/components/domain/match-row";
import { EvidenceBadge, SampleSize } from "@/components/kit/badges";
import { BarList } from "@/components/kit/bar-list";
import { DataTable } from "@/components/kit/data-table";
import { Panel } from "@/components/kit/panel";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import type { S } from "@/lib/api";
import { compact, date, mapName, num, pct } from "@/lib/format";
import { SERIES, SIDE } from "@/lib/palette";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";

export function OverviewView() {
  const { params } = useScope();
  const q = useApi<S["OverviewOut"]>("/overview", params);
  return (
    <QueryView
      query={q}
      loading={<OverviewSkeleton />}
      isEmpty={(d) => d.kpis.games === 0}
      empty={<EmptyState title="No games in this scope">No ingested games match the current filters. Widen the date range or reset the filters.</EmptyState>}
    >
      {(d) => <Overview d={d} />}
    </QueryView>
  );
}

function Overview({ d }: { d: S["OverviewOut"] }) {
  const k = d.kpis;
  return (
    <div className="flex flex-col gap-4">
      <StatGrid>
        <StatTile accent label="Series" value={num(k.series)} sub={`${date(k.first)} – ${date(k.last)}`} />
        <StatTile label="Maps played" value={num(k.games)} sub="GRID-valid games in scope" />
        <StatTile label="Rounds" value={compact(k.rounds)} sub={`${num(k.rounds)} rounds analysed`} />
        <StatTile label="Teams" value={num(k.teams)} />
        <StatTile label="Players" value={num(k.players)} />
        <StatTile label="Kills logged" value={compact(k.kills)} sub="with time, weapon and position" />
      </StatGrid>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel
          className="xl:col-span-3"
          title="Map pool"
          description="Maps played in scope"
          info="Count of GRID-valid games per map. Attack round-win rate is the share of rounds won by the attacking side on that map."
        >
          <ChartFrame
            chart={
              <ColumnChart
                data={d.map_frequency.map((m) => ({ ...m, label: mapName(m.map) }))}
                x="label"
                series={[{ key: "games", label: "Games", color: SERIES[0] }]}
                height={420}
                allTicks
              />
            }
            table={
              <MiniTable
                head={["Map", "Games", "Rounds", "Attack round win"]}
                rows={d.map_frequency.map((m) => [mapName(m.map), num(m.games), num(m.rounds), pct(m.atk_round_win_rate, 1)])}
              />
            }
          />
        </Panel>
        <Panel className="xl:col-span-2" title="Scouting insights" description="Generated from the data in scope" info="Each line is computed by a deterministic rule. Observations are direct measurements; hypotheses are interpretations worth checking on VOD.">
          {d.insights.length ? (
            <ul className="flex flex-col gap-3">
              {d.insights.map((i, idx) => (
                <li key={idx} className="rounded-lg bg-muted/40 p-3 ring-1 ring-border">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <EvidenceBadge kind={i.kind} />
                    <SampleSize n={i.n} />
                  </div>
                  <div className="text-[13px] font-medium">{i.title}</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{i.detail}</p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No insights">Not enough data in scope to state anything with confidence.</EmptyState>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel
          className="xl:col-span-3"
          title="Top players"
          description={`Ranked by ADR, minimum ${d.top_players_min_rounds} rounds`}
          action={
            <ScopedLink href="/players" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
              All players <ArrowRight className="size-3" />
            </ScopedLink>
          }
          bodyClassName="p-0 px-4 pb-4"
        >
          <DataTable
            rows={d.top_players}
            rowKey={(r) => r.player_id}
            defaultSort="adr"
            dense
            columns={[
              { key: "rank", header: "#", cell: (_, i) => <span className="text-muted-foreground">{i + 1}</span> },
              {
                key: "name",
                header: "Player",
                sort: (r) => r.name.toLowerCase(),
                cell: (r) => (
                  <div className="flex flex-col">
                    <PlayerLink id={r.player_id} name={r.name} />
                    <span className="text-[11px] text-muted-foreground">{r.team_name ?? "–"}</span>
                  </div>
                ),
              },
              { key: "rounds", header: "Rnds", align: "right", sort: (r) => r.rounds, cell: (r) => num(r.rounds) },
              { key: "adr", header: "ADR", align: "right", sort: (r) => r.adr, cell: (r) => num(r.adr, 1) },
              { key: "kd", header: "K/D", align: "right", sort: (r) => r.kd, cell: (r) => num(r.kd, 2) },
              { key: "kast", header: "KAST", align: "right", sort: (r) => r.kast, cell: (r) => pct(r.kast) },
              { key: "fkpr", header: "FK/R", align: "right", sort: (r) => r.fkpr, cell: (r) => num(r.fkpr, 2) },
            ]}
          />
        </Panel>
        <Panel
          className="xl:col-span-2"
          title="Recent matches"
          action={
            <ScopedLink href="/matches" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
              All matches <ArrowRight className="size-3" />
            </ScopedLink>
          }
          bodyClassName="p-2"
        >
          <div className="flex flex-col">
            {d.recent_matches.map((m) => (
              <MatchRow key={m.id} m={m} />
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel
          className="xl:col-span-3"
          title="Team comparison"
          description="Most active teams in scope: round-win rate by side"
          info="Attack/defense round-win rate = rounds won on that side ÷ rounds played on that side. Teams are the eight with the most maps in scope."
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
                data={d.team_comparison.map((t) => ({ name: t.name, atk: t.atk_round_win_rate, def: t.def_round_win_rate }))}
                x="name"
                series={[
                  { key: "atk", label: "Attack", color: SIDE.attacker },
                  { key: "def", label: "Defense", color: SIDE.defender },
                ]}
                fmt={(v) => pct(v)}
                yDomain={[0, 1]}
                reference={{ value: 0.5, label: "Even" }}
                height={340}
                allTicks
              />
            }
            table={
              <MiniTable
                head={["Team", "Maps", "Map win", "Round win", "Attack", "Defense", "Pistol"]}
                rows={d.team_comparison.map((t) => [
                  <TeamLink key={t.team_id} id={t.team_id} name={t.name} />,
                  num(t.maps),
                  pct(t.map_win_rate),
                  pct(t.round_win_rate, 1),
                  pct(t.atk_round_win_rate, 1),
                  pct(t.def_round_win_rate, 1),
                  pct(t.pistol_win_rate),
                ])}
              />
            }
          />
        </Panel>
        <Panel className="xl:col-span-2" title="Agent meta" description="Pick rate per map-team slot (top 10)" info="Pick rate = games in which a team fielded the agent ÷ team-games in scope. Win rate shown in the sub-line.">
          <BarList
            rows={d.agent_meta.slice(0, 10).map((a) => ({
              key: a.agent,
              label: a.name,
              sub: `${a.role ?? "Unknown role"} · ${pct(a.win_rate)} win`,
              value: a.pick_rate,
              display: pct(a.pick_rate),
              title: `${a.picks} picks, ${a.wins} wins`,
            }))}
            max={1}
          />
        </Panel>
      </div>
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
      <div className="grid gap-4 xl:grid-cols-5">
        <div className="h-80 rounded-xl bg-card p-4 ring-1 ring-border xl:col-span-3">
          <LoadingBlock rows={6} />
        </div>
        <div className="h-80 rounded-xl bg-card p-4 ring-1 ring-border xl:col-span-2">
          <LoadingBlock rows={6} />
        </div>
      </div>
    </div>
  );
}
