"use client";

import { useState } from "react";
import { ChartFrame, LegendItem, MiniTable } from "@/components/charts/chart-frame";
import { MapLink, ScopedLink } from "@/components/domain/links";
import { DataTable } from "@/components/kit/data-table";
import { Panel } from "@/components/kit/panel";
import { Segmented } from "@/components/kit/segmented";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { S } from "@/lib/api";
import { mapName, num, pct, plural, winType } from "@/lib/format";
import { INK, SIDE, WIN_TYPE_COLOR, WIN_TYPES } from "@/lib/palette";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { cn } from "@/lib/utils";

type MapRow = S["MapSummary"];
type Order = "games" | "attack" | "defense" | "plants";

/** With fewer maps than this, one more map can still move the rates a lot. */
const SMALL = 10;

const ORDER: Record<Order, (m: MapRow) => number> = {
  games: (m) => m.games,
  attack: (m) => m.atk_round_win_rate ?? 0,
  defense: (m) => 1 - (m.atk_round_win_rate ?? 1),
  plants: (m) => m.plant_rate ?? 0,
};

/** Small samples come last: a rate from a few maps should not lead the list. */
function sortMaps(maps: MapRow[], order: Order): MapRow[] {
  const value = ORDER[order];
  return [...maps].sort((a, b) => Number(a.games < SMALL) - Number(b.games < SMALL) || value(b) - value(a));
}

/** The answer gives rates with enough digits to get the exact count back. */
const plantCount = (m: MapRow) => Math.round((m.plant_rate ?? 0) * m.rounds);

