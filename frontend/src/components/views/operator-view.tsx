"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { MapSilhouette } from "@/components/charts/map-shape";
import { NameCell } from "@/components/domain/links";
import { KillControls, KillMap, KILLS_PER_ROUND, LoadingKills, OP_COLUMNS, OP_ROUND, SMALL, type KillSide, type OperatorKill } from "@/components/domain/operator";
import { TeamPicker } from "@/components/domain/team-picker";
import { TitleBoard } from "@/components/kit/board";
import { DataTable } from "@/components/kit/data-table";
import { NumberField } from "@/components/kit/draft-field";
import { Rate } from "@/components/kit/figure";
import { InfoTip } from "@/components/kit/info-tip";
import { RateBar } from "@/components/kit/interval";
import { Section, Sections } from "@/components/kit/sections";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Desk, PageBody } from "@/components/shell/desk";
import { Button } from "@/components/ui/button";
import { FIRST } from "@/lib/ahead";
import type { S } from "@/lib/api";
import { DASH, mapName, num, pct, plural } from "@/lib/format";
import { onPage } from "@/lib/on-page";
import { goTo } from "@/lib/opening";
import { useApi, useFilters, useOurs } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { ZONE_NOTE } from "@/lib/sites";
import { averageName, circuitName } from "@/lib/teams";
import { cn } from "@/lib/utils";

type OperatorBoard = S["OperatorBoard"];
type Tone = "us" | "them" | "plain";

const DEFAULT_MIN = FIRST.operator.min_op_rounds;
const MAX_MIN = 1000;
/** Rows at first. */
const TEAMS = 13;
const PLAYERS = 20;

const sum = <T,>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0);

function readMinimum(param: string | null): number {
  const n = Math.round(Number(param ?? DEFAULT_MIN));
  return Number.isFinite(n) ? Math.max(1, Math.min(MAX_MIN, n)) : DEFAULT_MIN;
}

/** All players and teams, or the players of one team. */
export function OperatorView() {
  const { params, searchParams, setParams } = useScope();
  const ours = useOurs();
  const team = searchParams.get("team") ?? undefined;
  const name = useFilters().data?.teams.find((t) => t.id === team)?.name;
  const tone: Tone = !team ? "plain" : ours.has(team) ? "us" : "them";
  const minimum = readMinimum(searchParams.get("min_op_rounds"));
  const setMinimum = (v: number) => setParams({ min_op_rounds: v === DEFAULT_MIN ? null : v });
  const q = useApi<OperatorBoard>("/operator", { ...params, team, min_op_rounds: minimum });

  return (
    <Sections>
      <TitleBoard title="Operator" tone={tone} slim={<span className="truncate">{name}</span>}>
        <p>Who uses the Operator, on which maps, how often it brings kills and opening picks, and where those kills are taken from.</p>
        <div className="no-print flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="flex items-center gap-1">
            <TeamPicker value={team} onChange={(id) => setParams({ team: id }, { push: true })} placeholder="All teams" className="w-52" />
            {team && (
              <Button variant="ghost" onClick={() => setParams({ team: null })}>
                <X /> Clear
              </Button>
            )}
          </span>
          <label className="flex items-center gap-2.5 text-sm">
            At least this many Operator rounds
            <NumberField label="At least this many Operator rounds" value={minimum} onCommit={setMinimum} min={1} max={MAX_MIN} />
          </label>
        </div>
      </TitleBoard>
      <Desk />
      <PageBody>
        <QueryView
          query={q}
          loading={<LoadingBlock rows={14} className="mt-10" />}
          className={q.data ? undefined : "mt-10"}
          isEmpty={(d) => d.maps.length === 0}
          empty={
            q.isPlaceholderData ? (
              <LoadingBlock rows={14} className="mt-10" />
            ) : (
              <EmptyState title="No rounds in the current filters" className="mt-10">
                Choose another team, or reset the filters in the strip above.
              </EmptyState>
            )
          }
        >
          {(d) => <Overview d={d} team={team} name={name ?? "this team"} tone={tone} onMinimum={setMinimum} />}
        </QueryView>
      </PageBody>
    </Sections>
  );
}

