"use client";

import { ArrowRight } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { NameCell, ScopedLink } from "@/components/domain/links";
import { compareHref } from "@/components/domain/team-board";
import { TeamPicker } from "@/components/domain/team-picker";
import { TitleBoard } from "@/components/kit/board";
import { BoardSearch } from "@/components/kit/board-search";
import { Control, Controls } from "@/components/kit/controls";
import { DataTable } from "@/components/kit/data-table";
import { NumberField } from "@/components/kit/draft-field";
import { Rate, RateOf } from "@/components/kit/figure";
import { Note } from "@/components/kit/panel";
import { Section, Sections } from "@/components/kit/sections";
import { SideBars } from "@/components/kit/side-bars";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Desk, PageBody } from "@/components/shell/desk";
import { Button } from "@/components/ui/button";
import { FIRST } from "@/lib/ahead";
import type { S } from "@/lib/api";
import { date, num, plural } from "@/lib/format";
import { METRIC_DEF } from "@/lib/metrics";
import { useApi, useFilters, useOurs } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { circuitName, homeTeams } from "@/lib/teams";

type Row = S["TeamRow"];

const DEFAULT_MIN_MAPS = FIRST.teams.min_maps;
// Limits of the API.
const MOST_MAPS = 500;
const MOST_LETTERS = 60;
/** Rows at first. */
const SHOWN = 40;
/** Rates from fewer rounds are only an outline. */
const MIN_ROUNDS = 20;

export function TeamsView() {
  const { params, searchParams, setParams } = useScope();
  const all = useFilters().data?.teams;
  const shared = useSharedNames();
  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const text = useDeferredValue(search.trim().slice(0, MOST_LETTERS));
  const wanted = Number(searchParams.get("min_maps") ?? DEFAULT_MIN_MAPS);
  const minMaps = Number.isInteger(wanted) && wanted >= 1 && wanted <= MOST_MAPS ? wanted : DEFAULT_MIN_MAPS;
  const teams = useApi<Row[]>("/teams", { ...params, search: text || undefined, min_maps: minMaps });
  const homes = homeTeams(all ?? []);
  return (
    <Sections>
      <TitleBoard title="Teams">
        <p>Results, attack and defense, and first kills of every team. Open one for its strengths, maps, line-ups and players.</p>
        <BoardSearch value={search} onChange={setSearch} label="Search teams" note={all && `${num(all.length)} teams`} maxLength={MOST_LETTERS} />
      </TitleBoard>
      <Desk />
      <PageBody>
        <Section id="teams" title="All teams" aside={<CompareTeams />}>
          <Controls className="mb-4">
            {homes.length > 0 && (
              <Control label="Our teams">
                <div className="flex flex-wrap gap-0.5">
                  {homes.map((t) => (
                    <ScopedLink key={t.id} href={`/teams/${encodeURIComponent(t.id)}`} className="inline-flex h-9 items-center gap-2 bg-us px-3 text-sm font-semibold whitespace-nowrap text-ink hover:brightness-110">
                      {t.name} <ArrowRight className="size-4" strokeWidth={2.4} aria-hidden />
                    </ScopedLink>
                  ))}
                </div>
              </Control>
            )}
            <Control label="At least this many maps">
              <NumberField label="At least this many maps" value={minMaps} min={1} max={MOST_MAPS} onCommit={(v) => setParams({ min_maps: v === DEFAULT_MIN_MAPS ? null : v })} />
            </Control>
          </Controls>
          <QueryView
            query={teams}
            loading={<LoadingBlock rows={12} />}
            isEmpty={(rows) => rows.length === 0}
            empty={
              <EmptyState title={text ? `No team found for “${text}”` : "No teams with the current filters"}>
                {minMaps > 1 ? (
                  <>
                    <p>The list shows only teams with at least {minMaps} maps. The others may still be in the data.</p>
                    <Button variant="outline" size="sm" className="mt-3" onClick={() => setParams({ min_maps: 1 })}>
                      Include teams with fewer maps
                    </Button>
                  </>
                ) : (
                  "Widen the filters in the strip above."
                )}
              </EmptyState>
            }
          >
            {(rows) => (
              <>
                <TeamTable rows={rows} shared={shared} />
                <Note>
                  {plural(rows.length, "team")} with at least {plural(minMaps, "map")} and the current filters. The white line in a bar is 50%.
                  {rows.some((r) => shared.has(nameKey(r))) && " Two different teams share a name: the ID, the maps and the last match tell them apart."}
                </Note>
              </>
            )}
          </QueryView>
        </Section>
      </PageBody>
    </Sections>
  );
}

