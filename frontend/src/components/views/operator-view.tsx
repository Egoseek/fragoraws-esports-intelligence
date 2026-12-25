"use client";

import { ArrowLeft, User, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { ChartFrame, LegendItem, MiniTable } from "@/components/charts/chart-frame";
import { ColumnChart } from "@/components/charts/charts";
import { MapPlot, type PlotPoint } from "@/components/charts/map-plot";
import { ScopedLink, TeamLink } from "@/components/domain/links";
import { TeamPicker } from "@/components/domain/team-picker";
import { SampleSize, SideDot } from "@/components/kit/badges";
import { BarList } from "@/components/kit/bar-list";
import { DataTable, type Column } from "@/components/kit/data-table";
import { NumberField } from "@/components/kit/draft-field";
import { PageHeader } from "@/components/kit/page-header";
import { Panel } from "@/components/kit/panel";
import { Segmented } from "@/components/kit/segmented";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { S } from "@/lib/api";
import { DASH, mapName, num, pct, plural, prettyId, side } from "@/lib/format";
import { usePageTitle } from "@/lib/page-title";
import { OTHER, SERIES, SIDE } from "@/lib/palette";
import { useApi, useFilters } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { ZONE_NOTE } from "@/lib/sites";
import { averageName, circuitName } from "@/lib/teams";

type OperatorBoard = S["OperatorBoard"];
type Kill = S["OpKill"];
type KillSide = "all" | "attacker" | "defender";

const DEFAULT_MIN = 20;
const MAX_MIN = 1000;
/** Fewer Operator rounds or kills than this are marked as a small sample. */
const SMALL = 20;

const OP_ROUND = "Operator round: the player held an Operator when the buy phase ended, bought in that round or kept from the round before.";
const KILLS_PER_ROUND = "Operator kills in Operator rounds ÷ Operator rounds. Kills with a rifle picked up later in the round are left out, because those rounds are not Operator rounds.";
const SURVIVAL = "Share of Operator rounds that the player survived. A death is not always a lost Operator: the player may have dropped or swapped it before.";

function useTeamName(id: string | null | undefined): string | undefined {
  return useFilters().data?.teams.find((t) => t.id === id)?.name;
}

function sum<T>(rows: T[], value: (row: T) => number): number {
  return rows.reduce((total, row) => total + value(row), 0);
}

/* ───────────────────────── all players and teams ───────────────────────── */

function readMinimum(param: string | null): number {
  const n = Math.round(Number(param ?? DEFAULT_MIN));
  return Number.isFinite(n) ? Math.max(1, Math.min(MAX_MIN, n)) : DEFAULT_MIN;
}

export function OperatorView() {
  const { params, searchParams, setParams } = useScope();
  const team = searchParams.get("team") ?? undefined;
  const minimum = readMinimum(searchParams.get("min_op_rounds"));
  const setMinimum = (v: number) => setParams({ min_op_rounds: v === DEFAULT_MIN ? null : v });
  const q = useApi<OperatorBoard>("/operator", { ...params, team, min_op_rounds: minimum });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-card p-3 ring-1 ring-border">
        <div className="flex items-center gap-1">
          <TeamPicker value={team} onChange={(id) => setParams({ team: id }, { push: true })} placeholder="All teams" className="w-52" />
          {team && (
            <Button variant="ghost" size="sm" onClick={() => setParams({ team: null })}>
              <X /> Clear team
            </Button>
          )}
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Min Operator rounds
          <NumberField label="Min Operator rounds" value={minimum} onCommit={setMinimum} min={1} max={MAX_MIN} />
        </label>
        <p className="text-[11px] text-muted-foreground lg:ml-auto lg:max-w-md">{OP_ROUND}</p>
      </div>
      <QueryView
        query={q}
        loading={<LoadingBlock rows={12} />}
        isEmpty={(d) => d.maps.length === 0}
        empty={q.isPlaceholderData ? <LoadingBlock rows={12} /> : <EmptyState title="No rounds in the current filters">Choose another team, or reset the filters at the top of the page.</EmptyState>}
      >
        {(d) => <Board d={d} team={team} onMinimum={setMinimum} />}
      </QueryView>
    </div>
  );
}

