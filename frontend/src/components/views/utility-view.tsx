"use client";

import { Info, X } from "lucide-react";
import { useMemo, useState } from "react";
import { ChartFrame, LegendItem, MiniTable } from "@/components/charts/chart-frame";
import { LineTrend } from "@/components/charts/charts";
import { MapPlot, type PlotPoint } from "@/components/charts/map-plot";
import { PlayerPicker } from "@/components/domain/player-picker";
import { TeamPicker } from "@/components/domain/team-picker";
import { EvidenceBadge, Pill, SampleSize, SideDot } from "@/components/kit/badges";
import { DataTable } from "@/components/kit/data-table";
import { Panel } from "@/components/kit/panel";
import { Segmented } from "@/components/kit/segmented";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { S } from "@/lib/api";
import { useAgents } from "@/lib/agents";
import { mapName, num, pct, prettyId, shortDate } from "@/lib/format";
import { OTHER, SERIES, SIDE } from "@/lib/palette";
import { useApi, useFilters } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { ZONE_NOTE } from "@/lib/sites";
import { cn } from "@/lib/utils";

const ALL = "all";
const SLOT_KEY: Record<string, string> = { GRENADE: "C", ABILITY_1: "Q", ABILITY_2: "E", ULTIMATE: "X", PASSIVE: "P" };
const PHASES = [
  { key: "buy", label: "Buy phase", color: SERIES[0] },
  { key: "live", label: "Round, pre-plant", color: SERIES[1] },
  { key: "post_plant", label: "After plant", color: SERIES[2] },
  { key: "between", label: "Between rounds", color: OTHER },
] as const;

type Side = "attacker" | "defender";

export function UtilityView() {
  const { params, searchParams, setParams } = useScope();
  const team = searchParams.get("team") ?? undefined;
  const player = searchParams.get("player") ?? undefined;
  const agent = searchParams.get("agent") ?? undefined;
  const sideParam = searchParams.get("side");
  const side: Side | undefined = sideParam === "attacker" || sideParam === "defender" ? sideParam : undefined;
  const agents = useAgents();

  const q = useApi<S["UtilitySummary"]>("/utility", { ...params, team, player, agent, side });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-3 ring-1 ring-border">
        <TeamPicker value={team} onChange={(id) => setParams({ team: id, player: null }, { push: true })} placeholder="All teams" className="w-48" />
        <PlayerPicker value={player} teamId={team} onChange={(id) => setParams({ player: id }, { push: true })} placeholder="All players" className="w-48" />
        <Select value={agent ?? ALL} onValueChange={(v) => setParams({ agent: v === ALL ? null : v })}>
          <SelectTrigger size="sm" className="h-8 w-40 text-xs" aria-label="Agent">
            <SelectValue placeholder="All agents" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All agents</SelectItem>
            {agents.list.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Segmented
          label="Side"
          value={side ?? ALL}
          onChange={(v) => setParams({ side: v === ALL ? null : v })}
          options={[
            [ALL, "Both sides"],
            ["attacker", <><SideDot side="attacker" /> Attack</>],
            ["defender", <><SideDot side="defender" /> Defense</>],
          ]}
        />
        {(team || player || agent || side) && (
          <Button variant="ghost" size="sm" onClick={() => setParams({ team: null, player: null, agent: null, side: null })}>
            <X /> Clear
          </Button>
        )}
        <span className="ml-auto hidden text-[11px] text-muted-foreground lg:inline">Global scope (circuit, event, map, dates) also applies.</span>
      </div>

      <QueryView query={q} loading={<LoadingBlock rows={12} />} isEmpty={(d) => d.abilities.length === 0} empty={<EmptyState title="No ability casts match these filters" />}>
        {(d) => <Summary d={d} team={team} player={player} />}
      </QueryView>

      <PositionsPanel team={team} player={player} agent={agent} side={side} abilities={q.data?.abilities ?? []} />
    </div>
  );
}

