"use client";

import { GitCompareArrows, Search } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { ScopedLink, TeamLink } from "@/components/domain/links";
import { TeamPicker } from "@/components/domain/team-picker";
import { CircuitBadge } from "@/components/kit/badges";
import { RateMeter } from "@/components/kit/bar-list";
import { DataTable, type Column } from "@/components/kit/data-table";
import { NumberField } from "@/components/kit/draft-field";
import { Panel } from "@/components/kit/panel";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { S } from "@/lib/api";
import { date, num, pct, plural } from "@/lib/format";
import { METRIC_DEF } from "@/lib/metrics";
import { SIDE } from "@/lib/palette";
import { useApi, useFilters } from "@/lib/queries";
import { useScope } from "@/lib/scope";

type Row = S["TeamRow"];

export function TeamsView() {
  return (
    <div className="flex flex-col gap-4">
      <CompareTeams />
      <TeamList />
    </div>
  );
}

function CompareTeams() {
  const [a, setA] = useState<string>();
  const [b, setB] = useState<string>();
  const label = (
    <>
      <GitCompareArrows /> Compare
    </>
  );
  return (
    <Panel title="Compare two teams" description="Round metrics and maps side by side, and the matches between them" bodyClassName="flex flex-wrap items-center gap-2">
      <TeamPicker value={a} onChange={setA} exclude={b} label="First team" placeholder="First team" className="w-full sm:w-56" />
      <span className="hidden text-xs text-muted-foreground sm:inline">vs</span>
      <TeamPicker value={b} onChange={setB} exclude={a} label="Second team" placeholder="Second team" className="w-full sm:w-56" />
      {a && b ? (
        <Button asChild size="sm" className="h-8">
          <ScopedLink href={`/teams/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`}>{label}</ScopedLink>
        </Button>
      ) : (
        <Button size="sm" className="h-8" disabled>
          {label}
        </Button>
      )}
    </Panel>
  );
}

const DEFAULT_MIN_MAPS = 3;
// Limits of the API.
const MOST_MAPS = 500;
const MOST_LETTERS = 60;

function TeamList() {
  const { params, searchParams, setParams } = useScope();
  const shared = useSharedNames();
  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const text = useDeferredValue(search.trim().slice(0, MOST_LETTERS));
  const wanted = Number(searchParams.get("min_maps") ?? DEFAULT_MIN_MAPS);
  const minMaps = Number.isInteger(wanted) && wanted >= 1 && wanted <= MOST_MAPS ? wanted : DEFAULT_MIN_MAPS;
  const teams = useApi<Row[]>("/teams", { ...params, search: text || undefined, min_maps: minMaps });
  return (
    <Panel
      title="All teams"
      description="Open a team for its scouting profile. Click a column title to sort."
      bodyClassName="pt-3"
      action={
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} maxLength={MOST_LETTERS} placeholder="Search teams" className="h-8 w-44 pl-7 text-xs" aria-label="Search teams" />
          </div>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span aria-hidden>Min maps</span>
            <NumberField label="Minimum maps" value={minMaps} min={1} max={MOST_MAPS} onCommit={(v) => setParams({ min_maps: v === DEFAULT_MIN_MAPS ? null : v })} className="w-16" />
          </span>
        </>
      }
    >
      <QueryView
        query={teams}
        loading={<LoadingBlock rows={12} />}
        isEmpty={(rows) => rows.length === 0}
        empty={
          <EmptyState title={text ? `No team found for "${text}"` : "No teams with the current filters"}>
            {minMaps > 1 ? (
              <>
                <p>The list shows only teams with at least {minMaps} maps. The others may still be in the data.</p>
                <Button variant="outline" size="sm" className="mt-3" onClick={() => setParams({ min_maps: 1 })}>
                  Include teams with fewer maps
                </Button>
              </>
            ) : (
              "Widen the filters at the top of the page."
            )}
          </EmptyState>
        }
      >
        {(rows) => (
          <>
            <TeamTable rows={rows} shared={shared} />
            <p className="mt-2 text-[11px] text-muted-foreground">
              {plural(rows.length, "team")} with at least {plural(minMaps, "map")} and the current filters. The tick in a bar marks 50%.
              {rows.some((r) => shared.has(nameKey(r))) && " Two different teams share a name: the ID, the maps and the last match tell them apart."}
            </p>
          </>
        )}
      </QueryView>
    </Panel>
  );
}