function Board({ d, team, onMinimum }: { d: OperatorBoard; team?: string; onMinimum: (v: number) => void }) {
  const { params, searchParams, withScope } = useScope();
  const name = useTeamName(team) ?? "this team";
  const killsRef = useRef<HTMLDivElement>(null);
  // One team is read next to its circuit: the average on every map, and the other teams.
  const circuitQuery = useApi<OperatorBoard>(team ? "/operator" : null, { ...params, circuit: d.league.circuit, min_op_rounds: d.min_op_rounds });
  const circuit = circuitQuery.isPlaceholderData ? undefined : circuitQuery.data;

  const maps = [...d.maps].sort((a, b) => b.with_op - a.with_op);
  const wanted = searchParams.get("map_name");
  const map = (maps.find((m) => m.map === wanted) ?? maps[0]).map;

  /** This page with another team or map. Everything else in the address stays. */
  const linkTo = (key: "team" | "map_name", value: string) => {
    const next = new URLSearchParams(searchParams.toString());
    next.set(key, value);
    return `/operator?${next}`;
  };
  /** The kills are at the end of the page, so a click on a map goes there. */
  const showKills = () => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    killsRef.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    killsRef.current?.focus({ preventScroll: true });
  };

  return (
    <div className="flex flex-col gap-4">
      <Tiles d={d} team={team} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
        <MapUse d={d} name={team && name} circuit={circuit} linkTo={(m) => linkTo("map_name", m)} onOpen={showKills} />
        {team ? (
          <Panel title="Operator use compared with other teams" description={rankText(circuit?.teams, team, name, d.league.circuit)}>
            <QueryView query={circuitQuery} loading={<LoadingBlock rows={10} />} isEmpty={(c) => circuitQuery.isPlaceholderData || c.teams.length === 0} empty={circuitQuery.isPlaceholderData ? <LoadingBlock rows={10} /> : <NoTeams />}>
              {(c) => <TeamUse teams={c.teams} selected={team} average={d.league} linkTo={(t) => linkTo("team", t)} />}
            </QueryView>
          </Panel>
        ) : (
          <Panel title="Teams that use the Operator most" description={`Share of rounds with an Operator, for the ${plural(d.teams.length, "team")} with at least 5 maps. ${scaleText(d.teams)}`}>
            {d.teams.length ? <TeamUse teams={d.teams} average={d.league} linkTo={(t) => linkTo("team", t)} /> : <NoTeams />}
          </Panel>
        )}
      </div>

      <Panel
        title={team ? `Operator players of ${name}` : "Operator players"}
        description={`At least ${plural(d.min_op_rounds, "Operator round")} in the current filters. Click a player for maps, sides, timing and positions.`}
        info={OP_ROUND}
        bodyClassName="pt-2"
      >
        {d.players.length ? (
          <DataTable
            caption="Operator players"
            dense
            maxHeight={560}
            rows={d.players}
            rowKey={(r) => r.player_id}
            rowHref={(r) => withScope(`/operator/${r.player_id}`)}
            defaultSort="op_rounds"
            columns={[PLAYER_COLUMN, ...(team ? [] : [TEAM_COLUMN]), ...OP_COLUMNS]}
          />
        ) : (
          <EmptyState title={`No player with at least ${plural(d.min_op_rounds, "Operator round")}`}>
            {d.min_op_rounds > 1 ? (
              <Button size="sm" variant="outline" className="mt-1" onClick={() => onMinimum(1)}>
                Show players with fewer Operator rounds
              </Button>
            ) : (
              "Nobody held an Operator when a buy phase ended. Widen the filters at the top of the page."
            )}
          </EmptyState>
        )}
      </Panel>

      <div ref={killsRef} tabIndex={-1} role="region" aria-label="Where Operator kills are taken from" className="scroll-mt-20 outline-none">
        <BoardKills team={team} name={name} maps={maps.map((m) => m.map)} map={map} />
      </div>
    </div>
  );
}