function Summary({ d, team, player }: { d: S["UtilitySummary"]; team?: string; player?: string }) {
  const agents = useAgents();
  const totals = useMemo(() => {
    const casts = d.abilities.reduce((a, b) => a + b.casts, 0);
    const rounds = new Map(d.abilities.map((a) => [a.agent_id, a.agent_rounds]));
    const playerRounds = [...rounds.values()].reduce((a, b) => a + b, 0);
    const sum = (k: "buy" | "post_plant") => d.abilities.reduce((a, b) => a + b[k], 0);
    const ults = d.abilities.filter((a) => a.slot === "ULTIMATE").reduce((a, b) => a + b.casts, 0);
    return { casts, playerRounds, buy: sum("buy"), post: sum("post_plant"), ults };
  }, [d.abilities]);

  return (
    <div className="flex flex-col gap-4">
      <StatGrid>
        <StatTile label="Ability casts" value={num(totals.casts)} sub={`${d.abilities.length} abilities`} accent />
        <StatTile label="Casts per player-round" value={num(totals.casts / (totals.playerRounds || 1), 2)} sub={`${num(totals.playerRounds)} player-rounds`} />
        <StatTile label="Used in buy phase" value={pct(totals.buy / (totals.casts || 1))} sub="set-ups before the round starts" />
        <StatTile label="Used after plant" value={pct(totals.post / (totals.casts || 1))} sub="post-plant and retake utility" />
        <StatTile label="Ultimates per 100 rounds" value={num((100 * totals.ults) / (totals.playerRounds || 1), 1)} sub="per player" info="Ultimates are identified from the ability supplement's slot field." />
        <StatTile label="Abilities tracked" value={num(d.abilities.length)} sub={`${new Set(d.abilities.map((a) => a.agent_id)).size} agents`} />
      </StatGrid>

      <Panel
        title="Ability usage"
        description="Casts per round played on the agent, when they are used, and usage in won versus lost rounds"
        info="Per round = casts divided by rounds in which the player was on that agent. Won/lost compares usage in rounds the caster's team won and lost; teams that are winning a round often survive longer and have more time to use utility, so the gap is an observation, not proof that the utility wins rounds."
        action={
          <span className="hidden flex-wrap gap-3 text-[11px] text-muted-foreground md:flex">
            {PHASES.map((p) => (
              <LegendItem key={p.key} color={p.color} label={p.label} />
            ))}
          </span>
        }
        bodyClassName="pt-2"
      >
        <DataTable
          dense
          maxHeight={520}
          rows={d.abilities}
          rowKey={(r) => `${r.agent_id}:${r.ability}`}
          defaultSort="casts"
          columns={[
            {
              key: "ability",
              header: "Ability",
              sort: (r) => r.ability,
              cell: (r) => (
                <span className="inline-flex items-center gap-2">
                  <kbd className="grid size-5 place-items-center rounded bg-muted text-[10px] font-semibold text-muted-foreground" title={r.slot ?? ""}>
                    {SLOT_KEY[r.slot ?? ""] ?? "·"}
                  </kbd>
                  <span className="font-medium">{prettyId(r.ability)}</span>
                  <span className="text-[11px] text-muted-foreground">{r.agent_name ?? agents.name(r.agent_id)}</span>
                </span>
              ),
            },
            { key: "casts", header: "Casts", align: "right", sort: (r) => r.casts, cell: (r) => num(r.casts) },
            { key: "pr", header: "Per round", align: "right", sort: (r) => r.per_round, cell: (r) => num(r.per_round, 2) },
            {
              key: "wl",
              header: "Won / lost rds",
              align: "right",
              sort: (r) => (r.per_round_won ?? 0) - (r.per_round_lost ?? 0),
              cell: (r) => (
                <span className="text-muted-foreground">
                  <span className="text-foreground">{num(r.per_round_won, 2)}</span> / {num(r.per_round_lost, 2)}
                </span>
              ),
            },
            { key: "phase", header: "When used", sort: (r) => r.buy / (r.casts || 1), cell: (r) => <PhaseBar r={r} />, info: "Share of casts by phase. Hover for the numbers." },
            { key: "t", header: "Median time", align: "right", sort: (r) => r.median_t_s, cell: (r) => (r.median_t_s === null ? "–" : `${num(r.median_t_s, 0)}s`), info: "Median seconds after the buy phase ends, for casts during the round." },
            { key: "atk", header: "On attack", align: "right", sort: (r) => r.attack / (r.casts || 1), cell: (r) => pct(r.attack / (r.casts || 1)) },
          ]}
        />
      </Panel>

      <div className={cn("grid gap-4", (team || player) && "xl:grid-cols-2")}>
        <TimingPanel d={d} />
        {(team || player) && <SeriesPanel rows={d.per_series} />}
      </div>

      {team && <PatternsPanel rows={d.opening_patterns} />}
    </div>
  );
}

function PhaseBar({ r }: { r: S["AbilityStats"] }) {
  const total = r.casts || 1;
  const parts = PHASES.map((p) => ({ ...p, n: r[p.key] })).filter((p) => p.n > 0);
  return (
    <div className="flex h-2 w-32 gap-[2px]" title={parts.map((p) => `${p.label}: ${pct(p.n / total)} (${num(p.n)})`).join("\n")} role="img" aria-label={parts.map((p) => `${p.label} ${pct(p.n / total)}`).join(", ")}>
      {parts.map((p) => (
        <div key={p.key} className="h-full first:rounded-l-[3px] last:rounded-r-[3px]" style={{ width: `${(p.n / total) * 100}%`, background: p.color }} />
      ))}
    </div>
  );
}

