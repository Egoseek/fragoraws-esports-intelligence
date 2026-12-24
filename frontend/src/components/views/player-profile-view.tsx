"use client";

import { Bot, Crosshair, Sparkles } from "lucide-react";
import { useState } from "react";
import { ChartFrame, MiniTable } from "@/components/charts/chart-frame";
import { LineTrend } from "@/components/charts/charts";
import { MapLink, ScopedLink, TeamLink } from "@/components/domain/links";
import { EvidenceBadge, SampleSize, SideDot } from "@/components/kit/badges";
import { BarList } from "@/components/kit/bar-list";
import { DataTable } from "@/components/kit/data-table";
import { PageHeader } from "@/components/kit/page-header";
import { Panel } from "@/components/kit/panel";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { useAgents } from "@/lib/agents";
import { date, num, pct, prettyId, shortDate, side } from "@/lib/format";
import { SERIES } from "@/lib/palette";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { cn } from "@/lib/utils";

export function PlayerProfileView({ id }: { id: string }) {
  const { params } = useScope();
  const q = useApi<S["PlayerProfile"]>(`/players/${encodeURIComponent(id)}`, params);
  return (
    <QueryView query={q} loading={<LoadingBlock rows={12} />}>
      {(d) => <PlayerProfile d={d} />}
    </QueryView>
  );
}

const TREND_METRICS = [
  { key: "adr", label: "ADR", fmt: (v: number) => num(v, 0) },
  { key: "kd", label: "K/D", fmt: (v: number) => num(v, 2) },
  { key: "kast", label: "KAST", fmt: (v: number) => pct(v) },
  { key: "fkpr", label: "First kills / round", fmt: (v: number) => num(v, 2) },
] as const;