function Tiles({ d, team }: { d: OperatorBoard; team?: string }) {
  const rounds = sum(d.maps, (m) => m.team_rounds);
  const withOp = sum(d.maps, (m) => m.with_op);
  const playerRounds = sum(d.players, (p) => p.op_rounds);
  // The rate per player leaves out picked-up rifles, so it is averaged here instead of dividing all kills by all rounds.
  const heldKills = sum(d.players, (p) => (p.op_kills_per_op_round ?? 0) * p.op_rounds);
  const topMap = d.maps.filter((m) => m.team_rounds >= SMALL).sort((a, b) => (b.op_round_share ?? 0) - (a.op_round_share ?? 0))[0];
  const unit = team ? "rounds" : "team rounds";
  return (
    <StatGrid>
      <StatTile
        accent
        label="Rounds with an Operator"
        value={pct(rounds ? withOp / rounds : null, 1)}
        sub={`${num(withOp)} of ${num(rounds)} ${unit}`}
        info={`Rounds in which at least one player of the team held an Operator when the buy phase ended.${team ? "" : " Every round counts once for each team."}`}
      />
      {team && <StatTile label={averageName(d.league.circuit)} value={pct(d.league.op_round_share, 1)} sub={`${num(d.league.with_op)} of ${num(d.league.team_rounds)} team rounds with an Operator`} />}
      <StatTile label="Operator players" value={num(d.players.length)} sub={`with at least ${plural(d.min_op_rounds, "Operator round")}`} />
      <StatTile label="Kills per Operator round" value={num(playerRounds ? heldKills / playerRounds : null, 2)} sub={`${num(playerRounds)} Operator rounds of the listed players`} info={KILLS_PER_ROUND} />
      <StatTile label="Most used on" value={topMap ? mapName(topMap.map) : DASH} sub={topMap ? `${pct(topMap.op_round_share, 1)} of ${num(topMap.team_rounds)} ${unit}` : `no map with ${SMALL} rounds`} />
      <StatTile
        label="Operator kills"
        value={num(d.total_op_kills)}
        sub={`${num(sum(d.players, (p) => p.op_kills))} by ${plural(d.players.length, "listed player")}`}
        info={`Every kill with an Operator${team ? " by this team" : ""}, also with a rifle picked up during the round and by players below the minimum.`}
      />
      {!team && <StatTile label="Teams" value={num(d.teams.length)} sub="with at least 5 maps" />}
    </StatGrid>
  );
}

/* ───────────── bars: maps and teams ───────────── */

type Share = { op_round_share: number | null };

/** Both bar panels run to 50%, which fits every real team and map. Only a tiny sample can go beyond it. */
function scaleEnd(rows: Share[]): number {
  return rows.some((r) => (r.op_round_share ?? 0) > 0.5) ? 1 : 0.5;
}

function scaleText(rows: Share[]): string {
  return `Bars run from 0 to ${pct(scaleEnd(rows))}.`;
}

function rankText(teams: S["OpTeam"][] | undefined, team: string, name: string, circuit: string): string {
  const group = `${circuit === "all" ? "" : `${circuitName(circuit)} `}teams with at least 5 maps`;
  if (!teams) return `Share of rounds with an Operator, for ${group}.`;
  const rank = teams.findIndex((t) => t.team_id === team) + 1;
  return `Share of rounds with an Operator, for ${group}. ${rank ? `Here ${name} is number ${rank} of ${teams.length}.` : `Too few maps to list ${name}.`} ${scaleText(teams)}`;
}

const NoTeams = () => <EmptyState title="No team with at least 5 maps">Widen the filters at the top of the page.</EmptyState>;

function MapUse({ d, name, circuit, linkTo, onOpen }: { d: OperatorBoard; name?: string; circuit?: OperatorBoard; linkTo: (map: string) => string; onOpen: () => void }) {
  const rounds = sum(d.maps, (m) => m.team_rounds);
  const share = rounds ? sum(d.maps, (m) => m.with_op) / rounds : null;
  return (
    <Panel
      title="Operator use by map"
      description={
        name
          ? `Share of rounds in which ${name} had an Operator, and the ${averageName(d.league.circuit)} on the same map. ${scaleText(d.maps)} Choose a map to see its kills.`
          : `Share of team rounds with an Operator. ${scaleText(d.maps)} Choose a map to see its kills.`
      }
      info={OP_ROUND}
    >
      <BarList
        max={scaleEnd(d.maps)}
        reference={share}
        referenceLabel={`${name ?? "All teams"} on all maps: ${pct(share, 1)}`}
        rows={[...d.maps]
          .sort((a, b) => (b.op_round_share ?? 0) - (a.op_round_share ?? 0))
          .map((m) => ({
            key: m.map,
            label: (
              <Link href={linkTo(m.map)} scroll={false} onNavigate={onOpen} className="hover:text-primary hover:underline focus-visible:text-primary focus-visible:underline">
                {mapName(m.map)}
              </Link>
            ),
            sub: `${num(m.with_op)} of ${num(m.team_rounds)} rounds`,
            value: m.op_round_share,
            display: name ? (
              <span className="inline-block w-20">
                {pct(m.op_round_share, 1)}
                <span className="block text-[11px] font-normal text-muted-foreground">average {pct(circuit?.maps.find((c) => c.map === m.map)?.op_round_share, 1)}</span>
              </span>
            ) : (
              pct(m.op_round_share, 1)
            ),
          }))}
      />
    </Panel>
  );
}