function Overview({ d, team, name, tone, onMinimum }: { d: OperatorBoard; team?: string; name: string; tone: Tone; onMinimum: (v: number) => void }) {
  const { params, searchParams, withScope } = useScope();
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
  return (
    <div>
      <Numbers d={d} team={team} name={name} />
      <Section
        id="use"
        label="Maps and teams"
        title="Where it is used most"
        info={OP_ROUND}
        aside={<p>The share of rounds with an Operator. {team ? `The white line is the ${averageName(d.league.circuit)}, on the left for the same map.` : "The white line is the share of all teams together."}</p>}
      >
        <div className="halves items-start gap-y-10">
          <div className="min-w-0">
            <h3 className="text-lg leading-tight font-bold">{team ? `${name} by map` : "By map"}</h3>
            <p className="mt-1 mb-3 text-sm text-muted-foreground">{scaleText(d.maps)} Choose a map to see its kills.</p>
            <MapUse d={d} name={team && name} circuit={circuit} tone={tone} linkTo={(m) => linkTo("map_name", m)} />
          </div>
          <div className="min-w-0">
            <h3 className="text-lg leading-tight font-bold">{team ? "Next to the other teams" : "By team"}</h3>
            <p className="mt-1 mb-3 text-sm text-muted-foreground">
              {team ? rankText(circuit?.teams, team, name, d.league.circuit) : `${plural(d.teams.length, "team")} with at least 5 maps. ${scaleText(d.teams)} Choose a team to see its players.`}
            </p>
            {team ? (
              <QueryView query={circuitQuery} loading={<LoadingBlock rows={10} />} isEmpty={(c) => circuitQuery.isPlaceholderData || c.teams.length === 0} empty={circuitQuery.isPlaceholderData ? <LoadingBlock rows={10} /> : <NoTeams />}>
                {(c) => <TeamUse teams={c.teams} selected={team} average={d.league} linkTo={(t) => linkTo("team", t)} />}
              </QueryView>
            ) : d.teams.length ? (
              <TeamUse teams={d.teams} average={d.league} linkTo={(t) => linkTo("team", t)} />
            ) : (
              <NoTeams />
            )}
          </div>
        </div>
      </Section>

      <Section
        id="players"
        label="Players"
        title={team ? `Operator players of ${name}` : "Operator players"}
        info={OP_ROUND}
        aside={
          <p>
            At least {plural(d.min_op_rounds, "Operator round")} in the current filters. Open a player for maps, sides, timing and positions.
            {!team && " The team is the one of the player's latest map, the numbers cover all teams the player played for."}
          </p>
        }
      >
        {d.players.length ? (
          <DataTable
            caption="Operator players"
            rows={d.players}
            rowKey={(r) => r.player_id}
            rowHref={(r) => withScope(`/operator/${encodeURIComponent(r.player_id)}`)}
            defaultSort="op_rounds"
            limit={PLAYERS}
            unit="players"
            columns={[
              { key: "name", header: "Player", className: "h-14 max-w-60 phone:max-w-44", sort: (r) => r.name.toLowerCase(), cell: (r) => <NameCell href={`/operator/${encodeURIComponent(r.player_id)}`} name={r.name} sub={!team && (r.team_name ?? DASH)} /> },
              ...OP_COLUMNS,
            ]}
          />
        ) : (
          <EmptyState title={`No player with at least ${plural(d.min_op_rounds, "Operator round")}`}>
            {d.min_op_rounds > 1 ? (
              <Button size="sm" variant="outline" className="mt-1" onClick={() => onMinimum(1)}>
                Show players with fewer Operator rounds
              </Button>
            ) : (
              "Nobody held an Operator when a buy phase ended. Widen the filters in the strip above."
            )}
          </EmptyState>
        )}
      </Section>

      <Kills team={team} name={name} maps={maps.map((m) => m.map)} map={map} />
    </div>
  );
}