function TimingPanel({ d }: { d: S["UtilitySummary"] }) {
  const { abilities, rows } = useMemo(() => {
    const byAbility = new Map<string, Map<number, number>>();
    for (const t of d.timing) {
      if (!byAbility.has(t.ability)) byAbility.set(t.ability, new Map());
      byAbility.get(t.ability)!.set(t.bucket_s, t.casts);
    }
    const order = d.abilities.map((a) => a.ability).filter((a, i, arr) => byAbility.has(a) && arr.indexOf(a) === i).slice(0, 6);
    const buckets = Array.from({ length: 24 }, (_, i) => i * 5);
    const totals = new Map(order.map((a) => [a, [...byAbility.get(a)!.values()].reduce((x, y) => x + y, 0)]));
    const out = buckets.map((b) => {
      const row: Record<string, number | string> = { bucket_s: b };
      for (const a of order) row[a] = (byAbility.get(a)!.get(b) ?? 0) / (totals.get(a) || 1);
      return row;
    });
    return { abilities: order, rows: out };
  }, [d.timing, d.abilities]);

  if (!abilities.length) return <Panel title="Timing in the round"><EmptyState title="No in-round casts" /></Panel>;
  return (
    <Panel
      title="Timing in the round"
      description="When the most-used abilities are cast: share of each ability's in-round casts per 5-second window"
      info="Seconds after the buy phase ends (0 = round start). Each line sums to 100%, so the shapes compare timing, not volume."
    >
      <ChartFrame
        legend={
          <span className="flex flex-wrap gap-3">
            {abilities.map((a, i) => (
              <LegendItem key={a} color={SERIES[i]} label={prettyId(a)} />
            ))}
          </span>
        }
        chart={
          <LineTrend
            data={rows}
            x="bucket_s"
            height={260}
            series={abilities.map((a, i) => ({ key: a, label: prettyId(a), color: SERIES[i] }))}
            fmt={(v) => pct(v)}
            xFmt={(v) => `${v}s`}
          />
        }
        table={<MiniTable head={["Window", ...abilities.map(prettyId)]} rows={rows.map((r) => [`${r.bucket_s}–${Number(r.bucket_s) + 5}s`, ...abilities.map((a) => pct(r[a] as number, 1))])} />}
      />
    </Panel>
  );
}

function SeriesPanel({ rows }: { rows: S["SeriesUsage"][] }) {
  const data = rows.map((r, i) => ({ i, label: `${shortDate(r.scheduled_start)}`, event: r.event, v: r.casts_per_player_round, n: r.player_rounds }));
  const valid = data.filter((r) => r.v !== null);
  const avg = valid.length ? valid.reduce((a, b) => a + (b.v as number) * b.n, 0) / valid.reduce((a, b) => a + b.n, 0) : null;
  return (
    <Panel title="Utility volume by series" description="Casts per player-round in each series, oldest to newest" info="Comparison across matches. Volume depends on agents played and how long rounds last; read it alongside the ability table.">
      {data.length ? (
        <ChartFrame
          chart={
            <LineTrend
              data={data}
              x="i"
              height={260}
              series={[{ key: "v", label: "Casts per player-round", color: SERIES[0] }]}
              fmt={(v) => v.toFixed(2)}
              xFmt={(v) => data[Number(v)]?.label ?? ""}
              reference={avg !== null ? { value: avg, label: "Average" } : undefined}
            />
          }
          table={<MiniTable head={["Date", "Event", "Player-rounds", "Casts / player-round"]} rows={data.map((r) => [r.label, r.event, num(r.n), num(r.v, 2)])} />}
        />
      ) : (
        <EmptyState title="No series in scope" />
      )}
    </Panel>
  );
}