function PlayerProfile({ d }: { d: S["PlayerProfile"] }) {
  const agents = useAgents();
  const t = d.totals;
  const [metric, setMetric] = useState<(typeof TREND_METRICS)[number]["key"]>("adr");
  const m = TREND_METRICS.find((x) => x.key === metric)!;
  const hasData = t.rounds > 0;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow={d.main_role ? `${d.main_role} · player profile` : "Player profile"}
        title={d.player.name}
        description={
          <>
            {d.player.latest_team_id ? <TeamLink id={d.player.latest_team_id} name={d.player.latest_team_name} /> : "No current team"} · seen {date(d.player.first_seen)} –{" "}
            {date(d.player.last_seen)}
            {d.player.other_names.length > 0 && <> · also played as {d.player.other_names.join(", ")}</>}
          </>
        }
      >
        {t.operator_rounds > 0 && (
          <Button asChild variant="outline" size="sm">
            <ScopedLink href={`/operator/${d.player.id}`}>
              <Crosshair /> Operator profile
            </ScopedLink>
          </Button>
        )}
        <Button asChild variant="outline" size="sm">
          <ScopedLink href={`/utility?player=${d.player.id}${d.player.latest_team_id ? `&team=${d.player.latest_team_id}` : ""}`}>
            <Sparkles /> Utility
          </ScopedLink>
        </Button>
        <Button asChild size="sm">
          <ScopedLink href={`/assistant?player=${d.player.id}`}>
            <Bot /> AI tendency report
          </ScopedLink>
        </Button>
      </PageHeader>

      {!hasData ? (
        <EmptyState title="No rounds for this player in the current scope">Reset or widen the filters in the bar above.</EmptyState>
      ) : (
        <>
          <StatGrid>
            <StatTile accent label="Rounds" value={num(t.rounds)} sub={`${t.maps} maps · ${pct(t.maps ? t.maps_won / t.maps : null)} won`} />
            <StatTile label="ADR" value={num(t.adr, 1)} sub={`${num(t.kills)} kills · ${num(t.deaths)} deaths`} />
            <StatTile label="K/D" value={num(t.kd, 2)} sub={`${num(t.kpr, 2)} kills per round`} />
            <StatTile label="KAST" value={pct(t.kast)} sub={`${pct(t.traded_death_pct)} of deaths traded`} />
            <StatTile label="Opening duels" value={pct(t.opening_win_rate)} sub={`${t.first_kills} FK · ${t.first_deaths} FD`} />
            <StatTile
              label="Final-blow headshots"
              value={pct(t.hs_kill_pct)}
              sub={`head hits ${pct(t.head_hit_pct)} of damage events`}
              info="Share of kills whose final damage event hit the head. GRID reports damage events rather than bullets, so this differs from in-game HS%."
            />
          </StatGrid>

          <div className="grid gap-4 xl:grid-cols-5">
            <Panel
              className="xl:col-span-2"
              title={`Tendencies vs other ${d.main_role ? `${d.main_role}s` : "players"}`}
              description="Where this player differs from the role average in the same scope"
              info="Compared with the average of all players whose most-played role matches, minimum 100 rounds. 'Higher' / 'lower' = more than 15% relative difference. These describe style, not quality."
            >
              {d.tendencies.length ? (
                <ul className="flex flex-col gap-2">
                  {d.tendencies.map((td) => {
                    const fmt = td.metric === "adr" ? (v: number) => num(v, 1) : td.value <= 1 && td.peer_value <= 1 ? (v: number) => pct(v, 1) : (v: number) => num(v, 2);
                    return (
                      <li key={td.metric} className="flex items-center gap-3 rounded-lg bg-muted/40 px-3 py-2 ring-1 ring-border">
                        <span
                          className={cn(
                            "w-16 shrink-0 text-[10.5px] font-bold tracking-wide uppercase",
                            td.direction === "similar" ? "text-muted-foreground" : "text-primary",
                          )}
                        >
                          {td.direction}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px]">{td.label}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {fmt(td.value)} vs {fmt(td.peer_value)} ({td.peer_group})
                          </div>
                        </div>
                        <span className="tabular text-xs text-muted-foreground">
                          {td.relative_diff > 0 ? "+" : ""}
                          {Math.round(td.relative_diff * 100)}%
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <EmptyState title="Not enough rounds">Tendencies need at least 100 rounds in scope and a known role.</EmptyState>
              )}
              <div className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
                <EvidenceBadge kind="observation" /> Measured differences; review VOD for the why.
              </div>
            </Panel>

            <Panel
              className="xl:col-span-3"
              title="Form by series"
              description="One point per series in scope"
              action={
                <div className="flex rounded-md p-0.5 ring-1 ring-border" role="radiogroup" aria-label="Trend metric">
                  {TREND_METRICS.map((x) => (
                    <button
                      key={x.key}
                      role="radio"
                      aria-checked={metric === x.key}
                      onClick={() => setMetric(x.key)}
                      className={cn("rounded px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground", metric === x.key && "bg-muted text-foreground")}
                    >
                      {x.label}
                    </button>
                  ))}
                </div>
              }
            >
              {d.trend.length >= 2 ? (
                <ChartFrame
                  chart={
                    <LineTrend
                      data={d.trend.map((p) => ({ ...p, label: `${shortDate(p.date)} vs ${p.opponent ?? "?"}` }))}
                      x="label"
                      series={[{ key: metric, label: m.label, color: SERIES[0] }]}
                      fmt={m.fmt}
                      xFmt={(v) => String(v).split(" vs ")[0]}
                      reference={t[metric] !== null && t[metric] !== undefined ? { value: t[metric] as number, label: "Avg" } : undefined}
                      height={260}
                    />
                  }
                  table={
                    <MiniTable
                      head={["Series", "Rounds", "ADR", "K/D", "KAST", "FK/R"]}
                      rows={d.trend.map((p) => [
                        <ScopedLink key={p.series_id} href={`/matches/${p.series_id}`} className="hover:text-primary hover:underline">
                          {shortDate(p.date)} vs {p.opponent ?? "?"}
                        </ScopedLink>,
                        num(p.rounds),
                        num(p.adr, 1),
                        num(p.kd, 2),
                        pct(p.kast),
                        num(p.fkpr, 2),
                      ])}
                    />
                  }
                />
              ) : (
                <EmptyState title="Not enough series for a trend" />
              )}
            </Panel>
          </div>

          <Panel
            className="w-full"
            title="Clutches"
            description="Win rate when left as the last player on a team, by opponents alive at that moment"
            info="Counted once per round, when this player becomes the last one alive. 1vX uses the opponents alive at that moment. Won means the team won the round. Compare with the league rate, not with 50%."
          >
            {d.clutch.every((row) => row.player.n === 0) ? (
              <EmptyState title="No clutch situations in this scope" />
            ) : (
              <DataTable
                dense
                rows={d.clutch}
                rowKey={(row) => String(row.opponents)}
                columns={[
                  { key: "situation", header: "Situation", sort: (row) => row.opponents, cell: (row) => `1v${row.opponents}` },
                  { key: "won", header: "Won", align: "right", sort: (row) => row.player.successes, cell: (row) => `${num(row.player.successes)} of ${num(row.player.n)}` },
                  { key: "win-rate", header: "Win rate", align: "right", sort: (row) => row.player.rate, cell: (row) => pct(row.player.rate, 1) },
                  { key: "league-rate", header: "League rate", align: "right", sort: (row) => row.league.rate, cell: (row) => pct(row.league.rate, 1) },
                  { key: "sample", header: "Sample", align: "right", sort: (row) => row.player.n, cell: (row) => <SampleSize n={row.player.n} unit="clutches" /> },
                  {
                    key: "verdict",
                    header: "Compared with league",
                    cell: (row) => row.opponents >= 4 ? "–" : ({
                      above: "Above league",
                      below: "Below league",
                      inconclusive: "No clear difference",
                      insufficient: "Too few",
                    }[row.verdict]),
                  },
                ]}
              />
            )}
          </Panel>

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title="Agent pool" bodyClassName="pt-2">
              <DataTable
                dense
                rows={d.agents}
                rowKey={(r) => r.agent_id ?? "none"}
                defaultSort="rounds"
                columns={[
                  { key: "agent", header: "Agent", sort: (r) => r.agent_name, cell: (r) => <span className="font-medium">{r.agent_name ?? "Unknown"}</span> },
                  { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => num(r.rounds) },
                  { key: "win", header: "Map win", align: "right", sort: (r) => r.win_rate, cell: (r) => `${pct(r.win_rate)} (${r.maps})` },
                  { key: "adr", header: "ADR", align: "right", sort: (r) => r.adr, cell: (r) => num(r.adr, 1) },
                  { key: "kd", header: "K/D", align: "right", sort: (r) => r.kd, cell: (r) => num(r.kd, 2) },
                  { key: "kast", header: "KAST", align: "right", sort: (r) => r.kast, cell: (r) => pct(r.kast) },
                  { key: "fkpr", header: "FK/R", align: "right", sort: (r) => r.fkpr, cell: (r) => num(r.fkpr, 2) },
                ]}
              />
            </Panel>
            <Panel title="Map performance" bodyClassName="pt-2">
              <DataTable
                dense
                rows={d.maps}
                rowKey={(r) => r.map}
                defaultSort="rounds"
                columns={[
                  { key: "map", header: "Map", sort: (r) => r.map, cell: (r) => <MapLink map={r.map} /> },
                  { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => num(r.rounds) },
                  { key: "win", header: "Map win", align: "right", sort: (r) => r.win_rate, cell: (r) => `${pct(r.win_rate)} (${r.maps})` },
                  { key: "adr", header: "ADR", align: "right", sort: (r) => r.adr, cell: (r) => num(r.adr, 1) },
                  { key: "kd", header: "K/D", align: "right", sort: (r) => r.kd, cell: (r) => num(r.kd, 2) },
                  { key: "kast", header: "KAST", align: "right", sort: (r) => r.kast, cell: (r) => pct(r.kast) },
                  { key: "fkpr", header: "FK/R", align: "right", sort: (r) => r.fkpr, cell: (r) => num(r.fkpr, 2) },
                ]}
              />
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Attack vs defense">
              <div className="grid grid-cols-2 gap-3">
                {d.sides
                  .filter((s) => s.side)
                  .map((s) => (
                    <div key={s.side} className="rounded-lg bg-muted/40 p-3 ring-1 ring-border">
                      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold">
                        <SideDot side={s.side} /> {side(s.side)}
                        <SampleSize n={s.rounds} className="ml-auto" />
                      </div>
                      <dl className="grid grid-cols-2 gap-y-1 text-xs">
                        <dt className="text-muted-foreground">ADR</dt>
                        <dd className="tabular text-right">{num(s.adr, 1)}</dd>
                        <dt className="text-muted-foreground">K/D</dt>
                        <dd className="tabular text-right">{num(s.kd, 2)}</dd>
                        <dt className="text-muted-foreground">KAST</dt>
                        <dd className="tabular text-right">{pct(s.kast)}</dd>
                        <dt className="text-muted-foreground">Round win</dt>
                        <dd className="tabular text-right">{pct(s.round_win_rate)}</dd>
                        <dt className="text-muted-foreground">Operator rounds</dt>
                        <dd className="tabular text-right">{pct(s.operator_round_share)}</dd>
                      </dl>
                    </div>
                  ))}
              </div>
            </Panel>
            <Panel title="Weapons" description="Kills by weapon (final blow)">
              <BarList
                rows={d.weapons.slice(0, 8).map((w) => ({
                  key: w.weapon,
                  label: prettyId(w.weapon),
                  sub: `${pct(w.kills ? w.headshots / w.kills : null)} final-blow HS · ${w.first_kills} FK`,
                  value: w.kills,
                  display: num(w.kills),
                }))}
              />
            </Panel>
            <Panel title="Abilities" description="Casts per round on that agent">
              <BarList
                rows={d.abilities.slice(0, 8).map((a, i) => ({
                  key: `${a.agent_id}-${a.ability}-${i}`,
                  label: prettyId(a.ability),
                  sub: `${agents.name(a.agent_id)} · ${num(a.casts)} casts`,
                  value: a.per_round,
                  display: num(a.per_round, 2),
                }))}
              />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
