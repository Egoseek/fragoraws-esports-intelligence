"use client";

import { GitCompareArrows, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { TeamLink } from "@/components/domain/links";
import { TeamPicker } from "@/components/domain/team-picker";
import { Pill } from "@/components/kit/badges";
import { RateMeter } from "@/components/kit/bar-list";
import { DataTable } from "@/components/kit/data-table";
import { Panel } from "@/components/kit/panel";
import { QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { S } from "@/lib/api";
import { date, num, pct } from "@/lib/format";
import { SIDE } from "@/lib/palette";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";

export function TeamsView() {
  const { params, searchParams, setParams, withScope } = useScope();
  const router = useRouter();
  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const q = useDeferredValue(search);
  const minMaps = Number(searchParams.get("min_maps") ?? 3);
  const teams = useApi<S["TeamRow"][]>("/teams", { ...params, search: q || undefined, min_maps: minMaps });
  const [a, setA] = useState<string>();
  const [b, setB] = useState<string>();

  return (
    <div className="flex flex-col gap-4">
      <Panel title="Compare two teams" description="Side-by-side round metrics, map matrix and head-to-head record" bodyClassName="flex flex-wrap items-center gap-2">
        <TeamPicker value={a} onChange={setA} exclude={b} placeholder="First team" />
        <span className="text-xs text-muted-foreground">vs</span>
        <TeamPicker value={b} onChange={setB} exclude={a} placeholder="Second team" />
        <Button size="sm" className="h-8" disabled={!a || !b} onClick={() => router.push(withScope(`/teams/compare?a=${a}&b=${b}`))}>
          <GitCompareArrows /> Compare
        </Button>
      </Panel>

      <Panel
        title="All teams"
        description="Click a team for its scouting profile"
        action={
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search teams" className="h-8 w-44 pl-7 text-xs" aria-label="Search teams" />
            </div>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              Min maps
              <Input
                type="number"
                min={1}
                max={200}
                value={minMaps}
                onChange={(e) => setParams({ min_maps: Math.max(1, Number(e.target.value) || 1) })}
                className="h-8 w-16 text-xs"
              />
            </label>
          </div>
        }
        bodyClassName="pt-2"
      >
        <QueryView query={teams} isEmpty={(d) => d.length === 0}>
          {(rows) => (
            <DataTable
              rows={rows}
              rowKey={(r) => r.team_id}
              rowHref={(r) => withScope(`/teams/${r.team_id}`)}
              defaultSort="maps"
              maxHeight={640}
              columns={[
                {
                  key: "name",
                  header: "Team",
                  sort: (r) => r.name.toLowerCase(),
                  cell: (r) => (
                    <span className="flex items-center gap-2">
                      <TeamLink id={r.team_id} name={r.name} />
                      {r.circuit && <Pill>{r.circuit === "gc" ? "GC" : "VCT"}</Pill>}
                    </span>
                  ),
                },
                { key: "series", header: "Series", align: "right", sort: (r) => r.series, cell: (r) => num(r.series) },
                { key: "maps", header: "Maps", align: "right", sort: (r) => r.maps, cell: (r) => `${r.maps_won}–${r.maps - r.maps_won}` },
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
                { key: "pistol", header: "Pistol", align: "right", sort: (r) => r.pistol_win_rate, cell: (r) => pct(r.pistol_win_rate) },
                { key: "fk", header: "Opening", align: "right", info: "Share of rounds in which the team got the first kill.", sort: (r) => r.first_kill_rate, cell: (r) => pct(r.first_kill_rate, 1) },
                { key: "kd", header: "K/D", align: "right", sort: (r) => r.kd, cell: (r) => num(r.kd, 2) },
                { key: "last", header: "Last played", align: "right", sort: (r) => r.last_played, cell: (r) => <span className="text-muted-foreground">{date(r.last_played)}</span> },
              ]}
            />
          )}
        </QueryView>
      </Panel>
    </div>
  );
}