function PatternsPanel({ rows }: { rows: S["OpeningPattern"][] }) {
  const agents = useAgents();
  const step = (s: string) => {
    const [a, ab] = s.split(":");
    return (
      <span className="inline-flex items-center gap-1">
        <span className="text-muted-foreground">{agents.name(a)}</span> {prettyId(ab)}
      </span>
    );
  };
  return (
    <Panel
      title="Recurring opening utility"
      description="The first two abilities the team uses after the buy phase, by side (sequences seen at least 5 times)"
      info="Observation: how often each opening sequence occurs and the round win rate when it does. Whether a sequence causes the result is a hypothesis to check on VOD; small samples are flagged."
      action={<EvidenceBadge kind="observation" />}
      bodyClassName="pt-2"
    >
      {rows.length ? (
        <DataTable
          dense
          rows={rows}
          rowKey={(r) => `${r.side}:${r.sequence}`}
          defaultSort="rounds"
          columns={[
            { key: "side", header: "Side", sort: (r) => r.side, cell: (r) => <span className="inline-flex items-center gap-1.5"><SideDot side={r.side} />{r.side === "attacker" ? "Attack" : "Defense"}</span> },
            {
              key: "seq",
              header: "Sequence",
              cell: (r) => (
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  {r.sequence.split(" > ").map((s, i) => (
                    <span key={i} className="inline-flex items-center gap-1.5">
                      {i > 0 && <span className="text-muted-foreground">→</span>}
                      {step(s)}
                    </span>
                  ))}
                </span>
              ),
            },
            { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => num(r.rounds) },
            { key: "share", header: "Of side rounds", align: "right", sort: (r) => r.share_of_side_rounds, cell: (r) => pct(r.share_of_side_rounds) },
            { key: "wr", header: "Round win", align: "right", sort: (r) => r.win_rate, cell: (r) => <span className="inline-flex items-center gap-2">{pct(r.win_rate)}<SampleSize n={r.rounds} min={20} /></span> },
            { key: "fk", header: "First kill at", align: "right", sort: (r) => r.median_first_kill_ms, cell: (r) => (r.median_first_kill_ms === null ? "–" : `${Math.round(r.median_first_kill_ms / 1000)}s`), info: "Median time of the round's first kill (either team)." },
          ]}
        />
      ) : (
        <EmptyState title="No repeated opening sequences">No two-ability opening occurred 5 or more times in scope.</EmptyState>
      )}
    </Panel>
  );
}

const AIM = 450; // world units for the view-direction tick

