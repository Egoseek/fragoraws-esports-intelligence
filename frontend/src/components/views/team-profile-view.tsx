"use client";

import { Bot, GitCompareArrows, Sparkles } from "lucide-react";
import { MapLink, PlayerLink, ScopedLink } from "@/components/domain/links";
import { MatchRow } from "@/components/domain/match-row";
import { Delta, EvidenceBadge, Pill, SampleSize } from "@/components/kit/badges";
import { BarList, RateMeter } from "@/components/kit/bar-list";
import { DataTable } from "@/components/kit/data-table";
import { PageHeader } from "@/components/kit/page-header";
import { Panel } from "@/components/kit/panel";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { useAgents } from "@/lib/agents";
import { buyType, date, mapName, num, pct, shortDate, signedPct, winType } from "@/lib/format";
import { ROUND_METRICS, STRENGTH_METHOD } from "@/lib/metrics";
import { SERIES, SIDE } from "@/lib/palette";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { siteNote } from "@/lib/sites";
import { cn } from "@/lib/utils";

export function TeamProfileView({ id }: { id: string }) {
  const { params } = useScope();
  const q = useApi<S["TeamProfile"]>(`/teams/${encodeURIComponent(id)}`, params);
  return (
    <QueryView query={q} loading={<LoadingBlock rows={12} />}>
      {(d) => <TeamProfile d={d} />}
    </QueryView>
  );
}

const BUY_ORDER = ["pistol", "eco", "semi-eco", "semi-buy", "full-buy"];