function TeamUse({ teams, selected, average, linkTo }: { teams: S["OpTeam"][]; selected?: string; average: S["OpReference"]; linkTo: (team: string) => string }) {
  // The API sorts by share. The selected team is listed first, the others keep their place.
  const rows = teams.map((t, i) => ({ ...t, place: i + 1 })).sort((a, b) => Number(b.team_id === selected) - Number(a.team_id === selected));
  return (
    <>
      <BarList
        className="scrollbar-thin max-h-[520px] overflow-y-auto pr-2"
        max={scaleEnd(teams)}
        reference={average.op_round_share}
        rows={rows.map((t) => ({
          key: t.team_id,
          label: `${t.place}. ${t.name}`,
          title: t.name,
          sub: `${num(t.rounds_with_op)} of ${num(t.team_rounds)} rounds`,
          value: t.op_round_share,
          display: pct(t.op_round_share, 1),
          href: t.team_id === selected ? undefined : linkTo(t.team_id),
          color: selected && t.team_id !== selected ? OTHER : SERIES[0],
        }))}
      />
      <div className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
        <span className="inline-block h-3 border-l-[1.5px] border-dashed border-muted-foreground" aria-hidden />
        {averageName(average.circuit)}: {pct(average.op_round_share, 1)} of {num(average.team_rounds)} team rounds
      </div>
    </>
  );
}

/* ───────────── tables ───────────── */

const PLAYER_COLUMN: Column<S["OpPlayer"]> = {
  key: "name",
  header: "Player",
  sort: (r) => r.name.toLowerCase(),
  cell: (r) => (
    <ScopedLink href={`/operator/${r.player_id}`} className="font-medium hover:text-primary hover:underline">
      {r.name}
    </ScopedLink>
  ),
};

const TEAM_COLUMN: Column<S["OpPlayer"]> = {
  key: "team",
  header: "Latest team",
  sort: (r) => r.team_name,
  cell: (r) => <span className="text-muted-foreground">{r.team_name ?? DASH}</span>,
  info: "The team of the player's latest map in the current filters. The numbers cover all teams the player played for in these filters.",
};

/** Rounds with an Operator and what came of them, for players and for the maps of one player. */
const OP_COLUMNS: Column<S["OpBlock"]>[] = [
  {
    key: "op_rounds",
    header: "Operator rounds",
    align: "right",
    sort: (r) => r.op_rounds,
    cell: (r) => (r.op_rounds < SMALL ? <SampleSize n={r.op_rounds} min={SMALL} unit="Operator rounds" /> : num(r.op_rounds)),
  },
  {
    key: "share",
    header: "Of all rounds",
    align: "right",
    sort: (r) => r.op_round_share,
    cell: (r) => (
      <>
        {pct(r.op_round_share)} <span className="inline-block min-w-11 text-left text-[11px] text-muted-foreground">of {num(r.rounds)}</span>
      </>
    ),
  },
  { key: "kills", header: "Operator kills", align: "right", sort: (r) => r.op_kills, cell: (r) => num(r.op_kills), info: "Every kill with an Operator, also with a rifle picked up during the round." },
  { key: "kpr", header: "Kills per Operator round", align: "right", sort: (r) => r.op_kills_per_op_round, cell: (r) => num(r.op_kills_per_op_round, 2), info: KILLS_PER_ROUND },
  { key: "fk", header: "First kills", align: "right", sort: (r) => r.op_first_kills, cell: (r) => num(r.op_first_kills), info: "Operator kills that were the first kill of the round." },
  { key: "kd", header: "K/D", align: "right", sort: (r) => r.op_round_kd, cell: (r) => num(r.op_round_kd, 2), info: "All kills and deaths in Operator rounds, with any weapon." },
  { key: "wr", header: "Rounds won", align: "right", sort: (r) => r.op_round_win_rate, cell: (r) => pct(r.op_round_win_rate), info: "Share of Operator rounds that the team won." },
  { key: "surv", header: "Survived", align: "right", sort: (r) => r.op_round_survival, cell: (r) => pct(r.op_round_survival), info: SURVIVAL },
];

