"use client";

import { ChartFrame, LegendItem, MiniTable } from "@/components/charts/chart-frame";
import { ScopedLink } from "@/components/domain/links";
import { SampleSize } from "@/components/kit/badges";
import { DataTable } from "@/components/kit/data-table";
import { Panel } from "@/components/kit/panel";
import { LoadingBlock, QueryView } from "@/components/kit/states";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { S } from "@/lib/api";
import { mapName, num, pct, winType } from "@/lib/format";
import { SIDE, WIN_TYPE_COLOR as WT_COLOR, WIN_TYPES } from "@/lib/palette";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";

export function MapsView() {
  const { params, withScope } = useScope();
  const q = useApi<S["MapSummary"][]>("/maps", params);
  return (
    <QueryView query={q} loading={<LoadingBlock rows={10} />} isEmpty={(d) => d.length === 0}>
      {(maps) => (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {maps.map((m) => (
              <MapCard key={m.map} m={m} />
            ))}
          </div>

          <Panel
            title="How rounds end"
            description="Share of rounds by win condition on each map"
            info="Win condition as reported by GRID for every completed round in scope. Void (remade) rounds are excluded."
          >
            <ChartFrame
              legend={
                <span className="flex flex-wrap gap-3">
                  {WIN_TYPES.map((w) => (
                    <LegendItem key={w} color={WT_COLOR[w]} label={winType(w)} />
                  ))}
                </span>
              }
              chart={<WinTypeBars maps={maps} />}
              table={
                <MiniTable
                  head={["Map", ...WIN_TYPES.map(winType), "Rounds"]}
                  rows={maps.map((m) => [mapName(m.map), ...WIN_TYPES.map((w) => pct((m.win_types[w] ?? 0) / m.rounds, 1)), num(m.rounds)])}
                />
              }
            />
          </Panel>

          <Panel title="Map pool statistics" description="Click a map for sites, zones, teams and agents" bodyClassName="pt-2">
            <DataTable
              rows={maps}
              rowKey={(r) => r.map}
              rowHref={(r) => withScope(`/maps/${r.map}`)}
              defaultSort="games"
              columns={[
                { key: "map", header: "Map", sort: (r) => r.map, cell: (r) => <span className="font-medium">{mapName(r.map)}</span> },
                { key: "games", header: "Maps played", align: "right", sort: (r) => r.games, cell: (r) => num(r.games) },
                { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => num(r.rounds) },
                { key: "avg", header: "Rds / map", align: "right", sort: (r) => r.avg_rounds_per_game, cell: (r) => num(r.avg_rounds_per_game, 1) },
                { key: "atk", header: "Attack win", align: "right", sort: (r) => r.atk_round_win_rate, cell: (r) => pct(r.atk_round_win_rate, 1), info: "Share of rounds won by the attacking side." },
                { key: "pistol", header: "Pistol atk win", align: "right", sort: (r) => r.pistol_atk_win_rate, cell: (r) => pct(r.pistol_atk_win_rate), info: "Attack win rate in the two pistol rounds of each map." },
                { key: "plant", header: "Plant rate", align: "right", sort: (r) => r.plant_rate, cell: (r) => pct(r.plant_rate), info: "Share of rounds with a spike plant." },
                { key: "pp", header: "Post-plant atk win", align: "right", sort: (r) => r.post_plant_atk_win_rate, cell: (r) => pct(r.post_plant_atk_win_rate), info: "Attack win rate in rounds where the spike was planted." },
              ]}
            />
          </Panel>
        </div>
      )}
    </QueryView>
  );
}

function MapCard({ m }: { m: S["MapSummary"] }) {
  const atk = m.atk_round_win_rate ?? 0.5;
  return (
    <ScopedLink
      href={`/maps/${m.map}`}
      className="group fade-in relative flex flex-col gap-3 overflow-hidden rounded-xl bg-card p-4 ring-1 ring-border transition hover:ring-primary/50"
    >
      <div aria-hidden className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent opacity-0 transition group-hover:opacity-100" />
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight group-hover:text-primary">{mapName(m.map)}</h2>
        <SampleSize n={m.games} unit="maps" min={10} />
      </div>
      <div>
        <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
          <span>
            Attack <span className="tabular font-medium text-foreground">{pct(m.atk_round_win_rate)}</span>
          </span>
          <span>
            <span className="tabular font-medium text-foreground">{pct(m.atk_round_win_rate === null ? null : 1 - m.atk_round_win_rate)}</span> Defense
          </span>
        </div>
        <div className="relative flex h-2 gap-[2px]" role="img" aria-label={`Attack wins ${pct(m.atk_round_win_rate)} of rounds`}>
          <div className="rounded-l-[4px]" style={{ width: `${atk * 100}%`, background: SIDE.attacker }} />
          <div className="flex-1 rounded-r-[4px]" style={{ background: SIDE.defender }} />
          <div className="absolute -top-1 -bottom-1 left-1/2 border-l border-dashed border-foreground/60" aria-hidden title="Even (50%)" />
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-xs">
        <div>
          <dt className="text-[10.5px] text-muted-foreground uppercase">Plant rate</dt>
          <dd className="tabular font-medium">{pct(m.plant_rate)}</dd>
        </div>
        <div>
          <dt className="text-[10.5px] text-muted-foreground uppercase">Post-plant</dt>
          <dd className="tabular font-medium">{pct(m.post_plant_atk_win_rate)}</dd>
        </div>
        <div>
          <dt className="text-[10.5px] text-muted-foreground uppercase">Rds / map</dt>
          <dd className="tabular font-medium">{num(m.avg_rounds_per_game, 1)}</dd>
        </div>
      </dl>
    </ScopedLink>
  );
}

function WinTypeBars({ maps }: { maps: S["MapSummary"][] }) {
  return (
    <div className="flex flex-col gap-2">
      {maps.map((m) => (
        <div key={m.map} className="grid grid-cols-[6rem_1fr] items-center gap-3">
          <ScopedLink href={`/maps/${m.map}`} className="truncate text-[13px] hover:text-primary hover:underline">
            {mapName(m.map)}
          </ScopedLink>
          <div className="flex h-3 gap-[2px]">
            {WIN_TYPES.map((w) => {
              const n = m.win_types[w] ?? 0;
              if (!n) return null;
              const share = n / m.rounds;
              return (
                <Tooltip key={w}>
                  <TooltipTrigger asChild>
                    <div
                      className="h-full transition hover:brightness-125 first:rounded-l-[4px] last:rounded-r-[4px]"
                      style={{ width: `${share * 100}%`, background: WT_COLOR[w] }}
                      aria-label={`${winType(w)}: ${pct(share, 1)}`}
                    />
                  </TooltipTrigger>
                  <TooltipContent>
                    <div className="font-medium">
                      {mapName(m.map)} · {winType(w)}
                    </div>
                    <div className="tabular">
                      {pct(share, 1)} · {num(n)} of {num(m.rounds)} rounds
                    </div>
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