function TeamProfile({ d }: { d: S["TeamProfile"] }) {
  const { withScope } = useScope();
  const agents = useAgents();
  const s = d.summary;
  const m = d.round_metrics;
  const base = d.baseline_metrics;
  const hasData = s.maps > 0;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow={d.team.circuit === "gc" ? "Game Changers" : d.team.circuit === "vct" ? "VCT" : "Team"}
        title={d.team.name}
        description={
          <>
            Seen {date(d.team.first_seen)} – {date(d.team.last_seen)}
            {d.team.other_names.length > 0 && <> · also listed as {d.team.other_names.join(", ")}</>}
          </>
        }
      >
        <Button asChild variant="outline" size="sm">
          <ScopedLink href={`/teams/compare?a=${d.team.id}`}>
            <GitCompareArrows /> Compare
          </ScopedLink>
        </Button>
        <Button asChild variant="outline" size="sm">
          <ScopedLink href={`/utility?team=${d.team.id}`}>
            <Sparkles /> Utility
          </ScopedLink>
        </Button>
        <Button asChild size="sm">
          <ScopedLink href={`/assistant?team=${d.team.id}`}>
            <Bot /> AI scouting report
          </ScopedLink>
        </Button>
      </PageHeader>

      {!hasData ? (
        <EmptyState title="No games for this team in the current scope">Reset or widen the filters in the bar above.</EmptyState>
      ) : (
        <>
          <StatGrid>
            <StatTile accent label="Series record" value={`${s.series_won}–${s.series_lost}`} sub="valid series in scope" />
            <StatTile label="Maps" value={`${s.maps_won}–${s.maps - s.maps_won}`} sub={`${pct(s.map_win_rate)} map win rate`} />
            <StatTile label="Round win rate" value={pct(s.round_win_rate, 1)} sub={`${num(s.rounds_played)} rounds`} />
            <StatTile label="Attack" value={pct(s.atk_round_win_rate, 1)} sub={`${num(s.atk_rounds)} rounds · league ${pct(base.atk_round_win?.rate, 1)}`} />
            <StatTile label="Defense" value={pct(s.def_round_win_rate, 1)} sub={`${num(s.def_rounds)} rounds · league ${pct(base.def_round_win?.rate, 1)}`} />
            <StatTile label="Pistol rounds" value={pct(s.pistol_win_rate)} sub={`${num(s.pistols_played)} pistols`} />
          </StatGrid>

          <div className="grid gap-4 xl:grid-cols-5">
            <Panel className="xl:col-span-2" title="Strengths & weaknesses" description="Statistically separated from the league in this scope" info={STRENGTH_METHOD}>
              {d.strengths_weaknesses.length ? (
                <ul className="flex flex-col gap-2">
                  {d.strengths_weaknesses.map((sw) => (
                    <li key={sw.metric} className="flex items-center gap-3 rounded-lg bg-muted/40 px-3 py-2.5 ring-1 ring-border">
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 text-[10.5px] font-bold tracking-wide uppercase ring-1",
                          sw.verdict === "strength" ? "text-good ring-good/30" : "text-bad ring-bad/30",
                        )}
                      >
                        {sw.verdict}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium">{sw.label}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {pct(sw.rate, 1)} vs league {pct(sw.baseline, 1)}
                        </div>
                      </div>
                      <Delta value={sw.delta}>{signedPct(sw.delta, 1)}</Delta>
                      <SampleSize n={sw.n} />
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No metric separates from the league">
                  With {num(s.rounds_played)} rounds in scope, none of the round metrics is distinguishable from league average at 90% confidence. This is not evidence of weakness.
                </EmptyState>
              )}
              <div className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
                <EvidenceBadge kind="observation" /> Rates are measured; causes are not inferred.
              </div>
            </Panel>

            <Panel className="xl:col-span-3" title="Round metrics vs league" description="Team rate, sample size and league rate for the same scope" bodyClassName="pt-2">
              <DataTable
                dense
                rows={ROUND_METRICS.filter((rm) => m[rm.key])}
                rowKey={(r) => r.key}
                columns={[
                  { key: "label", header: "Metric", cell: (r) => <span title={r.def}>{r.label}</span> },
                  {
                    key: "rate",
                    header: "Team",
                    align: "right",
                    cell: (r) => (
                      <span className="inline-flex items-center gap-2">
                        <RateMeter value={m[r.key].rate} baseline={base[r.key]?.rate} />
                        <span className="w-12">{pct(m[r.key].rate, 1)}</span>
                      </span>
                    ),
                  },
                  { key: "n", header: "n", align: "right", cell: (r) => <span className="text-muted-foreground">{num(m[r.key].n)}</span> },
                  { key: "base", header: "League", align: "right", cell: (r) => <span className="text-muted-foreground">{pct(base[r.key]?.rate, 1)}</span> },
                  {
                    key: "delta",
                    header: "Δ",
                    align: "right",
                    cell: (r) => {
                      const t = m[r.key].rate;
                      const b = base[r.key]?.rate;
                      const v = t !== null && b !== null && b !== undefined ? t - b : null;
                      const significant = d.strengths_weaknesses.some((sw) => sw.metric === r.key);
                      return (
                        <Delta value={v} muted={!significant}>
                          {signedPct(v, 1)}
                        </Delta>
                      );
                    },
                  },
                ]}
              />
              <p className="mt-2 text-[11px] text-muted-foreground">
                Bar = team rate; tick = league rate. Differences are coloured only when statistically separated (see strengths &amp; weaknesses). Hover a metric name for its definition.
              </p>
            </Panel>
          </div>

          <Panel title="Map performance" description="Per-map record and side balance" bodyClassName="pt-2">
            <DataTable
              rows={d.maps}
              rowKey={(r) => r.map}
              defaultSort="maps"
              dense
              columns={[
                { key: "map", header: "Map", sort: (r) => r.map, cell: (r) => <MapLink map={r.map} /> },
                { key: "maps", header: "Played", align: "right", sort: (r) => r.maps, cell: (r) => `${r.maps_won}–${r.maps - r.maps_won}` },
                {
                  key: "mapwin",
                  header: "Map win",
                  align: "right",
                  sort: (r) => r.map_win_rate,
                  cell: (r) => (
                    <span className="inline-flex items-center gap-2">
                      <RateMeter value={r.map_win_rate} baseline={0.5} />
                      {pct(r.map_win_rate)}
                    </span>
                  ),
                },
                { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds_played, cell: (r) => num(r.rounds_played) },
                { key: "rwin", header: "Round win", align: "right", sort: (r) => r.round_win_rate, cell: (r) => pct(r.round_win_rate, 1) },
                {
                  key: "atk",
                  header: "Attack",
                  align: "right",
                  sort: (r) => r.atk_round_win_rate,
                  cell: (r) => (
                    <span className="inline-flex items-center gap-2">
                      <RateMeter value={r.atk_round_win_rate} baseline={0.5} color={SIDE.attacker} />
                      {pct(r.atk_round_win_rate, 1)}
                    </span>
                  ),
                },
                {
                  key: "def",
                  header: "Defense",
                  align: "right",
                  sort: (r) => r.def_round_win_rate,
                  cell: (r) => (
                    <span className="inline-flex items-center gap-2">
                      <RateMeter value={r.def_round_win_rate} baseline={0.5} color={SIDE.defender} />
                      {pct(r.def_round_win_rate, 1)}
                    </span>
                  ),
                },
                { key: "pistol", header: "Pistol", align: "right", sort: (r) => r.pistol_win_rate, cell: (r) => `${pct(r.pistol_win_rate)} (${r.pistols_played})` },
                { key: "plant", header: "Plant rate", align: "right", sort: (r) => r.plant_rate, cell: (r) => pct(r.plant_rate) },
              ]}
            />
          </Panel>

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Economy" description="Round win rate by own buy" info="Buy type from the team's total loadout value at the end of the buy phase: eco < 5k, semi-eco < 10k, semi-buy < 20k, full buy ≥ 20k. Pistol = 1st and 13th rounds played. GRID has no purchase events, so this is a loadout-based approximation.">
              <BarList
                max={1}
                reference={0.5}
                referenceLabel="50% reference"
                rows={[...d.economy]
                  .sort((a, b) => BUY_ORDER.indexOf(String(a.buy)) - BUY_ORDER.indexOf(String(b.buy)))
                  .map((e) => ({ key: String(e.buy), label: buyType(String(e.buy)), sub: `${e.won}/${e.n} rounds`, value: e.rate, display: pct(e.rate) }))}
              />
            </Panel>
            <Panel title="How rounds end" description="Win condition in rounds won and lost">
              <div className="flex flex-col gap-4">
                {(["won", "lost"] as const).map((k) => {
                  const list = d.win_types[k];
                  const total = list.reduce((a, b) => a + b.n, 0);
                  return (
                    <div key={k}>
                      <div className="mb-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                        Rounds {k} · {num(total)}
                      </div>
                      <BarList
                        max={1}
                        rows={list.map((w) => ({
                          key: String(w.win_type),
                          label: winType(String(w.win_type)),
                          value: total ? w.n / total : null,
                          display: pct(total ? w.n / total : null),
                          title: `${w.n} rounds`,
                          color: k === "won" ? SERIES[0] : SERIES[1],
                        }))}
                      />
                    </div>
                  );
                })}
              </div>
            </Panel>
            <Panel
              title="Plant sites on attack"
              description="Plants per site, with post-plant round win rate"
              info={siteNote(d.sites.attack.every((x) => /^[A-C]$/.test(x.site)) ? "callout" : "positional")}
            >
              {d.sites.attack.length ? (
                <div className="scrollbar-thin flex max-h-80 flex-col gap-3 overflow-y-auto pr-1">
                  {Object.entries(groupBy(d.sites.attack, (x) => x.map)).map(([map, list]) => {
                    const total = list.reduce((a, b) => a + b.n, 0);
                    return (
                      <div key={map}>
                        <div className="mb-1.5 text-xs font-medium">
                          {mapName(map)} <span className="text-muted-foreground">· {total} plants</span>
                        </div>
                        <BarList
                          max={1}
                          barHeight={6}
                          rows={list.map((x) => ({
                            key: x.site,
                            label: `Site ${x.site}`,
                            sub: `${pct(x.n / total)} of plants`,
                            value: x.rate,
                            display: pct(x.rate),
                            title: `${x.won} of ${x.n} post-plant rounds won`,
                          }))}
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState title="No plants in scope" />
              )}
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Compositions" description="Most-played five-agent lineups per map" bodyClassName="pt-2">
              <div className="scrollbar-thin flex max-h-96 flex-col gap-1.5 overflow-y-auto pr-1">
                {d.compositions.slice(0, 24).map((c, i) => (
                  <div key={i} className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-accent/30">
                    <span className="w-16 shrink-0 text-xs font-medium">{mapName(c.map)}</span>
                    <div className="flex min-w-0 flex-1 flex-wrap gap-1">
                      {c.composition.map((a) => (
                        <Pill key={a}>{agents.name(a)}</Pill>
                      ))}
                    </div>
                    <span className="tabular shrink-0 text-xs text-muted-foreground">
                      {c.won}–{c.played - c.won}
                    </span>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel title="Agent pool" description="Maps each agent was fielded, with win rate">
              <BarList
                rows={d.agents.slice(0, 12).map((a) => ({
                  key: a.agent_id,
                  label: a.name,
                  sub: `${a.role ?? "–"} · ${pct(a.picks ? a.wins / a.picks : null)} win`,
                  value: a.picks,
                  display: num(a.picks),
                }))}
              />
            </Panel>
          </div>

          <Panel title="Roster" description="Players who appeared for this team in scope" bodyClassName="pt-2">
            <DataTable
              rows={d.roster}
              rowKey={(r) => r.player_id}
              rowHref={(r) => withScope(`/players/${r.player_id}`)}
              defaultSort="rounds"
              dense
              columns={[
                { key: "name", header: "Player", sort: (r) => r.name.toLowerCase(), cell: (r) => <PlayerLink id={r.player_id} name={r.name} /> },
                {
                  key: "agents",
                  header: "Agents",
                  cell: (r) => (
                    <span className="text-xs text-muted-foreground">
                      {(r.agents ?? [])
                        .slice(0, 4)
                        .map((a) => agents.name(a))
                        .join(", ")}
                    </span>
                  ),
                },
                { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => num(r.rounds) },
                { key: "adr", header: "ADR", align: "right", sort: (r) => r.adr, cell: (r) => num(r.adr, 1) },
                { key: "kd", header: "K/D", align: "right", sort: (r) => r.kd, cell: (r) => num(r.kd, 2) },
                { key: "kast", header: "KAST", align: "right", sort: (r) => r.kast, cell: (r) => pct(r.kast) },
                { key: "fkpr", header: "FK/R", align: "right", sort: (r) => r.fkpr, cell: (r) => num(r.fkpr, 2) },
                { key: "fdpr", header: "FD/R", align: "right", sort: (r) => r.fdpr, cell: (r) => num(r.fdpr, 2) },
                { key: "op", header: "Op rounds", align: "right", sort: (r) => r.operator_rounds, cell: (r) => num(r.operator_rounds) },
              ]}
            />
          </Panel>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Recent form" description="Last 15 maps, newest first">
              <div className="flex flex-col gap-1">
                {d.form.map((f) => (
                  <ScopedLink key={f.game_id} href={`/games/${f.game_id}`} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-[13px] hover:bg-accent/30">
                    <span className={cn("w-4 text-center text-[11px] font-bold", f.won ? "text-good" : "text-bad")}>{f.won ? "W" : "L"}</span>
                    <span className="tabular w-12 text-xs font-semibold">
                      {f.score}–{f.opp_score}
                    </span>
                    <span className="w-16 text-xs">{mapName(f.map)}</span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">vs {f.opponent_name}</span>
                    <span className="text-[11px] text-muted-foreground">{shortDate(f.scheduled_start)}</span>
                  </ScopedLink>
                ))}
              </div>
            </Panel>
            <Panel title="Recent series" bodyClassName="p-2">
              {d.recent_matches.map((mm) => (
                <MatchRow key={mm.id} m={mm} focusTeam={d.team.id} compact />
              ))}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

function groupBy<T>(xs: T[], f: (x: T) => string): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const x of xs) (out[f(x)] ??= []).push(x);
  return out;
}
