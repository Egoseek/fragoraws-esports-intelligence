"use client";

import { ArrowLeft, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { LegendItem } from "@/components/charts/chart-frame";
import { MapPlot, type PlotPoint } from "@/components/charts/map-plot";
import { ScopedLink } from "@/components/domain/links";
import { Pill, SampleSize } from "@/components/kit/badges";
import { BarList, RateMeter } from "@/components/kit/bar-list";
import { DataTable } from "@/components/kit/data-table";
import { PageHeader } from "@/components/kit/page-header";
import { Panel } from "@/components/kit/panel";
import { Segmented } from "@/components/kit/segmented";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { useAgents } from "@/lib/agents";
import { mapName, num, pct, prettyId, winType } from "@/lib/format";
import { OTHER, SERIES, SIDE, WIN_TYPE_COLOR } from "@/lib/palette";
import { useApi } from "@/lib/queries";
import { scopeQuery, useScope } from "@/lib/scope";
import { siteNote, ZONE_NOTE } from "@/lib/sites";

type Layer = "deaths" | "first_kills" | "plants";
type KillSide = "all" | "attacker" | "defender";

export function MapDetailView({ map }: { map: string }) {
  const { params } = useScope();
  const q = useApi<S["MapDetail"]>(`/maps/${encodeURIComponent(map)}`, { ...params, map: undefined });
  return (
    <QueryView query={q} loading={<LoadingBlock rows={14} />}>
      {(d) => <MapDetail d={d} />}
    </QueryView>
  );
}

function MapDetail({ d }: { d: S["MapDetail"] }) {
  const { searchParams } = useScope();
  const agents = useAgents();
  const [layer, setLayer] = useState<Layer>("deaths");
  const [killSide, setKillSide] = useState<KillSide>("all");
  const [zone, setZone] = useState<string | null>(null);
  const s = d.summary;

  const teamHref = (id: string) => {
    const sp = new URLSearchParams(scopeQuery(searchParams));
    sp.set("map", d.map);
    return `/teams/${encodeURIComponent(id)}?${sp}`;
  };

  const points = useMemo<PlotPoint[]>(() => {
    if (layer === "plants")
      return d.plants.map((p) => ({
        x: p.x,
        y: p.y,
        color: p.atk_won ? SIDE.attacker : SIDE.defender,
        r: 3.5,
        tip: (
          <div>
            <div className="font-medium">Plant on site {p.site ?? "?"}</div>
            <div className="text-muted-foreground">Round won by {p.atk_won ? "attack" : "defense"}</div>
          </div>
        ),
      }));
    const ks = d.kills.filter((k) => killSide === "all" || k.killer_side === killSide);
    if (layer === "first_kills")
      return ks
        .filter((k) => k.is_first_kill && k.killer_x !== null && k.killer_y !== null)
        .map((k) => ({
          x: k.killer_x as number,
          y: k.killer_y as number,
          x2: k.victim_x,
          y2: k.victim_y,
          color: k.killer_side === "attacker" ? SIDE.attacker : SIDE.defender,
          r: 3.5,
          tip: (
            <div>
              <div className="font-medium">
                First kill by {k.killer_side === "attacker" ? "attack" : "defense"} · {prettyId(k.weapon)}
              </div>
              <div className="text-muted-foreground">
                {k.killer_zone ?? "?"} → {k.victim_zone ?? "?"}
              </div>
            </div>
          ),
        }));
    return ks.filter((k) => k.victim_x !== null && k.victim_y !== null).map((k) => ({ x: k.victim_x as number, y: k.victim_y as number, color: "" }));
  }, [d.plants, d.kills, layer, killSide]);

  if (!s) {
    return (
      <>
        <Header d={d} />
        <EmptyState title={`No ${mapName(d.map)} games in the current scope`}>Widen the date range, event or circuit filter to see this map.</EmptyState>
      </>
    );
  }

  const sites = d.sites.filter((x) => x.centroid).map((x) => ({ label: x.site, x: x.centroid!.x, y: x.centroid!.y }));
  const totalPlants = d.sites.reduce((a, b) => a + b.plants, 0);
  const densityColor = killSide === "attacker" ? SIDE.attacker : killSide === "defender" ? SIDE.defender : SERIES[0];

  return (
    <div className="flex flex-col gap-4">
      <Header d={d} />
      <StatGrid>
        <StatTile label="Maps played" value={num(s.games)} sub={`${num(s.rounds)} rounds`} accent />
        <StatTile label="Attack round win" value={pct(s.atk_round_win_rate, 1)} sub={`Defense ${pct(s.atk_round_win_rate === null ? null : 1 - s.atk_round_win_rate, 1)}`} />
        <StatTile label="Pistol rounds, attack win" value={pct(s.pistol_atk_win_rate)} sub="Rounds 1 and 13" />
        <StatTile label="Plant rate" value={pct(s.plant_rate)} sub="of all rounds" />
        <StatTile label="Post-plant attack win" value={pct(s.post_plant_atk_win_rate)} sub="rounds with a plant" />
        <StatTile label="Rounds per map" value={num(s.avg_rounds_per_game, 1)} sub="average length" />
      </StatGrid>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Panel
          title="Positions"
          description={
            layer === "deaths"
              ? `Where players died · density of ${num(points.length)} sampled kills`
              : layer === "first_kills"
                ? "Opening kills: dot = killer, line = victim"
                : `Spike plants (sample of ${num(points.length)}), coloured by the side that won the round`
          }
          info={`${ZONE_NOTE} Plot axes are GRID world coordinates (not the minimap art).`}
          action={
            <Segmented
              label="Layer"
              value={layer}
              onChange={setLayer}
              options={[
                ["deaths", "Deaths"],
                ["first_kills", "First kills"],
                ["plants", "Plants"],
              ]}
            />
          }
        >
          {layer !== "plants" && (
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <Segmented
                label="Killer side"
                value={killSide}
                onChange={setKillSide}
                options={[
                  ["all", "Both sides"],
                  ["attacker", "By attackers"],
                  ["defender", "By defenders"],
                ]}
              />
            </div>
          )}
          <MapPlot
            ariaLabel={`${mapName(d.map)} positions: ${layer}`}
            points={points}
            mode={layer === "deaths" ? "density" : "points"}
            densityColor={densityColor}
            showLines={layer === "first_kills"}
            bounds={d.bounds}
            sites={sites}
            callouts={d.callouts}
            highlightZone={zone}
          />
          <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
            {layer === "deaths" ? (
              <span>Darker cells = more deaths. Hover a zone in the table to locate it.</span>
            ) : (
              <>
                <LegendItem color={SIDE.attacker} label={layer === "plants" ? "Attack won" : "Attack"} />
                <LegendItem color={SIDE.defender} label={layer === "plants" ? "Defense won" : "Defense"} />
              </>
            )}
          </div>
        </Panel>

        <Panel
          title="Fight zones"
          description="Deaths by zone, and which side got the kill"
          info={
            <>
              Deaths = share of all deaths on the map that happened in the zone (victim position). By attack = share of the zone&apos;s kills made by
              attackers; the tick marks 50%. Openings = share of first kills in the zone made by attackers (hover for counts). {ZONE_NOTE}
            </>
          }
          bodyClassName="pt-2"
        >
          {d.zones.length ? (
            <DataTable
              dense
              maxHeight={680}
              rows={d.zones}
              rowKey={(r) => r.zone}
              defaultSort="kills"
              onRowHover={(r) => setZone(r?.zone ?? null)}
              highlight={(r) => r.zone === zone}
              columns={[
                { key: "zone", header: "Zone", sort: (r) => r.zone, cell: (r) => <span className="font-medium">{r.zone}</span> },
                { key: "kills", header: "Deaths", align: "right", sort: (r) => r.kills, cell: (r) => <span title={`${num(r.kills)} deaths`}>{pct(r.share, 1)}</span> },
                {
                  key: "atk",
                  header: "By attack",
                  align: "right",
                  sort: (r) => r.atk_share,
                  cell: (r) => (
                    <span className="inline-flex items-center gap-2">
                      <RateMeter value={r.atk_share} baseline={0.5} color={SIDE.attacker} className="w-10" />
                      <span className="w-8">{pct(r.atk_share)}</span>
                    </span>
                  ),
                },
                {
                  key: "fkatk",
                  header: "Openings",
                  align: "right",
                  sort: (r) => r.atk_first_kill_share,
                  cell: (r) => <span title={`${num(r.first_kills)} first kills, ${num(r.atk_first_kills)} by attack`}>{pct(r.atk_first_kill_share)} atk</span>,
                },
              ]}
            />
          ) : (
            <EmptyState title="No zone data">Callouts have not been loaded. Run `python -m pipeline callouts` (see README).</EmptyState>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Sites"
          description="Share of plants, average plant time after round start, and attack win rate after planting"
          info={siteNote(d.site_label_source)}
        >
          {d.sites.length ? (
            <BarList
              max={1}
              reference={s.post_plant_atk_win_rate}
              referenceLabel={`Map average post-plant attack win ${pct(s.post_plant_atk_win_rate)}`}
              rows={d.sites.map((x) => ({
                key: x.site,
                label: `Site ${x.site}`,
                sub: `${pct(x.plants / (totalPlants || 1))} of plants · ~${x.avg_plant_ms === null ? "–" : Math.round(x.avg_plant_ms / 1000)}s`,
                value: x.post_plant_atk_win_rate,
                display: pct(x.post_plant_atk_win_rate),
                color: SIDE.attacker,
                title: `${x.atk_won} of ${x.plants} post-plant rounds won by attack`,
              }))}
            />
          ) : (
            <EmptyState title="No plants in scope" />
          )}
        </Panel>
        <Panel title="How rounds end" description="Share of rounds by win condition">
          <BarList
            max={1}
            rows={Object.entries(s.win_types)
              .sort((a, b) => b[1] - a[1])
              .map(([k, n]) => ({
                key: k,
                label: winType(k),
                sub: `${num(n)} rounds`,
                value: n / s.rounds,
                display: pct(n / s.rounds, 1),
                color: WIN_TYPE_COLOR[k] ?? OTHER,
              }))}
          />
        </Panel>
      </div>

      <Panel
        title={`Teams on ${mapName(d.map)}`}
        description="Teams with at least 3 maps here in scope. Open a team to see its profile filtered to this map."
        bodyClassName="pt-2"
      >
        <DataTable
          dense
          maxHeight={460}
          rows={d.teams}
          rowKey={(r) => r.team_id}
          rowHref={(r) => teamHref(r.team_id)}
          defaultSort="maps"
          columns={[
            { key: "name", header: "Team", sort: (r) => r.name.toLowerCase(), cell: (r) => <span className="font-medium">{r.name}</span> },
            { key: "maps", header: "Maps", align: "right", sort: (r) => r.maps, cell: (r) => `${r.maps_won}–${r.maps - r.maps_won}` },
            { key: "wr", header: "Map win", align: "right", sort: (r) => r.map_win_rate, cell: (r) => <span className="inline-flex items-center gap-2">{pct(r.map_win_rate)}{r.maps < 5 && <SampleSize n={r.maps} unit="maps" min={5} />}</span> },
            { key: "rwr", header: "Round win", align: "right", sort: (r) => r.round_win_rate, cell: (r) => pct(r.round_win_rate) },
            { key: "atk", header: "Attack", align: "right", sort: (r) => r.atk_round_win_rate, cell: (r) => pct(r.atk_round_win_rate) },
            { key: "def", header: "Defense", align: "right", sort: (r) => r.def_round_win_rate, cell: (r) => pct(r.def_round_win_rate) },
            { key: "pistol", header: "Pistols", align: "right", sort: (r) => r.pistol_win_rate, cell: (r) => pct(r.pistol_win_rate) },
            { key: "plant", header: "Plant rate", align: "right", sort: (r) => r.plant_rate, cell: (r) => pct(r.plant_rate) },
          ]}
        />
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Agent picks" description="Pick rate = share of team-maps that included the agent" info="Win rate is the share of those maps won; it does not control for team strength.">
          <BarList
            max={1}
            rows={d.agents.slice(0, 14).map((a) => ({
              key: a.agent_id,
              label: a.name,
              sub: `${a.role ?? "–"} · win ${pct(a.win_rate)} (${a.picks})`,
              value: a.pick_rate,
              display: pct(a.pick_rate),
            }))}
          />
        </Panel>
        <Panel title="Most played compositions" description="Five-agent lineups, with map win rate" bodyClassName="pt-2">
          {d.compositions.length ? (
            <ul className="flex flex-col divide-y divide-border/60">
              {d.compositions.map((c) => (
                <li key={c.composition.join("-")} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="flex flex-1 flex-wrap gap-1">
                    {c.composition.map((a) => (
                      <Pill key={a}>{agents.name(a)}</Pill>
                    ))}
                  </span>
                  <span className="tabular text-xs text-muted-foreground">
                    {c.won}–{c.played - c.won}
                  </span>
                  <span className="tabular w-10 text-right text-sm font-medium">{pct(c.win_rate)}</span>
                  <SampleSize n={c.played} unit="maps" min={10} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No compositions in scope" />
          )}
        </Panel>
      </div>
      <div className="flex justify-end">
        <Button variant="outline" size="sm" asChild>
          <ScopedLink href={`/utility?map_name=${d.map}`}>
            <Sparkles /> Utility on {mapName(d.map)}
          </ScopedLink>
        </Button>
      </div>
    </div>
  );
}

function Header({ d }: { d: S["MapDetail"] }) {
  return (
    <PageHeader
      eyebrow="Map analytics"
      title={mapName(d.map)}
      description={
        d.summary
          ? `${num(d.summary.games)} maps and ${num(d.summary.rounds)} rounds in the current scope. Positions are GRID world coordinates; zone names come from public map callouts.`
          : undefined
      }
    >
      <Button variant="ghost" size="sm" asChild>
        <ScopedLink href="/maps">
          <ArrowLeft /> All maps
        </ScopedLink>
      </Button>
    </PageHeader>
  );
}