/** Two teams next to each other. It starts with ours. */
function CompareTeams() {
  const { data } = useFilters();
  const [first, setFirst] = useState<string>();
  const [b, setB] = useState<string>();
  const a = first ?? homeTeams(data?.teams ?? [])[0]?.id;
  const label = (
    <>
      Compare <ArrowRight strokeWidth={2.4} />
    </>
  );
  return (
    <div className="no-print">
      <p className="mb-2.5">Or compare two teams: every round metric and map side by side, and the matches between them.</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <TeamPicker value={a} onChange={setFirst} exclude={b} label="First team" placeholder="First team" className="phone:w-full" />
        <span className="phone:hidden">against</span>
        <TeamPicker value={b} onChange={setB} exclude={a} label="Second team" placeholder="Second team" className="phone:w-full" />
        {a && b ? (
          <Button asChild>
            <ScopedLink href={compareHref(a, b)}>{label}</ScopedLink>
          </Button>
        ) : (
          <Button disabled>{label}</Button>
        )}
      </div>
    </div>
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

function TeamTable({ rows, shared }: { rows: Row[]; shared: Set<string> }) {
  const { withScope } = useScope();
  const ours = useOurs();
  const href = (r: Row) => `/teams/${encodeURIComponent(r.team_id)}`;
  return (
    <DataTable
      caption="Teams and their results"
      rows={rows}
      rowKey={(r) => r.team_id}
      rowHref={(r) => withScope(href(r))}
      highlight={(r) => ours.has(r.team_id)}
      defaultSort="maps"
      limit={SHOWN}
      unit="teams"
      columns={[
        {
          key: "name",
          header: "Team",
          sort: (r) => r.name.toLowerCase(),
          className: "h-14 max-w-64 phone:max-w-44",
          cell: (r) => <NameCell href={href(r)} name={r.name} sub={`${circuitName(r.circuit)}${shared.has(nameKey(r)) ? `, ID ${r.team_id}` : ""}`} />,
        },
        {
          key: "maps",
          header: "Won–lost",
          align: "right",
          info: "Maps won and lost. The column sorts by the number of maps played.",
          sort: (r) => r.maps,
          cell: (r) => (
            <span className="flex flex-col items-end gap-1">
              <b className="type-figure text-[1.375rem]">
                {r.maps_won}–{r.maps - r.maps_won}
              </b>
              <span className="text-xs leading-none text-muted-foreground">{plural(r.maps, "map")}</span>
            </span>
          ),
        },
        { key: "mapwin", header: "Maps won", align: "right", sort: (r) => r.map_win_rate, cell: (r) => <Rate value={r.map_win_rate} digits={0} className="type-figure text-[1.375rem]" /> },
        { key: "rwin", header: "Rounds won", align: "right", sort: (r) => r.round_win_rate, cell: (r) => <RateOf min={MIN_ROUNDS} rate={r.round_win_rate} n={r.rounds_played} /> },
        { key: "atk", header: "Attack", align: "right", className: "pr-1", sort: (r) => r.atk_round_win_rate, cell: (r) => <RateOf min={MIN_ROUNDS} rate={r.atk_round_win_rate} n={r.atk_rounds} /> },
        {
          key: "sides",
          header: <span className="sr-only">Attack and defense as bars</span>,
          className: "w-[24%] min-w-28 px-1",
          cell: (r) => <SideBars attack={{ rate: r.atk_round_win_rate, n: r.atk_rounds }} defense={{ rate: r.def_round_win_rate, n: r.def_rounds }} min={MIN_ROUNDS} />,
        },
        { key: "def", header: "Defense", className: "pl-1", sort: (r) => r.def_round_win_rate, cell: (r) => <RateOf min={MIN_ROUNDS} rate={r.def_round_win_rate} n={r.def_rounds} left /> },
        { key: "pistol", header: "Pistol", align: "right", info: METRIC_DEF.pistol_win, sort: (r) => r.pistol_win_rate, cell: (r) => <RateOf min={MIN_ROUNDS} rate={r.pistol_win_rate} n={r.pistols_played} /> },
        { key: "fk", header: "First kills", align: "right", info: METRIC_DEF.first_kill_rate, sort: (r) => r.first_kill_rate, cell: (r) => <Rate value={r.first_kill_rate} /> },
        { key: "kd", header: "K/D", align: "right", sort: (r) => r.kd, cell: (r) => num(r.kd, 2) },
        { key: "series", header: "Series", align: "right", className: "text-muted-foreground", sort: (r) => r.series, cell: (r) => num(r.series) },
        { key: "last", header: "Last played", align: "right", className: "text-muted-foreground", sort: (r) => r.last_played, cell: (r) => date(r.last_played) },
      ]}
    />
  );
}