function Numbers({ d, team, name }: { d: OperatorBoard; team?: string; name: string }) {
  const rounds = sum(d.maps, (m) => m.team_rounds);
  const withOp = sum(d.maps, (m) => m.with_op);
  const playerRounds = sum(d.players, (p) => p.op_rounds);
  // The rate per player leaves out picked-up rifles, so it is averaged here instead of dividing all kills by all rounds.
  const heldKills = sum(d.players, (p) => (p.op_kills_per_op_round ?? 0) * p.op_rounds);
  const topMap = d.maps.filter((m) => m.team_rounds >= SMALL).sort((a, b) => (b.op_round_share ?? 0) - (a.op_round_share ?? 0))[0];
  const unit = team ? "rounds" : "team rounds";
  return (
    <Section id="numbers" label="Numbers" title={team ? `The Operator at ${name}` : "The Operator in numbers"} aside={<p>{OP_ROUND}</p>}>
      <StatGrid big>
        <StatTile
          label="Rounds with an Operator"
          value={<Rate value={rounds ? withOp / rounds : null} />}
          sub={`${num(withOp)} of ${num(rounds)} ${unit}`}
          info={`Rounds in which at least one player of the team held an Operator when the buy phase ended.${team ? "" : " Every round counts once for each team."}`}
        />
        {team && <StatTile label={averageName(d.league.circuit)} value={<Rate value={d.league.op_round_share} />} sub={`${num(d.league.with_op)} of ${num(d.league.team_rounds)} team rounds with an Operator`} />}
        <StatTile label="Kills per Operator round" value={num(playerRounds ? heldKills / playerRounds : null, 2)} sub={`${num(playerRounds)} Operator rounds of the listed players`} info={KILLS_PER_ROUND} />
        <StatTile
          label="Operator kills"
          value={num(d.total_op_kills)}
          sub={`${num(sum(d.players, (p) => p.op_kills))} by ${plural(d.players.length, "listed player")}`}
          info={`Every kill with an Operator${team ? " by this team" : ""}, also with a rifle picked up during the round and by players below the minimum.`}
        />
        <StatTile label="Operator players" value={num(d.players.length)} sub={`with at least ${plural(d.min_op_rounds, "Operator round")}`} />
        <StatTile label="Most used on" value={topMap ? mapName(topMap.map) : DASH} sub={topMap ? `${pct(topMap.op_round_share, 1)} of ${num(topMap.team_rounds)} ${unit}` : `no map with ${SMALL} rounds`} />
      </StatGrid>
    </Section>
  );
}

/* ───────────── maps and teams ───────────── */

type Share = { op_round_share: number | null };

/** Both lists run to 50%, which fits every real team and map. Only a tiny sample can go beyond it. */
const scaleEnd = (rows: Share[]) => (rows.some((r) => (r.op_round_share ?? 0) > 0.5) ? 1 : 0.5);
const scaleText = (rows: Share[]) => `Bars run from 0 to ${pct(scaleEnd(rows))}.`;

function rankText(teams: S["OpTeam"][] | undefined, team: string, name: string, circuit: string): string {
  const group = `${circuit === "all" ? "" : `${circuitName(circuit)} `}teams with at least 5 maps`;
  if (!teams) return `The ${group}.`;
  const rank = teams.findIndex((t) => t.team_id === team) + 1;
  return `${rank ? `${name} is number ${rank} of the ${teams.length} ${group}.` : `Too few maps to list ${name} among the ${teams.length} ${group}.`} ${scaleText(teams)}`;
}

const NoTeams = () => <EmptyState title="No team with at least 5 maps">Widen the filters in the strip above.</EmptyState>;

/** The kills are at the end of the page, so a click on a map goes there. */
function showKills() {
  const kills = onPage("kills");
  if (!kills) return;
  goTo(kills);
  kills.focus({ preventScroll: true });
}

function MapUse({ d, name, circuit, tone, linkTo }: { d: OperatorBoard; name?: string; circuit?: OperatorBoard; tone: Tone; linkTo: (map: string) => string }) {
  const end = scaleEnd([...d.maps, ...(circuit?.maps ?? [])]);
  const all = sum(d.maps, (m) => m.team_rounds);
  const share = all ? sum(d.maps, (m) => m.with_op) / all : null;
  return (
    <>
      <ul className="border-b border-border">
        {[...d.maps]
          .sort((a, b) => (b.op_round_share ?? 0) - (a.op_round_share ?? 0))
          .map((m) => {
            const average = name ? circuit?.maps.find((c) => c.map === m.map)?.op_round_share : share;
            const few = m.team_rounds < SMALL;
            return (
              <li key={m.map} className="relative grid min-h-13 grid-cols-[2.75rem_minmax(0,8.5rem)_minmax(0,1fr)_5.5rem] items-center gap-3.5 border-t border-border py-1.5 hover:bg-card phone:grid-cols-[minmax(0,8rem)_minmax(0,1fr)_5rem]">
                <MapSilhouette map={m.map} className="h-9 w-11 phone:hidden" />
                <span className="min-w-0 leading-tight">
                  <Link href={linkTo(m.map)} scroll={false} onNavigate={showKills} className="text-[0.9375rem] font-semibold after:absolute after:inset-0">
                    {mapName(m.map)}
                  </Link>
                  <span className="block text-xs text-muted-foreground">
                    {num(m.with_op)} of {num(m.team_rounds)}
                  </span>
                </span>
                <RateBar rate={m.op_round_share} average={average} domain={[0, end]} tone={tone} few={few} className="h-3" />
                <span className="text-right leading-tight">
                  <Rate value={m.op_round_share} className={cn("type-figure text-[1.375rem]", few && "text-faint")} />
                  {name && <span className="block text-xs text-muted-foreground">average {pct(average, 1)}</span>}
                </span>
              </li>
            );
          })}
      </ul>
      <p className="mt-2.5 text-xs text-muted-foreground">
        {name ?? "All teams"} on all maps: {pct(share, 1)}.
      </p>
    </>
  );
}