/* ───────────── kills on one map ───────────── */

/** `/operator/kills` returns at most this many kills. */
const KILL_LIMIT = 3000;

function BoardKills({ team, name, maps, map }: { team?: string; name: string; maps: string[]; map: string }) {
  const { params, setParams } = useScope();
  const players = useFilters().data?.players;
  const names = useMemo(() => new Map((players ?? []).map((p) => [p.id, p.name])), [players]);
  const [killSide, setKillSide] = useState<KillSide>("all");
  const q = useApi<Kill[]>("/operator/kills", { ...params, map: undefined, map_name: map, team });
  return (
    <Panel
      title="Where Operator kills are taken from"
      description={`${mapName(map)}${team ? `, kills by ${name}` : ""}: the dot is the shooter, the line ends at the victim.`}
      info={ZONE_NOTE}
      action={<KillControls maps={maps} map={map} onMap={(m) => setParams({ map_name: m })} killSide={killSide} onSide={setKillSide} />}
    >
      <QueryView
        query={q}
        loading={<LoadingKills />}
        // The previous answer can belong to another map: it must not be drawn on this one.
        isEmpty={(kills) => q.isPlaceholderData || kills.length === 0}
        empty={q.isPlaceholderData ? <LoadingKills /> : <EmptyState title={`No Operator kills on ${mapName(map)}`}>Choose another map, or widen the filters at the top of the page.</EmptyState>}
      >
        {(kills) => <KillMap key={map} map={map} kills={kills} killSide={killSide} names={names} note={kills.length === KILL_LIMIT ? `A random sample of ${num(KILL_LIMIT)} kills.` : undefined} />}
      </QueryView>
    </Panel>
  );
}

/** As high as the plot, so that the page does not jump while another map loads. */
const LoadingKills = () => <LoadingBlock className="min-h-[40rem]" rows={10} />;