export function MapsView() {
  const { params, withScope } = useScope();
  const [order, setOrder] = useState<Order>("games");
  const q = useApi<MapRow[]>("/maps", params);
  return (
    <QueryView
      query={q}
      loading={<LoadingBlock rows={10} />}
      isEmpty={(d) => d.length === 0}
      empty={<EmptyState title="No maps played with the current filters">Widen the filters at the top of the page: dates, event, circuit or map.</EmptyState>}
    >
      {(data) => {
        const maps = sortMaps(data, order);
        const games = data.reduce((n, m) => n + m.games, 0);
        return (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-muted-foreground">
              <p>
                {plural(maps.length, "map")}, played {games === 1 ? "once" : `${num(games)} times in all`}. The dashed line on each bar marks 50%.
              </p>
              {maps.length > 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  Order by
                  <Segmented
                    label="Order maps by"
                    value={order}
                    onChange={setOrder}
                    options={[
                      ["games", "Times played"],
                      ["attack", "Attack wins"],
                      ["defense", "Defense wins"],
                      ["plants", "Plant rate"],
                    ]}
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {maps.map((m) => (
                <MapCard key={m.map} m={m} />
              ))}
            </div>

            <Panel
              title="How rounds end"
              description="Share of the rounds on each map, by what decided them"
              info="How GRID logged the end of every completed round. Rounds that were voided and replayed are left out."
            >
              <ChartFrame
                legend={
                  <span className="flex flex-wrap gap-3">
                    {WIN_TYPES.map((w) => (
                      <LegendItem key={w} color={WIN_TYPE_COLOR[w]} label={winType(w)} />
                    ))}
                  </span>
                }
                chart={<WinTypeBars maps={maps} />}
                table={
                  <MiniTable
                    head={["Map", ...WIN_TYPES.map(winType), "Rounds"]}
                    rows={maps.map((m) => [
                      mapName(m.map),
                      ...WIN_TYPES.map((w) => `${pct((m.win_types[w] ?? 0) / m.rounds, 1)} (${num(m.win_types[w] ?? 0)})`),
                      num(m.rounds),
                    ])}
                  />
                }
              />
            </Panel>

            <Panel title="Map pool statistics" description="Open a map for its sites, fight zones, teams and agents" bodyClassName="pt-2">
              <DataTable
                dense
                caption="Statistics of every map with the current filters"
                rows={maps}
                rowKey={(r) => r.map}
                rowHref={(r) => withScope(`/maps/${encodeURIComponent(r.map)}`)}
                defaultSort="games"
                columns={[
                  { key: "map", header: "Map", sort: (r) => r.map, cell: (r) => <MapLink map={r.map} /> },
                  {
                    key: "games",
                    header: "Maps played",
                    align: "right",
                    sort: (r) => r.games,
                    cell: (r) => (
                      <>
                        {r.games < SMALL && <span className="mr-2 text-[11px] text-warn">small sample</span>}
                        {num(r.games)}
                      </>
                    ),
                  },
                  { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => num(r.rounds) },
                  { key: "avg", header: "Rounds per map", align: "right", sort: (r) => r.avg_rounds_per_game, cell: (r) => num(r.avg_rounds_per_game, 1) },
                  { key: "atk", header: "Attack wins", align: "right", sort: (r) => r.atk_round_win_rate, cell: (r) => pct(r.atk_round_win_rate, 1), info: "Share of all rounds won by the attacking side. The defenders win the rest." },
                  {
                    key: "pistol",
                    header: "Attack wins, pistol rounds",
                    align: "right",
                    sort: (r) => r.pistol_atk_win_rate,
                    cell: (r) => pct(r.pistol_atk_win_rate, 1),
                    info: "Pistol rounds: the first round and the first one after the sides change, so two on each map played.",
                  },
                  { key: "plant", header: "Spike planted", align: "right", sort: (r) => r.plant_rate, cell: (r) => pct(r.plant_rate, 1), info: "Share of all rounds with a spike plant." },
                  {
                    key: "pp",
                    header: "Attack wins after plant",
                    align: "right",
                    sort: (r) => r.post_plant_atk_win_rate,
                    cell: (r) => (
                      <>
                        {pct(r.post_plant_atk_win_rate, 1)} <span className="text-[11px] text-muted-foreground">of {num(plantCount(r))}</span>
                      </>
                    ),
                    info: "Share of the rounds with a spike plant that the attacking side won.",
                  },
                ]}
              />
            </Panel>
          </div>
        );
      }}
    </QueryView>
  );
}

function MapCard({ m }: { m: MapRow }) {
  const attack = m.atk_round_win_rate;
  return (
    <article className="group fade-in relative flex flex-col gap-3 overflow-hidden rounded-xl bg-card p-4 ring-1 ring-border transition hover:ring-primary/50">
      <div aria-hidden className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent opacity-0 transition group-hover:opacity-100" />
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-lg font-semibold tracking-tight">
          {/* The link covers the whole card, but its name is only the map. */}
          <ScopedLink
            href={`/maps/${encodeURIComponent(m.map)}`}
            className="outline-none group-hover:text-primary after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
          >
            {mapName(m.map)}
          </ScopedLink>
        </h2>
        <span className="tabular text-xs text-muted-foreground">
          {plural(m.games, "map")}, {plural(m.rounds, "round")}
          {m.games < SMALL && <span className="text-warn"> (small sample)</span>}
        </span>
      </div>
      <div>
        <div className="tabular mb-1.5 flex justify-between text-xs text-muted-foreground">
          <span>
            Attack won <span className="font-medium text-foreground">{pct(attack, 1)}</span>
          </span>
          <span>
            Defense won <span className="font-medium text-foreground">{pct(attack === null ? null : 1 - attack, 1)}</span>
          </span>
        </div>
        <div aria-hidden className="relative flex h-2 gap-[2px]">
          <div className="rounded-l-[4px]" style={{ width: `${(attack ?? 0.5) * 100}%`, background: SIDE.attacker }} />
          <div className="flex-1 rounded-r-[4px]" style={{ background: SIDE.defender }} />
          <div className="absolute -top-1 -bottom-1 left-1/2 border-l border-dashed border-foreground/60" />
        </div>
      </div>
      <dl className="flex flex-col gap-1 text-xs">
        <CardFact label="Spike planted" value={pct(m.plant_rate, 1)} of={`of ${num(m.rounds)} rounds`} />
        <CardFact label="Attack wins after plant" value={pct(m.post_plant_atk_win_rate, 1)} of={`of ${num(plantCount(m))} plants`} />
        <CardFact label="Rounds per map" value={num(m.avg_rounds_per_game, 1)} />
      </dl>
    </article>
  );
}

function CardFact({ label, value, of }: { label: string; value: string; of?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular font-medium">
        {value} {of && <span className="text-[11px] font-normal text-muted-foreground">{of}</span>}
      </dd>
    </div>
  );
}

function WinTypeBars({ maps }: { maps: MapRow[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      {maps.map((m) => (
        <div key={m.map} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[6rem_minmax(0,1fr)_5.5rem]">
          <MapLink map={m.map} className="truncate text-[13px] font-normal" />
          <div className="flex h-5 gap-[2px]" role="img" aria-label={WIN_TYPES.map((w) => `${winType(w)} ${pct((m.win_types[w] ?? 0) / m.rounds, 1)}`).join(", ")}>
            {WIN_TYPES.map((w) => (m.win_types[w] ? <WinTypeShare key={w} m={m} type={w} n={m.win_types[w]} /> : null))}
          </div>
          <span className="tabular hidden text-right text-[11px] text-muted-foreground sm:inline">{plural(m.rounds, "round")}</span>
        </div>
      ))}
    </div>
  );
}

/** One ending in the bar. Its share is printed where the segment has room for the text. */
function WinTypeShare({ m, type, n }: { m: MapRow; type: string; n: number }) {
  const share = n / m.rounds;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          className="tabular @container grid h-full place-items-center overflow-hidden text-[11px] font-semibold transition first:rounded-l-[4px] last:rounded-r-[4px] hover:brightness-125"
          style={{ width: `${share * 100}%`, background: WIN_TYPE_COLOR[type], color: INK.surface }}
        >
          <span className={cn("hidden", share < 0.095 ? "@min-[18px]:inline" : "@min-[26px]:inline")}>{pct(share)}</span>
        </div>
      </TooltipTrigger>
      <TooltipContent className="flex-col items-start gap-0">
        <div className="font-medium">
          {mapName(m.map)}, {winType(type).toLowerCase()}
        </div>
        <div className="tabular">
          {pct(share, 1)}: {num(n)} of {num(m.rounds)} rounds
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
