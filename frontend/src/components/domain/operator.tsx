"use client";

import { useMemo } from "react";
import { LegendItem } from "@/components/charts/chart-frame";
import { MapPlot, type PlotPoint } from "@/components/charts/map-plot";
import { SampleSize } from "@/components/kit/badges";
import { Control, Controls } from "@/components/kit/controls";
import type { Column } from "@/components/kit/data-table";
import { Rate, RateOf } from "@/components/kit/figure";
import { Segmented } from "@/components/kit/segmented";
import { EmptyState, LoadingBlock } from "@/components/kit/states";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { S } from "@/lib/api";
import { mapName, num, pct, plural, side } from "@/lib/format";
import { SIDE } from "@/lib/palette";
import { useApi } from "@/lib/queries";
import { useSoftRows } from "@/lib/soft-rows";
import { cn } from "@/lib/utils";
import { useZoneMark, ZoneTable } from "./zone-table";

export type OperatorKill = S["OpKill"];
export type KillSide = "all" | "attacker" | "defender";

/** Fewer Operator rounds or kills than this are marked as a small sample. */
export const SMALL = 20;

export const OP_ROUND = "Operator round: the player held an Operator when the buy phase ended, bought in that round or kept from the round before.";
export const KILLS_PER_ROUND = "Operator kills in Operator rounds ÷ Operator rounds. Kills with a rifle picked up later in the round are left out, because those rounds are not Operator rounds.";
export const SURVIVAL = "Share of Operator rounds that the player survived. A death is not always a lost Operator: the player may have dropped or swapped it before.";

const figure = (r: S["OpBlock"]) => cn("type-figure text-[1.375rem]", r.op_rounds < SMALL && "text-faint");

/** Rounds with an Operator and what came of them, for players and for the maps of one player. */
export const OP_COLUMNS: Column<S["OpBlock"]>[] = [
  {
    key: "op_rounds",
    header: "Operator rounds",
    align: "right",
    sort: (r) => r.op_rounds,
    cell: (r) => (
      <span className="flex flex-col items-end gap-1">
        <span className={figure(r)}>{num(r.op_rounds)}</span>
        {r.op_rounds < SMALL && <span className="text-xs leading-none text-muted-foreground">few</span>}
      </span>
    ),
  },
  { key: "share", header: "Of all rounds", align: "right", sort: (r) => r.op_round_share, cell: (r) => <RateOf rate={r.op_round_share} n={r.rounds} digits={0} /> },
  { key: "kpr", header: "Kills per Operator round", align: "right", sort: (r) => r.op_kills_per_op_round, cell: (r) => <span className={figure(r)}>{num(r.op_kills_per_op_round, 2)}</span>, info: KILLS_PER_ROUND },
  { key: "kills", header: "Operator kills", align: "right", sort: (r) => r.op_kills, cell: (r) => num(r.op_kills), info: "Every kill with an Operator, also with a rifle picked up during the round." },
  { key: "fk", header: "First kills", align: "right", sort: (r) => r.op_first_kills, cell: (r) => num(r.op_first_kills), info: "Operator kills that were the first kill of the round." },
  { key: "kd", header: "K/D", align: "right", sort: (r) => r.op_round_kd, cell: (r) => num(r.op_round_kd, 2), info: "All kills and deaths in Operator rounds, with any weapon." },
  { key: "wr", header: "Rounds won", align: "right", sort: (r) => r.op_round_win_rate, cell: (r) => <Rate value={r.op_round_win_rate} digits={0} className={figure(r)} />, info: "Share of Operator rounds that the team won." },
  { key: "surv", header: "Survived", align: "right", sort: (r) => r.op_round_survival, cell: (r) => <Rate value={r.op_round_survival} digits={0} className={figure(r)} />, info: SURVIVAL },
];

/* ───────────── kills on one map ───────────── */

/** About as high as the drawing, so that the page does not jump while another map loads. */
export const LoadingKills = () => <LoadingBlock className="min-h-[clamp(22rem,43vw,40rem)]" rows={10} />;