function KillControls({ maps, map, onMap, killSide, onSide }: { maps: string[]; map: string; onMap: (map: string) => void; killSide: KillSide; onSide: (side: KillSide) => void }) {
  return (
    <>
      <Select value={map} onValueChange={onMap}>
        <SelectTrigger size="sm" className="h-8 w-32 text-xs" aria-label="Map">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {maps.map((m) => (
            <SelectItem key={m} value={m}>
              {mapName(m)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Segmented
        label="Side of the shooter"
        value={killSide}
        onChange={onSide}
        options={[
          ["all", "Both"],
          ["attacker", <><SideDot side="attacker" /> Attack</>],
          ["defender", <><SideDot side="defender" /> Defense</>],
        ]}
      />
    </>
  );
}

function killPoints(kills: Kill[], names?: Map<string, string>): PlotPoint[] {
  return kills.map((k) => {
    const name = k.killer_id && names?.get(k.killer_id);
    return {
      x: k.killer_x,
      y: k.killer_y,
      x2: k.victim_x,
      y2: k.victim_y,
      color: k.killer_side === "attacker" ? SIDE.attacker : SIDE.defender,
      r: k.is_first_kill ? 4.5 : 3.2,
      tip: (
        <div>
          <div className="font-medium">
            {name && `${name} · `}
            {side(k.killer_side)}
            {k.is_first_kill && " · first kill"}
          </div>
          <div className="text-muted-foreground">
            {k.killer_zone ?? "unknown zone"} → {k.victim_zone ?? "unknown zone"}
          </div>
          {k.t_ms !== null && <div className="text-muted-foreground">{Math.round(k.t_ms / 1000)} s after the buy phase</div>}
        </div>
      ),
    };
  });
}

type ZoneRow = { zone: string; kills: number; firstKills: number; target: string | null; targetKills: number };

/** A target zone is named only from this many kills up. */
const MIN_TARGET = 3;

/** Kills per shooter zone, and the zone that most of the victims stood in. */
function zoneRows(kills: Kill[]): ZoneRow[] {
  const zones = new Map<string, { kills: number; firstKills: number; targets: Map<string, number> }>();
  for (const k of kills) {
    if (!k.killer_zone) continue;
    const z = zones.get(k.killer_zone) ?? { kills: 0, firstKills: 0, targets: new Map<string, number>() };
    z.kills += 1;
    z.firstKills += k.is_first_kill ? 1 : 0;
    if (k.victim_zone) z.targets.set(k.victim_zone, (z.targets.get(k.victim_zone) ?? 0) + 1);
    zones.set(k.killer_zone, z);
  }
  return [...zones].map(([zone, z]) => {
    const [first, second] = [...z.targets].sort((a, b) => b[1] - a[1]);
    const leads = first && first[1] >= MIN_TARGET && first[1] > (second?.[1] ?? 0);
    return { zone, kills: z.kills, firstKills: z.firstKills, target: leads ? first[0] : null, targetKills: leads ? first[1] : 0 };
  });
}

/** The zone of the shooter, with the main target zone under it. A column of its own would not fit next to the map. */
const ZONE: Column<ZoneRow> = {
  key: "zone",
  header: "Shooter zone",
  sort: (r) => r.zone,
  cell: (r) => (
    <>
      <span className="font-medium">{r.zone}</span>
      {r.target && (
        <span className="block max-w-36 text-[11px] whitespace-normal text-muted-foreground sm:max-w-none">
          {num(r.targetKills)} of {num(r.kills)} victims in {r.target}
        </span>
      )}
    </>
  ),
};
const TARGET_INFO = `The small line names the zone where most victims of these shots stood. It needs at least ${MIN_TARGET} of them there, and no other zone with as many.`;

/** Shooter positions on one map with the shooter zones next to them. Give it key={map}: another map starts with its own floor and no marked zone. */
function KillMap({ map, kills, killSide, names, note }: { map: string; kills: Kill[]; killSide: KillSide; names?: Map<string, string>; note?: string }) {
  const [zone, setZone] = useState<string | null>(null);
  const geometry = useApi<S["MapGeometryOut"]>(`/maps/${encodeURIComponent(map)}/geometry`, undefined, { staleTime: 60 * 60_000 });
  const geo = geometry.data;
  const shown = useMemo(() => kills.filter((k) => killSide === "all" || k.killer_side === killSide), [kills, killSide]);
  const points = useMemo(() => killPoints(shown, names), [shown, names]);
  const zones = useMemo(() => zoneRows(shown), [shown]);
  if (!shown.length) return <EmptyState title={`No Operator kills on ${killSide === "attacker" ? "attack" : "defense"} on ${mapName(map)}`}>Choose both sides or another map.</EmptyState>;
  // Without the shape of the map the plot would first be drawn at another scale and then jump.
  if (geometry.isLoading) return <LoadingKills />;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div>
        <MapPlot
          ariaLabel={`Positions of ${plural(shown.length, "Operator kill")} on ${mapName(map)}. The table lists them by zone.`}
          points={points}
          showLines
          bounds={geo?.bounds}
          floor={geo?.floor}
          sites={(geo?.sites ?? []).map((s) => ({ label: s.site, x: s.centroid_x, y: s.centroid_y }))}
          callouts={geo?.callouts}
          highlightZone={zone}
        />
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
          <LegendItem color={SIDE.attacker} label="Attack" />
          <LegendItem color={SIDE.defender} label="Defense" />
          <span>{plural(shown.length, "kill")}, larger dots are first kills</span>
          {shown.length < SMALL && <SampleSize n={shown.length} min={SMALL} unit="kills" />}
          {note && <span>{note}</span>}
        </div>
        {geo?.floor && <p className="mt-1 text-[11px] text-muted-foreground">Floor shape drawn from logged positions, not game art.</p>}
      </div>
      <DataTable
        caption="Zones of the shooter"
        dense
        maxHeight={600}
        rows={zones}
        rowKey={(r) => r.zone}
        defaultSort="kills"
        onRowHover={(r) => setZone(r?.zone ?? null)}
        highlight={(r) => r.zone === zone}
        columns={[
          { ...ZONE, info: zones.some((r) => r.target) ? TARGET_INFO : undefined },
          { key: "kills", header: "Kills", align: "right", sort: (r) => r.kills, cell: (r) => num(r.kills) },
          { key: "share", header: "Share", align: "right", sort: (r) => r.kills, cell: (r) => pct(r.kills / shown.length), info: `Share of the ${plural(shown.length, "kill")} on the plot.` },
          { key: "firstKills", header: "First kills", align: "right", sort: (r) => r.firstKills, cell: (r) => num(r.firstKills) },
        ]}
      />
    </div>
  );
}

/* ───────────────────────── one player ───────────────────────── */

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
  usePageTitle(`${d.player.name}, Operator`);
  const s = d.summary;
  const teamName = useTeamName(d.player.latest_team_id);
  const ofOpRounds = (rate: number | null) => `${num(Math.round((rate ?? 0) * s.op_rounds))} of ${plural(s.op_rounds, "Operator round")}`;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow="Operator profiler"
        title={d.player.name}
        description={
          <>
            {teamName && (
              <>
                Latest team: <TeamLink id={d.player.latest_team_id} name={teamName} /> ·{" "}
              </>
            )}
            Rounds with an Operator in the current filters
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
        <EmptyState title="No Operator rounds in the current filters">
          This player never held an Operator when the buy phase ended.
          {s.op_kills > 0 && ` ${plural(s.op_kills, "Operator kill")} came from a rifle picked up during the round.`} Widen the filters at the top of the page.
        </EmptyState>
      ) : (
        <>
          <StatGrid>
            <StatTile accent label="Operator rounds" value={num(s.op_rounds)} sub={`${pct(s.op_round_share)} of ${plural(s.rounds, "round")}`} info={OP_ROUND} />
            <StatTile label="Operator kills" value={num(s.op_kills)} sub={`${num(s.op_kills_per_op_round, 2)} per Operator round`} info={`The total counts every kill with an Operator. The rate: ${KILLS_PER_ROUND}`} />
            <StatTile label="Operator first kills" value={num(s.op_first_kills)} sub={`${pct(s.op_kills ? s.op_first_kills / s.op_kills : null)} of the Operator kills`} info="Operator kills that were the first kill of the round." />
            <StatTile label="K/D in Operator rounds" value={num(s.op_round_kd, 2)} sub="with any weapon" />
            <StatTile label="Operator rounds won" value={pct(s.op_round_win_rate)} sub={ofOpRounds(s.op_round_win_rate)} />
            <StatTile label="Survived" value={pct(s.op_round_survival)} sub={ofOpRounds(s.op_round_survival)} info={SURVIVAL} />
          </StatGrid>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
            <OpSides d={d} />
            <KillTiming timing={d.kill_timing} />
          </div>

          <Panel title="By map" bodyClassName="pt-2">
            <DataTable
              caption="Operator rounds by map"
              dense
              rows={d.maps}
              rowKey={(r) => r.key ?? "none"}
              defaultSort="op_rounds"
              columns={[{ key: "map", header: "Map", sort: (r) => r.key, cell: (r) => <span className="font-medium">{mapName(r.key)}</span> }, ...OP_COLUMNS]}
            />
          </Panel>

          <PlayerKills d={d} />

          <Panel title="How these numbers are counted" bodyClassName="pt-2">
            <ul className="flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground">
              {d.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </Panel>
        </>
      )}
    </div>
  );
}

function OpSides({ d }: { d: S["PlayerOperator"] }) {
  const others = d.other_snipers.map((w) => `${prettyId(w.weapon)} ${plural(w.kills, "kill")}`).join(" · ");
  return (
    <Panel title="Attack vs defense" description="Operator use on each side" footer={`Other sniper rifles: ${others || "no kills with an Outlaw or a Marshal"}`}>
      <div className="grid grid-cols-2 gap-3">
        {(["attacker", "defender"] as const).map((key) => {
          const r = d.sides.find((x) => x.key === key);
          return (
            <div key={key} className="rounded-lg bg-muted/30 p-3 ring-1 ring-border">
              <div className="flex flex-wrap items-center gap-x-1.5 text-xs font-medium">
                <SideDot side={key} /> {side(key)}
                {r && r.op_rounds < SMALL && <SampleSize n={r.op_rounds} min={SMALL} unit="Operator rounds" className="ml-auto" />}
              </div>
              <p className="tabular mt-0.5 mb-2 text-[11px] text-muted-foreground">{r ? `${num(r.op_rounds)} of ${plural(r.rounds, "round")} (${pct(r.op_round_share)})` : "No Operator rounds"}</p>
              {r && (
                <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 text-xs">
                  <dt className="text-muted-foreground">Operator kills</dt>
                  <dd className="tabular text-right">{num(r.op_kills)}</dd>
                  <dt className="text-muted-foreground">Kills per Operator round</dt>
                  <dd className="tabular text-right">{num(r.op_kills_per_op_round, 2)}</dd>
                  <dt className="text-muted-foreground">First kills</dt>
                  <dd className="tabular text-right">{num(r.op_first_kills)}</dd>
                  <dt className="text-muted-foreground">K/D, any weapon</dt>
                  <dd className="tabular text-right">{num(r.op_round_kd, 2)}</dd>
                  <dt className="text-muted-foreground">Rounds won</dt>
                  <dd className="tabular text-right">{pct(r.op_round_win_rate)}</dd>
                  <dt className="text-muted-foreground">Survived</dt>
                  <dd className="tabular text-right">{pct(r.op_round_survival)}</dd>
                </dl>
              )}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

const WINDOW_S = 10;

/** Every 10-second window from the end of the buy phase to the last kill, also the empty ones. The API starts at the first kill. */
function timingRows(timing: S["TimingBucket"][]): { window: string; start: string; kills: number }[] {
  if (!timing.length) return [];
  const kills = new Map(timing.map((t) => [t.bucket_start_s, t.kills]));
  const windows = Math.max(...kills.keys()) / WINDOW_S + 1;
  return Array.from({ length: windows }, (_, i) => {
    const start = i * WINDOW_S;
    return { window: `${start}–${start + WINDOW_S} s`, start: `${start}s`, kills: kills.get(start) ?? 0 };
  });
}

function KillTiming({ timing }: { timing: S["TimingBucket"][] }) {
  const rows = timingRows(timing);
  const total = sum(rows, (r) => r.kills);
  return (
    <Panel
      title="When Operator kills happen"
      description={`${plural(total, "kill")} by 10-second window after the buy phase`}
      info="This shows when kills happen, not why. Fewer rounds last until the late windows, so a drop there is normal."
    >
      {rows.length ? (
        <ChartFrame
          legend={total < SMALL && <SampleSize n={total} min={SMALL} unit="kills" />}
          chart={
            <ColumnChart
              data={rows}
              x="start"
              series={[{ key: "kills", label: "Operator kills", color: SERIES[0] }]}
              height={220}
              allTicks
              // Half kills do not exist: the axis of a small sample would show 0.5 and 1.5.
              fmt={(v) => (Number.isInteger(v) ? num(v) : "")}
              tipLabel={(r) => `${r.window} after the buy phase`}
            />
          }
          table={<MiniTable head={["After the buy phase", "Operator kills"]} rows={rows.map((r) => [r.window, num(r.kills)])} />}
        />
      ) : (
        <EmptyState title="No Operator kills in the current filters" />
      )}
    </Panel>
  );
}

/** The API sends at most this many kills of one player. */
const PLAYER_KILL_LIMIT = 2000;

function PlayerKills({ d }: { d: S["PlayerOperator"] }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [killSide, setKillSide] = useState<KillSide>("all");
  const byMap = useMemo(() => {
    const groups = new Map<string, Kill[]>();
    for (const k of d.kills) {
      if (!k.map) continue;
      const group = groups.get(k.map);
      if (group) group.push(k);
      else groups.set(k.map, [k]);
    }
    return new Map([...groups].sort((a, b) => b[1].length - a[1].length));
  }, [d.kills]);
  const maps = [...byMap.keys()];
  // Other filters can take the chosen map out of the list.
  const map = chosen && byMap.has(chosen) ? chosen : maps[0];
  return (
    <Panel
      title="Operator positions"
      description={map ? `${mapName(map)}: the dot is ${d.player.name}, the line ends at the victim.` : undefined}
      info={ZONE_NOTE}
      action={map && <KillControls maps={maps} map={map} onMap={setChosen} killSide={killSide} onSide={setKillSide} />}
    >
      {map ? (
        <KillMap key={map} map={map} kills={byMap.get(map) ?? []} killSide={killSide} note={d.kills.length === PLAYER_KILL_LIMIT ? `From the latest ${num(PLAYER_KILL_LIMIT)} kills.` : undefined} />
      ) : (
        <EmptyState title="No Operator kills with a position in the current filters" />
      )}
    </Panel>
  );
}