function PositionsPanel({ team, player, agent, side, abilities }: { team?: string; player?: string; agent?: string; side?: Side; abilities: S["AbilityStats"][] }) {
  const { params, scope, searchParams, setParams } = useScope();
  const filters = useFilters();
  const agents = useAgents();
  const map = searchParams.get("map_name") ?? scope.map ?? filters.data?.maps[0]?.name;
  const ability = searchParams.get("ability") ?? undefined;
  const phaseParam = searchParams.get("phase");
  const phase = PHASES.some((p) => p.key === phaseParam) ? phaseParam! : undefined;
  const precise = searchParams.get("precise") === "true";
  const [mode, setMode] = useState<"points" | "density">("points");
  const [zone, setZone] = useState<string | null>(null);

  const geo = useApi<S["MapGeometryOut"]>(map ? `/maps/${map}/geometry` : null, undefined, { staleTime: 60 * 60_000 });
  const q = useApi<S["UtilityPositions"]>(map ? "/utility/positions" : null, {
    ...params,
    map: undefined,
    map_name: map,
    team,
    player,
    agent,
    side,
    ability,
    phase,
    precise_only: precise || undefined,
  });

  const abilityOptions = useMemo(() => {
    const seen = new Set<string>();
    return abilities.filter((a) => (seen.has(a.ability) ? false : (seen.add(a.ability), true)));
  }, [abilities]);

  const points = useMemo<PlotPoint[]>(
    () =>
      (q.data?.points ?? []).map((c) => {
        const hasView = c.view_x !== null && c.view_y !== null;
        const norm = hasView ? Math.hypot(c.view_x as number, c.view_y as number) || 1 : 1;
        return {
          x: c.x,
          y: c.y,
          x2: hasView ? c.x + ((c.view_x as number) / norm) * AIM : null,
          y2: hasView ? c.y + ((c.view_y as number) / norm) * AIM : null,
          color: c.side === "attacker" ? SIDE.attacker : SIDE.defender,
          r: 3,
          tip: (
            <div>
              <div className="font-medium">
                {agents.name(c.agent_id)} · {prettyId(c.ability)}
              </div>
              <div className="text-muted-foreground">
                {c.side === "attacker" ? "Attack" : "Defense"} · {PHASES.find((p) => p.key === c.phase)?.label ?? c.phase}
                {c.t_ms !== null && ` · ${Math.round(c.t_ms / 1000)}s`}
                {c.zone && ` · ${c.zone}`}
                {c.low_rate && " · approx. position"}
              </div>
            </div>
          ),
        };
      }),
    [q.data, agents],
  );

  const g = geo.data;
  const sites = (g?.sites ?? []).map((s) => ({ label: s.site, x: s.centroid_x, y: s.centroid_y }));

  return (
    <Panel
      title="Where utility is used from"
      description="Caster position at the moment of each cast, with a short tick in the direction they were looking"
      info={
        <>
          GRID reports where the caster stood and where they were looking, not where the smoke, flash or trap landed, so this map shows set-up positions. Positions come from the
          ability supplement (interpolated between position frames). VCT Americas 2025 was sampled at about 1 Hz, so those positions are approximate; &quot;precise only&quot; drops them. {ZONE_NOTE}
        </>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Select value={map ?? ""} onValueChange={(v) => setParams({ map_name: v, ability: null })}>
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
        <Select value={ability ?? ALL} onValueChange={(v) => setParams({ ability: v === ALL ? null : v })}>
          <SelectTrigger size="sm" className="h-8 w-52 text-xs" aria-label="Ability">
            <SelectValue placeholder="All abilities" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All abilities</SelectItem>
            {abilityOptions.map((a) => (
              <SelectItem key={a.ability} value={a.ability}>
                {prettyId(a.ability)} <span className="text-muted-foreground">· {a.agent_name ?? agents.name(a.agent_id)}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Segmented
          label="Phase"
          value={phase ?? ALL}
          onChange={(v) => setParams({ phase: v === ALL ? null : v })}
          options={[[ALL, "All phases"], ...PHASES.filter((p) => p.key !== "between").map((p) => [p.key, p.label] as [string, string])]}
        />
        <Segmented label="Display" value={mode} onChange={setMode} options={[["points", "Points"], ["density", "Density"]]} />
        <div className="flex items-center gap-2 pl-1">
          <Switch id="precise" checked={precise} onCheckedChange={(v) => setParams({ precise: v || null })} />
          <Label htmlFor="precise" className="text-xs text-muted-foreground">
            Precise positions only
          </Label>
        </div>
      </div>

      {!map ? (
        <EmptyState title="Pick a map" />
      ) : (
        <QueryView query={q} loading={<LoadingBlock rows={10} />} isEmpty={(d) => d.count === 0} empty={<EmptyState title={`No casts with positions on ${mapName(map)} for these filters`} />}>
          {(d) => (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
              <div>
                <MapPlot
                  ariaLabel={`Utility cast positions on ${mapName(map)}`}
                  points={points}
                  mode={mode}
                  showLines={mode === "points"}
                  densityColor={side === "attacker" ? SIDE.attacker : side === "defender" ? SIDE.defender : SERIES[0]}
                  bounds={g?.bounds}
                  sites={sites}
                  callouts={g?.callouts}
                  highlightZone={zone}
                />
                <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                  {mode === "points" && (
                    <>
                      <LegendItem color={SIDE.attacker} label="Attack" />
                      <LegendItem color={SIDE.defender} label="Defense" />
                    </>
                  )}
                  <span>
                    Showing {num(d.count)} of {num(d.total)} casts{d.count < d.total ? " (random sample)" : ""}
                  </span>
                  {(d.low_rate_share ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-1 text-warn">
                      <Info className="size-3" /> {pct(d.low_rate_share)} from ~1 Hz series (approximate)
                    </span>
                  )}
                </div>
              </div>
              <div>
                <div className="mb-2 text-xs font-medium">Casts by zone</div>
                {d.zones.length ? (
                  <DataTable
                    dense
                    maxHeight={560}
                    rows={d.zones}
                    rowKey={(r) => r.zone}
                    defaultSort="casts"
                    onRowHover={(r) => setZone(r?.zone ?? null)}
                    highlight={(r) => r.zone === zone}
                    columns={[
                      { key: "zone", header: "Zone", sort: (r) => r.zone, cell: (r) => <span className="font-medium">{r.zone}</span> },
                      { key: "casts", header: "Share", align: "right", sort: (r) => r.casts, cell: (r) => <span title={`${num(r.casts)} casts`}>{pct(r.share, 1)}</span> },
                      {
                        key: "side",
                        header: "Atk / Def",
                        align: "right",
                        sort: (r) => r.attack / (r.casts || 1),
                        cell: (r) => (
                          <span className="inline-flex items-center gap-1.5">
                            <Pill className="bg-transparent px-0">{pct(r.attack / (r.casts || 1))}</Pill>
                            <span className="text-muted-foreground">/</span>
                            <Pill className="bg-transparent px-0">{pct(r.defense / (r.casts || 1))}</Pill>
                          </span>
                        ),
                      },
                    ]}
                  />
                ) : (
                  <EmptyState title="No zone data" />
                )}
              </div>
            </div>
          )}
        </QueryView>
      )}
    </Panel>
  );
}