function TeamUse({ teams, selected, average, linkTo }: { teams: S["OpTeam"][]; selected?: string; average: S["OpReference"]; linkTo: (team: string) => string }) {
  const ours = useOurs();
  // The API sorts by share. The selected team is listed first, the others keep their place.
  const rows = useMemo(() => teams.map((t, i) => ({ ...t, place: i + 1 })).sort((a, b) => Number(b.team_id === selected) - Number(a.team_id === selected)), [teams, selected]);
  const end = scaleEnd(teams);
  const tone = (id: string) => (ours.has(id) ? "us" : id === selected ? "them" : "plain");
  return (
    <>
      <DataTable
        caption="Teams and their use of the Operator"
        rows={rows}
        rowKey={(t) => t.team_id}
        rowHref={(t) => (t.team_id === selected ? undefined : linkTo(t.team_id))}
        highlight={(t) => t.team_id === selected}
        mark="chosen"
        limit={TEAMS}
        unit="teams"
        columns={[
          {
            key: "team",
            header: "Team",
            className: "h-13 max-w-56 phone:max-w-40",
            sort: (t) => t.name.toLowerCase(),
            cell: (t) => <NameCell href={linkTo(t.team_id)} name={t.name} rank={t.place} sub={`${num(t.rounds_with_op)} of ${num(t.team_rounds)} rounds`} />,
          },
          { key: "bar", header: <span className="sr-only">Share as a bar</span>, className: "w-[32%]", cell: (t) => <RateBar rate={t.op_round_share} average={average.op_round_share} domain={[0, end]} tone={tone(t.team_id)} className="h-3 min-w-14" /> },
          { key: "share", header: "Rounds with it", align: "right", sort: (t) => t.op_round_share, cell: (t) => <Rate value={t.op_round_share} className="type-figure text-[1.375rem]" /> },
        ]}
      />
      <p className="mt-2 flex items-center gap-0.5 text-xs text-muted-foreground">
        White line: {averageName(average.circuit)}, {pct(average.op_round_share, 1)} of {num(average.team_rounds)} team rounds
        <InfoTip label="What the average counts">Every round counts once for each of the two teams.</InfoTip>
      </p>
    </>
  );
}

/* ───────────── kills on one map ───────────── */

/** `/operator/kills` returns at most this many kills. */
const KILL_LIMIT = 3000;

function Kills({ team, name, maps, map }: { team?: string; name: string; maps: string[]; map: string }) {
  const { params, setParams } = useScope();
  const players = useFilters().data?.players;
  const names = useMemo(() => new Map((players ?? []).map((p) => [p.id, p.name])), [players]);
  const [killSide, setKillSide] = useState<KillSide>("all");
  const q = useApi<OperatorKill[]>("/operator/kills", { ...params, map: undefined, map_name: map, team });
  return (
    <Section
      id="kills"
      label="Positions"
      title="Where Operator kills are taken from"
      info={ZONE_NOTE}
      aside={
        <>
          <p>
            {mapName(map)}
            {team ? `, kills by ${name}` : ""}: the dot is the shooter, the line ends at the victim.
          </p>
          <KillControls maps={maps.map((m) => ({ map: m }))} map={map} onMap={(m) => setParams({ map_name: m })} killSide={killSide} onSide={setKillSide} />
        </>
      }
    >
      <QueryView
        query={q}
        loading={<LoadingKills />}
        // The previous answer can belong to another map: it must not be drawn on this one.
        isEmpty={(kills) => q.isPlaceholderData || kills.length === 0}
        empty={q.isPlaceholderData ? <LoadingKills /> : <EmptyState title={`No Operator kills on ${mapName(map)}`}>Choose another map, or widen the filters in the strip above.</EmptyState>}
      >
        {(kills) => <KillMap key={map} map={map} kills={kills} killSide={killSide} names={names} note={kills.length === KILL_LIMIT ? `A random sample of ${num(KILL_LIMIT)} kills.` : undefined} />}
      </QueryView>
    </Section>
  );
}
