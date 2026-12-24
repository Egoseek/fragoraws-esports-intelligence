"use client";

import { ArrowLeft, Info, User, X } from "lucide-react";
import { useMemo, useState } from "react";
import { ChartFrame, LegendItem, MiniTable } from "@/components/charts/chart-frame";
import { ColumnChart } from "@/components/charts/charts";
import { MapPlot, type PlotPoint } from "@/components/charts/map-plot";
import { PlayerLink, ScopedLink, TeamLink } from "@/components/domain/links";
import { TeamPicker } from "@/components/domain/team-picker";
import { SampleSize, SideDot } from "@/components/kit/badges";
import { BarList } from "@/components/kit/bar-list";
import { DataTable } from "@/components/kit/data-table";
import { PageHeader } from "@/components/kit/page-header";
import { Panel } from "@/components/kit/panel";
import { Segmented } from "@/components/kit/segmented";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { S } from "@/lib/api";
import { mapName, num, pct, prettyId } from "@/lib/format";
import { SERIES, SIDE } from "@/lib/palette";
import { useApi, useFilters } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { ZONE_NOTE } from "@/lib/sites";

const OP_DEF =
  "Operator round = the player held an Operator when the buy phase ended (inventory snapshot). Op kills come from kill events with the Operator. Deaths in Operator rounds are an upper bound for Operator losses: the feed has no per-death inventory.";

type KillSide = "all" | "attacker" | "defender";

function killPoints(ks: S["OpKill"][], names?: Map<string, string>): PlotPoint[] {
  return ks.map((k) => ({
    x: k.killer_x,
    y: k.killer_y,
    x2: k.victim_x,
    y2: k.victim_y,
    color: k.killer_side === "attacker" ? SIDE.attacker : SIDE.defender,
    r: k.is_first_kill ? 4.5 : 3.2,
    tip: (
      <div>
        <div className="font-medium">
          {k.killer_id && names?.get(k.killer_id) ? `${names.get(k.killer_id)} · ` : ""}
          {k.killer_side === "attacker" ? "Attack" : "Defense"}
          {k.is_first_kill && " · first kill"}
        </div>
        <div className="text-muted-foreground">
          {k.killer_zone ?? "?"} → {k.victim_zone ?? "?"}
          {k.t_ms !== null && ` · ${Math.round(k.t_ms / 1000)}s`}
        </div>
      </div>
    ),
  }));
}

/* ───────────────────────── league view ───────────────────────── */

export function OperatorView() {
  const { params, searchParams, setParams } = useScope();
  const team = searchParams.get("team") ?? undefined;
  const minParam = Number(searchParams.get("min_op_rounds") ?? 20);
  const minOp = Number.isFinite(minParam) && minParam >= 1 ? Math.min(1000, Math.round(minParam)) : 20;
  const [minDraft, setMinDraft] = useState(String(minOp));
  const q = useApi<S["OperatorBoard"]>("/operator", { ...params, team, min_op_rounds: minOp });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-3 ring-1 ring-border">
        <TeamPicker value={team} onChange={(id) => setParams({ team: id }, { push: true })} placeholder="All teams" className="w-52" />
        {team && (
          <Button variant="ghost" size="sm" onClick={() => setParams({ team: null })}>
            <X /> Clear team
          </Button>
        )}
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const v = Math.max(1, Math.min(1000, Math.round(Number(minDraft) || 20)));
            setMinDraft(String(v));
            setParams({ min_op_rounds: v === 20 ? null : v });
          }}
        >
          <label htmlFor="minop" className="text-xs text-muted-foreground">
            Min Operator rounds
          </label>
          <Input id="minop" type="number" min={1} max={1000} value={minDraft} onChange={(e) => setMinDraft(e.target.value)} onBlur={(e) => e.currentTarget.form?.requestSubmit()} className="h-8 w-20 text-xs" />
        </form>
        <span className="ml-auto hidden max-w-md text-[11px] text-muted-foreground lg:inline">{OP_DEF}</span>
      </div>
      <QueryView query={q} loading={<LoadingBlock rows={12} />}>
        {(d) => <Board d={d} team={team} />}
      </QueryView>
    </div>
  );
}