/** Which map, and on which side the shooter was. */
export function KillControls({ maps, map, onMap, killSide, onSide }: { maps: { map: string; kills?: number }[]; map: string; onMap: (map: string) => void; killSide: KillSide; onSide: (side: KillSide) => void }) {
  return (
    <Controls className="mt-1.5">
      <Control label="Map">
        <Select value={map} onValueChange={onMap}>
          <SelectTrigger className="w-40" aria-label="Map">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {maps.map((m) => (
              <SelectItem key={m.map} value={m.map} note={m.kills === undefined ? undefined : num(m.kills)}>
                {mapName(m.map)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Control>
      <Control label="Side of the shooter">
        <Segmented
          label="Side of the shooter"
          value={killSide}
          onChange={onSide}
          options={[
            ["all", "Both"],
            ["attacker", "Attack", "attack"],
            ["defender", "Defense", "defense"],
          ]}
        />
      </Control>
    </Controls>
  );
}

function killPoints(kills: OperatorKill[], names?: Map<string, string>): PlotPoint[] {
  return kills.map((k) => {
    const name = k.killer_id && names?.get(k.killer_id);
    return {
      x: k.killer_x,
      y: k.killer_y,
      x2: k.victim_x,
      y2: k.victim_y,
      color: k.killer_side === "attacker" ? SIDE.attacker : SIDE.defender,
      r: k.is_first_kill ? 5 : 3.4,
      tip: (
        <>
          <div className="font-semibold">{[name, side(k.killer_side), k.is_first_kill && "first kill"].filter(Boolean).join(", ")}</div>
          <div className="text-muted-foreground">
            {k.killer_zone ?? "unknown zone"} → {k.victim_zone ?? "unknown zone"}
          </div>
          {k.t_ms !== null && <div className="text-muted-foreground">{Math.round(k.t_ms / 1000)} s after the buy phase</div>}
        </>
      ),
    };
  });
}

type ZoneRow = { zone: string; kills: number; firstKills: number; target: string | null; targetKills: number };

/** A target zone is named only from this many kills up. */
const MIN_TARGET = 3;

/** Kills per shooter zone, and the zone that most of the victims stood in. */
function zoneRows(kills: OperatorKill[]): ZoneRow[] {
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

/** Shooter positions on one map with the shooter zones next to them. Give it key={map}: another map starts with its own outline and no marked zone. */
export function KillMap({ map, kills, killSide, names, note }: { map: string; kills: OperatorKill[]; killSide: KillSide; names?: Map<string, string>; note?: string }) {
  const geometry = useApi<S["MapGeometryOut"]>(`/maps/${encodeURIComponent(map)}/geometry`, undefined, { staleTime: 60 * 60_000 });
  const geo = geometry.data;
  const shown = useMemo(() => kills.filter((k) => killSide === "all" || k.killer_side === killSide), [kills, killSide]);
  const points = useMemo(() => killPoints(shown, names), [shown, names]);
  const zones = useMemo(() => zoneRows(shown), [shown]);
  const mark = useZoneMark(zones);
  const rows = useSoftRows<HTMLDivElement>(zones);
  if (!shown.length) return <EmptyState title={`No Operator kills on ${killSide === "attacker" ? "attack" : "defense"} on ${mapName(map)}`}>Choose both sides or another map.</EmptyState>;
  // Without the shape of the map the drawing would first have another scale and then jump.
  if (geometry.isLoading) return <LoadingKills />;
  return (
    <div className="halves items-start gap-y-9">
      <div className="min-w-0">
        <MapPlot
          bare
          className="[--map-height:clamp(22rem,43vw,40rem)] phone:[--map-height:min(96vw,40rem)]"
          ariaLabel={`Positions of ${plural(shown.length, "Operator kill")} on ${mapName(map)}. The table lists them by zone.`}
          points={points}
          side={killSide}
          showLines
          bounds={geo?.bounds}
          outline={geo?.outline}
          sites={(geo?.sites ?? []).map((s) => ({ label: s.site, x: s.centroid_x, y: s.centroid_y }))}
          callouts={geo?.callouts}
          highlightZone={mark.zone}
        />
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
          <LegendItem color={SIDE.attacker} label="Attack" />
          <LegendItem color={SIDE.defender} label="Defense" />
          {shown.length < SMALL ? <SampleSize n={shown.length} min={SMALL} unit="kills" className="text-sm" /> : <span className="tabular">{plural(shown.length, "kill")}</span>}
          <span>Larger dots are first kills.</span>
          {note && <span>{note}</span>}
        </div>
      </div>
      <div ref={rows} className="min-w-0">
        <h3 className="text-lg leading-tight font-bold">Where the shooter stood</h3>
        <p className="mt-1 mb-3 text-sm text-muted-foreground">Point at a zone to see it on the map, click its name to keep it marked.</p>
        <ZoneTable
          caption="Zones of the shooter"
          rows={zones}
          mark={mark}
          defaultSort="kills"
          sub={(r) => r.target && `${num(r.targetKills)} of ${num(r.kills)} victims in ${r.target}`}
          info={zones.some((r) => r.target) ? `The small line names the zone where most victims of these shots stood. It needs at least ${MIN_TARGET} of them there, and no other zone with as many.` : undefined}
          columns={[
            { key: "kills", header: "Kills", align: "right", sort: (r) => r.kills, cell: (r) => <span className="type-figure text-[1.375rem]">{num(r.kills)}</span> },
            { key: "share", header: "Share", align: "right", sort: (r) => r.kills, cell: (r) => pct(r.kills / shown.length), info: `Share of the ${plural(shown.length, "kill")} in the drawing.` },
            { key: "firstKills", header: "First kills", align: "right", sort: (r) => r.firstKills, cell: (r) => num(r.firstKills) },
          ]}
        />
      </div>
    </div>
  );
}