const nameKey = (t: { name: string; circuit?: string | null }) => `${t.circuit} ${t.name}`;

/** Names that two different teams of one circuit have. Only these teams need an ID in the list. */
function useSharedNames(): Set<string> {
  const teams = useFilters().data?.teams;
  return useMemo(() => {
    const keys = (teams ?? []).map(nameKey);
    return new Set(keys.filter((k, i) => keys.indexOf(k) !== i));
  }, [teams]);
}

/** A rate with the number of rounds it comes from. */
function RateCell({ rate, n, color }: { rate: number | null; n: number; color?: string }) {
  return (
    <span className="inline-flex flex-col items-end">
      <span className="inline-flex items-center gap-1.5">
        {color && <RateMeter value={rate} baseline={0.5} color={color} className="w-10" />}
        <span className="w-11">{pct(rate, 1)}</span>
      </span>
      <span className="text-[11px] text-muted-foreground">{plural(n, "round")}</span>
    </span>
  );
}

function TeamTable({ rows, shared }: { rows: Row[]; shared: Set<string> }) {
  const { withScope } = useScope();
  const columns: Column<Row>[] = [
    {
      key: "name",
      header: "Team",
      sort: (r) => r.name.toLowerCase(),
      cell: (r) => (
        <>
          <span className="flex items-center gap-2">
            <TeamLink id={r.team_id} name={r.name} className="max-w-36 whitespace-normal sm:max-w-none sm:whitespace-nowrap" />
            <CircuitBadge circuit={r.circuit} />
          </span>
          {shared.has(nameKey(r)) && <span className="text-[11px] text-muted-foreground">ID {r.team_id}</span>}
        </>
      ),
    },
    {
      key: "maps",
      header: "Won–lost",
      align: "right",
      info: "Maps won and lost. The column sorts by the number of maps played.",
      sort: (r) => r.maps,
      cell: (r) => (
        <span className="inline-flex flex-col">
          {r.maps_won}–{r.maps - r.maps_won}
          <span className="text-[11px] text-muted-foreground">{plural(r.maps, "map")}</span>
        </span>
      ),
    },
    { key: "last", header: "Last played", align: "right", sort: (r) => r.last_played, cell: (r) => date(r.last_played) },
    { key: "series", header: "Series", align: "right", sort: (r) => r.series, cell: (r) => num(r.series) },
    {
      key: "mapwin",
      header: "Maps won",
      align: "right",
      sort: (r) => r.map_win_rate,
      cell: (r) => (
        <span className="inline-flex items-center gap-1.5">
          <RateMeter value={r.map_win_rate} baseline={0.5} className="w-10" />
          <span className="w-10">{pct(r.map_win_rate)}</span>
        </span>
      ),
    },
    { key: "rwin", header: "Rounds won", align: "right", sort: (r) => r.round_win_rate, cell: (r) => <RateCell rate={r.round_win_rate} n={r.rounds_played} /> },
    { key: "atk", header: "Attack", align: "right", sort: (r) => r.atk_round_win_rate, cell: (r) => <RateCell rate={r.atk_round_win_rate} n={r.atk_rounds} color={SIDE.attacker} /> },
    { key: "def", header: "Defense", align: "right", sort: (r) => r.def_round_win_rate, cell: (r) => <RateCell rate={r.def_round_win_rate} n={r.def_rounds} color={SIDE.defender} /> },
    { key: "pistol", header: "Pistol", align: "right", info: METRIC_DEF.pistol_win, sort: (r) => r.pistol_win_rate, cell: (r) => <RateCell rate={r.pistol_win_rate} n={r.pistols_played} /> },
    { key: "fk", header: "First kills", align: "right", info: METRIC_DEF.first_kill_rate, sort: (r) => r.first_kill_rate, cell: (r) => pct(r.first_kill_rate, 1) },
    { key: "kd", header: "K/D", align: "right", sort: (r) => r.kd, cell: (r) => num(r.kd, 2) },
  ];
  return (
    <DataTable
      dense
      caption="Teams and their results"
      rows={rows}
      rowKey={(r) => r.team_id}
      rowHref={(r) => withScope(`/teams/${encodeURIComponent(r.team_id)}`)}
      defaultSort="maps"
      maxHeight={640}
      // Some cells have a second line with a count: the first lines of a row stay on one height.
      columns={columns.map((c) => ({ ...c, className: "align-top" }))}
    />
  );
}