function Board({ d, team }: { d: S["OperatorBoard"]; team?: string }) {
  const { withScope } = useScope();
  const totalTeamRounds = d.maps.reduce((a, b) => a + b.team_rounds, 0);
  const withOp = d.maps.reduce((a, b) => a + b.with_op, 0);
  const share = totalTeamRounds ? withOp / totalTeamRounds : null;
  const opRounds = d.players.reduce((a, b) => a + b.op_rounds, 0);
  const opKills = d.players.reduce((a, b) => a + b.op_kills, 0);
  const topMap = [...d.maps].sort((a, b) => (b.op_round_share ?? 0) - (a.op_round_share ?? 0))[0];
  const mapRows = [...d.maps].sort((a, b) => (b.op_round_share ?? 0) - (a.op_round_share ?? 0)).map((m) => ({ key: m.map, map: mapName(m.map), share: m.op_round_share, n: m.team_rounds }));

  return (
    <div className="flex flex-col gap-4">
      <StatGrid>
        <StatTile accent label="Rounds with an Operator" value={pct(share)} sub={`${num(withOp)} of ${num(totalTeamRounds)} team-rounds`} info="Share of team-rounds in which at least one player held an Operator after the buy phase." />
        <StatTile label="Operator players" value={num(d.players.length)} sub={`with ≥ ${d.min_op_rounds} Operator rounds`} />
        <StatTile label="Op kills per Op round" value={num(opRounds ? opKills / opRounds : null, 2)} sub="these players combined" />
        <StatTile label="Most Operator-heavy map" value={topMap ? mapName(topMap.map) : "–"} sub={topMap ? `${pct(topMap.op_round_share)} of team-rounds` : undefined} />
        <StatTile label="Op kills" value={num(opKills)} sub={`${num(opRounds)} Operator rounds`} />
        <StatTile label="Teams" value={num(d.teams.length)} sub="with 5+ maps in scope" />
      </StatGrid>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Operator presence by map" description="Share of team-rounds with at least one Operator bought" info={OP_DEF}>
          <BarList
            className="scrollbar-thin max-h-[300px] overflow-y-auto pr-1"
            max={Math.max(0.01, ...mapRows.map((r) => r.share ?? 0))}
            reference={share}
            referenceLabel={`All maps ${pct(share)}`}
            rows={mapRows.map((r) => ({
              key: r.key,
              label: r.map,
              sub: `${num(r.n)} team-rounds`,
              value: r.share,
              display: pct(r.share),
              href: withScope(`/operator?map_name=${r.key}`),
            }))}
          />
        </Panel>
        <Panel title="Teams that buy the Operator most" description="Share of the team's rounds with at least one Operator">
          {d.teams.length ? (
            <BarList
              className="scrollbar-thin max-h-[300px] overflow-y-auto pr-1"
              max={Math.max(0.01, ...d.teams.map((t) => t.op_round_share ?? 0))}
              reference={share}
              referenceLabel={`All teams ${pct(share)}`}
              rows={d.teams.slice(0, 20).map((t) => ({
                key: t.team_id,
                label: t.name,
                sub: `${num(t.rounds_with_op)} of ${num(t.team_rounds)} rounds`,
                value: t.op_round_share,
                display: pct(t.op_round_share),
                href: withScope(`/operator?team=${t.team_id}`),
              }))}
            />
          ) : (
            <EmptyState title="No teams with 5+ maps in scope" />
          )}
        </Panel>
      </div>

      <Panel title={team ? "Team Operator players" : "Operator players"} description="Click a player for maps, sides, timing and positions" info={OP_DEF} bodyClassName="pt-2">
        {d.players.length ? (
          <DataTable
            dense
            maxHeight={560}
            rows={d.players}
            rowKey={(r) => r.player_id}
            rowHref={(r) => withScope(`/operator/${r.player_id}`)}
            defaultSort="op_rounds"
            columns={[
              { key: "name", header: "Player", sort: (r) => r.name.toLowerCase(), cell: (r) => <span className="font-medium">{r.name}</span> },
              { key: "team", header: "Team", sort: (r) => r.team_name, cell: (r) => <span className="text-muted-foreground">{r.team_name ?? "–"}</span> },
              { key: "op_rounds", header: "Op rounds", align: "right", sort: (r) => r.op_rounds, cell: (r) => num(r.op_rounds) },
              { key: "share", header: "Of rounds", align: "right", sort: (r) => r.op_round_share, cell: (r) => pct(r.op_round_share) },
              { key: "kills", header: "Op kills", align: "right", sort: (r) => r.op_kills, cell: (r) => num(r.op_kills) },
              { key: "kpr", header: "Kills / Op rd", align: "right", sort: (r) => r.op_kills_per_op_round, cell: (r) => num(r.op_kills_per_op_round, 2) },
              { key: "fk", header: "Op first kills", align: "right", sort: (r) => r.op_first_kills, cell: (r) => num(r.op_first_kills) },
              { key: "kd", header: "K/D in Op rds", align: "right", sort: (r) => r.op_round_kd, cell: (r) => num(r.op_round_kd, 2), info: "All kills and deaths in rounds the player held an Operator." },
              { key: "wr", header: "Round win", align: "right", sort: (r) => r.op_round_win_rate, cell: (r) => pct(r.op_round_win_rate) },
              { key: "surv", header: "Survived", align: "right", sort: (r) => r.op_round_survival, cell: (r) => pct(r.op_round_survival), info: "Share of Operator rounds the player survived." },
            ]}
          />
        ) : (
          <EmptyState title={`No players with ${d.min_op_rounds}+ Operator rounds`}>Lower the minimum or widen the scope.</EmptyState>
        )}
      </Panel>

      <OpKillsPanel team={team} names={new Map(d.players.map((p) => [p.player_id, p.name]))} />
    </div>
  );
}

function OpKillsPanel({ team, names }: { team?: string; names: Map<string, string> }) {
  const { params, scope, searchParams, setParams } = useScope();
  const filters = useFilters();
  const map = searchParams.get("map_name") ?? scope.map ?? filters.data?.maps[0]?.name;
  const [killSide, setKillSide] = useState<KillSide>("all");
  const [zone, setZone] = useState<string | null>(null);
  const q = useApi<S["OpKill"][]>(map ? "/operator/kills" : null, { ...params, map: undefined, map_name: map, team });
  const geo = useApi<S["MapGeometryOut"]>(map ? `/maps/${map}/geometry` : null, undefined, { staleTime: 60 * 60_000 });
  const kills = useMemo(() => (q.data ?? []).filter((k) => killSide === "all" || k.killer_side === killSide), [q.data, killSide]);
  const zones = useMemo(() => {
    const m = new Map<string, { zone: string; n: number; fk: number }>();
    for (const k of kills) {
      if (!k.killer_zone) continue;
      const z = m.get(k.killer_zone) ?? { zone: k.killer_zone, n: 0, fk: 0 };
      z.n += 1;
      z.fk += k.is_first_kill ? 1 : 0;
      m.set(k.killer_zone, z);
    }
    return [...m.values()].sort((a, b) => b.n - a.n);
  }, [kills]);
  const g = geo.data;

  return (
    <Panel
      title="Where Operator kills are taken from"
      description="Shooter position (dot) and victim (line end) for Operator kills on one map"
      info={`Random sample of up to 3,000 Operator kills in scope. ${ZONE_NOTE}`}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Select value={map ?? ""} onValueChange={(v) => setParams({ map_name: v })}>
            <SelectTrigger size="sm" className="h-8 w-32 text-xs" aria-label="Map">
              <SelectValue placeholder="Map" />
            </SelectTrigger>
            <SelectContent>
              {(filters.data?.maps ?? []).map((m) => (
                <SelectItem key={m.name} value={m.name}>
                  {mapName(m.name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Segmented
            label="Shooter side"
            value={killSide}
            onChange={setKillSide}
            options={[
              ["all", "Both"],
              ["attacker", <><SideDot side="attacker" /> Attack</>],
              ["defender", <><SideDot side="defender" /> Defense</>],
            ]}
          />
        </div>
      }
    >
      <QueryView query={q} loading={<LoadingBlock rows={10} />} isEmpty={(d) => d.length === 0} empty={<EmptyState title={`No Operator kills on ${mapName(map ?? "")} in scope`} />}>
        {() => (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <div>
              <MapPlot
                ariaLabel={`Operator kill positions on ${mapName(map ?? "")}`}
                points={killPoints(kills, names)}
                showLines
                bounds={g?.bounds}
                sites={(g?.sites ?? []).map((s) => ({ label: s.site, x: s.centroid_x, y: s.centroid_y }))}
                callouts={g?.callouts}
                highlightZone={zone}
              />
              <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
                <LegendItem color={SIDE.attacker} label="Attack" />
                <LegendItem color={SIDE.defender} label="Defense" />
                <span>{num(kills.length)} kills · larger dots = first kills</span>
              </div>
            </div>
            <ZoneTable rows={zones} onHover={setZone} zone={zone} />
          </div>
        )}
      </QueryView>
    </Panel>
  );
}

function ZoneTable({ rows, zone, onHover }: { rows: { zone: string; n: number; fk: number }[]; zone: string | null; onHover: (z: string | null) => void }) {
  const total = rows.reduce((a, b) => a + b.n, 0);
  if (!rows.length) return <EmptyState title="No zone data" />;
  return (
    <div>
      <div className="mb-2 text-xs font-medium">Shooter zones</div>
      <DataTable
        dense
        maxHeight={560}
        rows={rows}
        rowKey={(r) => r.zone}
        defaultSort="n"
        onRowHover={(r) => onHover(r?.zone ?? null)}
        highlight={(r) => r.zone === zone}
        columns={[
          { key: "zone", header: "Zone", sort: (r) => r.zone, cell: (r) => <span className="font-medium">{r.zone}</span> },
          { key: "n", header: "Kills", align: "right", sort: (r) => r.n, cell: (r) => num(r.n) },
          { key: "share", header: "Share", align: "right", sort: (r) => r.n, cell: (r) => pct(r.n / (total || 1), 1) },
          { key: "fk", header: "First kills", align: "right", sort: (r) => r.fk, cell: (r) => num(r.fk) },
        ]}
      />
    </div>
  );
}

/* ───────────────────────── player view ───────────────────────── */

export function PlayerOperatorView({ id }: { id: string }) {
  const { params } = useScope();
  const q = useApi<S["PlayerOperator"]>(`/operator/players/${encodeURIComponent(id)}`, params);
  return (
    <QueryView query={q} loading={<LoadingBlock rows={12} />}>
      {(d) => <PlayerOperator d={d} />}
    </QueryView>
  );
}

function PlayerOperator({ d }: { d: S["PlayerOperator"] }) {
  const s = d.summary;
  const filters = useFilters();
  const teamName = filters.data?.teams.find((t) => t.id === d.player.latest_team_id)?.name;
  // Maps with plotted kills, busiest first.
  const mapsWithKills = useMemo(() => {
    const n = new Map<string, number>();
    for (const k of d.kills) if (k.map) n.set(k.map, (n.get(k.map) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([m]) => m);
  }, [d.kills]);
  const [map, setMap] = useState<string | undefined>(undefined);
  const activeMap = map ?? mapsWithKills[0];
  const [killSide, setKillSide] = useState<KillSide>("all");
  const [zone, setZone] = useState<string | null>(null);
  const geo = useApi<S["MapGeometryOut"]>(activeMap ? `/maps/${activeMap}/geometry` : null, undefined, { staleTime: 60 * 60_000 });
  const kills = d.kills.filter((k) => k.map === activeMap && (killSide === "all" || k.killer_side === killSide));
  const zones = d.zones
    .filter((z) => z.map === activeMap && (killSide === "all" || z.side === killSide))
    .reduce<Map<string, { zone: string; n: number; fk: number }>>((m, z) => {
      const cur = m.get(z.zone) ?? { zone: z.zone, n: 0, fk: 0 };
      cur.n += z.kills;
      cur.fk += z.first_kills;
      return m.set(z.zone, cur);
    }, new Map());
  const timing = d.kill_timing.map((t) => ({ bucket: `${t.bucket_start_s}–${t.bucket_start_s + 10}s`, kills: t.kills }));
  const g = geo.data;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow="Operator profiler"
        title={d.player.name}
        description={
          <>
            {d.player.latest_team_id && (
              <>
                <TeamLink id={d.player.latest_team_id} name={teamName ?? d.player.latest_team_id} /> ·{" "}
              </>
            )}
            Operator tendencies in the current scope.
          </>
        }
      >
        <Button asChild variant="ghost" size="sm">
          <ScopedLink href="/operator">
            <ArrowLeft /> All Operator players
          </ScopedLink>
        </Button>
        <Button asChild variant="outline" size="sm">
          <ScopedLink href={`/players/${d.player.id}`}>
            <User /> Player profile
          </ScopedLink>
        </Button>
      </PageHeader>

      {s.op_rounds === 0 ? (
        <EmptyState title="No Operator rounds in the current scope">This player did not hold an Operator after the buy phase in any round in scope.</EmptyState>
      ) : (
        <>
          <StatGrid>
            <StatTile accent label="Operator rounds" value={num(s.op_rounds)} sub={`${pct(s.op_round_share)} of ${num(s.rounds)} rounds`} />
            <StatTile label="Operator kills" value={num(s.op_kills)} sub={`${num(s.op_kills_per_op_round, 2)} per Op round`} />
            <StatTile label="Op first kills" value={num(s.op_first_kills)} sub={`${pct(s.op_kills ? s.op_first_kills / s.op_kills : null)} of Op kills open the round`} />
            <StatTile label="K/D in Op rounds" value={num(s.op_round_kd, 2)} sub="all weapons" />
            <StatTile label="Round win, Op rounds" value={pct(s.op_round_win_rate)} sub={<SampleSize n={s.op_rounds} />} />
            <StatTile label="Survived Op rounds" value={pct(s.op_round_survival)} sub={`${num(s.op_round_deaths)} deaths (upper bound for Op losses)`} />
          </StatGrid>

          <div className="flex items-start gap-2 rounded-lg bg-primary/5 px-3 py-2 text-xs text-muted-foreground ring-1 ring-primary/20">
            <Info className="mt-0.5 size-3.5 shrink-0 text-primary" />
            <ul className="flex flex-col gap-0.5">
              {d.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </div>

          <Panel title="By map" description="Operator usage and output per map" bodyClassName="pt-2">
              <DataTable
                dense
                rows={d.maps}
                rowKey={(r) => r.key ?? "?"}
                defaultSort="op_rounds"
                columns={[
                  { key: "map", header: "Map", sort: (r) => r.key, cell: (r) => <span className="font-medium">{mapName(r.key)}</span> },
                  { key: "op_rounds", header: "Op rounds", align: "right", sort: (r) => r.op_rounds, cell: (r) => num(r.op_rounds) },
                  { key: "share", header: "Of rounds", align: "right", sort: (r) => r.op_round_share, cell: (r) => pct(r.op_round_share) },
                  { key: "kpr", header: "Kills / Op rd", align: "right", sort: (r) => r.op_kills_per_op_round, cell: (r) => num(r.op_kills_per_op_round, 2) },
                  { key: "fk", header: "First kills", align: "right", sort: (r) => r.op_first_kills, cell: (r) => num(r.op_first_kills) },
                  { key: "kd", header: "K/D", align: "right", sort: (r) => r.op_round_kd, cell: (r) => num(r.op_round_kd, 2) },
                  { key: "wr", header: "Round win", align: "right", sort: (r) => r.op_round_win_rate, cell: (r) => <span className="inline-flex items-center gap-2">{pct(r.op_round_win_rate)}{r.op_rounds < 20 && <SampleSize n={r.op_rounds} />}</span> },
                ]}
              />
          </Panel>

          <div className="grid gap-4 xl:grid-cols-3">
              <Panel
                title="Attack vs defense"
                footer={
                  <>
                    Other sniper rifles:{" "}
                    {d.other_snipers.length ? d.other_snipers.map((w) => `${prettyId(w.weapon)} ${num(w.kills)} kills`).join(" · ") : "no Outlaw or Marshal kills"}
                  </>
                }
              >
                <div className="grid grid-cols-2 gap-3">
                  {(["attacker", "defender"] as const).map((sd) => {
                    const r = d.sides.find((x) => x.key === sd);
                    return (
                      <div key={sd} className="rounded-lg bg-muted/30 p-3 ring-1 ring-border">
                        <div className="mb-2 flex items-center gap-1.5 text-xs font-medium">
                          <SideDot side={sd} /> {sd === "attacker" ? "Attack" : "Defense"}
                        </div>
                        {r ? (
                          <dl className="grid grid-cols-2 gap-y-1 text-xs">
                            <dt className="text-muted-foreground">Op rounds</dt>
                            <dd className="tabular text-right">
                              {num(r.op_rounds)} ({pct(r.op_round_share)})
                            </dd>
                            <dt className="text-muted-foreground">Kills / Op rd</dt>
                            <dd className="tabular text-right">{num(r.op_kills_per_op_round, 2)}</dd>
                            <dt className="text-muted-foreground">First kills</dt>
                            <dd className="tabular text-right">{num(r.op_first_kills)}</dd>
                            <dt className="text-muted-foreground">Round win</dt>
                            <dd className="tabular text-right">{pct(r.op_round_win_rate)}</dd>
                          </dl>
                        ) : (
                          <div className="text-xs text-muted-foreground">No Operator rounds</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Panel>

            <Panel
              className="xl:col-span-2"
              title="When Operator kills happen"
              description="Operator kills by 10-second window after the buy phase ends"
              info="Early kills are typically held angles at round start; late kills are often post-plant or retake situations. This describes when kills happen, not why."
            >
              {timing.length ? (
                <ChartFrame
                  chart={<ColumnChart data={timing} x="bucket" tickFmt={(v) => String(v).replace(/–.*$/, "s")} series={[{ key: "kills", label: "Operator kills", color: SERIES[0] }]} height={200} allTicks />}
                  table={<MiniTable head={["Window", "Operator kills"]} rows={timing.map((t) => [t.bucket, num(t.kills)])} />}
                />
              ) : (
                <EmptyState title="No Operator kills" />
              )}
            </Panel>
          </div>

          <Panel
            title="Operator positions"
            description="Shooter position and victim for this player's Operator kills"
            info={`Up to the 2,000 most recent Operator kills in scope. Zone counts cover every Operator kill. ${ZONE_NOTE}`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <Select value={activeMap ?? ""} onValueChange={setMap}>
                  <SelectTrigger size="sm" className="h-8 w-32 text-xs" aria-label="Map">
                    <SelectValue placeholder="Map" />
                  </SelectTrigger>
                  <SelectContent>
                    {mapsWithKills.map((m) => (
                      <SelectItem key={m} value={m}>
                        {mapName(m)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Segmented
                  label="Side"
                  value={killSide}
                  onChange={setKillSide}
                  options={[
                    ["all", "Both"],
                    ["attacker", <><SideDot side="attacker" /> Attack</>],
                    ["defender", <><SideDot side="defender" /> Defense</>],
                  ]}
                />
              </div>
            }
          >
            {activeMap ? (
              <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <div>
                  <MapPlot
                    ariaLabel={`${d.player.name} Operator kills on ${mapName(activeMap)}`}
                    points={killPoints(kills)}
                    showLines
                    bounds={g?.bounds}
                    sites={(g?.sites ?? []).map((x) => ({ label: x.site, x: x.centroid_x, y: x.centroid_y }))}
                    callouts={g?.callouts}
                    highlightZone={zone}
                  />
                  <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
                    <LegendItem color={SIDE.attacker} label="Attack" />
                    <LegendItem color={SIDE.defender} label="Defense" />
                    <span>{num(kills.length)} kills plotted · larger dots = first kills</span>
                  </div>
                </div>
                <ZoneTable rows={[...zones.values()].sort((a, b) => b.n - a.n)} zone={zone} onHover={setZone} />
              </div>
            ) : (
              <EmptyState title="No Operator kills with positions" />
            )}
          </Panel>

          <p className="text-[11px] text-muted-foreground">
            Compare with the league: <PlayerLink id={d.player.id} name="full player profile" /> ·{" "}
            <ScopedLink href="/operator" className="text-primary hover:underline">
              Operator leaderboard
            </ScopedLink>
          </p>
        </>
      )}
    </div>
  );
}
