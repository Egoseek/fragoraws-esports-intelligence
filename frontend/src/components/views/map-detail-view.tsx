"use client";

import { AlertTriangle, ArrowLeft, Sparkles } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { LegendItem } from "@/components/charts/chart-frame";
import { MapPlot, type PlotPoint } from "@/components/charts/map-plot";
import { ScopedLink } from "@/components/domain/links";
import { CircuitBadge, Pill } from "@/components/kit/badges";
import { BarList, RateMeter } from "@/components/kit/bar-list";
import { DataTable } from "@/components/kit/data-table";
import { PageHeader } from "@/components/kit/page-header";
import { Panel } from "@/components/kit/panel";
import { Segmented } from "@/components/kit/segmented";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import { useAgents } from "@/lib/agents";
import type { S } from "@/lib/api";
import { DASH, mapName, num, pct, plural, prettyId, side, winType } from "@/lib/format";
import { usePageTitle } from "@/lib/page-title";
import { OTHER, SERIES, SIDE, WIN_TYPE_COLOR } from "@/lib/palette";
import { useApi, useFilters } from "@/lib/queries";
import { mergeScope, scopeQuery, useScope } from "@/lib/scope";
import { siteNote, ZONE_NOTE } from "@/lib/sites";
import { cn } from "@/lib/utils";

type Detail = S["MapDetail"];
type Summary = S["MapSummary"];
type Layer = "deaths" | "first_kills" | "plants";
type KillSide = "all" | "attacker" | "defender";

/** With fewer maps than this, one more map can still move the rates a lot. */
const SMALL = 10;
/** The same for one team or one lineup on this map. */
const FEW = 5;
const TOP_AGENTS = 14;

export function MapDetailView({ map }: { map: string }) {
  const { params } = useScope();
  // The address names the map, so a map filter that came along from another page must not apply here.
  const q = useApi<Detail>(`/maps/${encodeURIComponent(map)}`, { ...params, map: undefined });
  return (
    <>
      <Header map={map} summary={q.data?.map === map ? q.data.summary : null} />
      <QueryView query={q} loading={<LoadingBlock rows={14} />}>
        {(d) => <MapDetail d={d} />}
      </QueryView>
    </>
  );
}

function Header({ map, summary }: { map: string; summary: Summary | null }) {
  const { searchParams } = useScope();
  const others = new URLSearchParams(searchParams.toString());
  others.delete("map");
  return (
    <PageHeader
      eyebrow="Map analytics"
      title={mapName(map)}
      description={
        <>
          {summary && `${plural(summary.games, "map")} and ${plural(summary.rounds, "round")} with the current filters. `}
          Where fights happen, how the bomb sites play out, and which teams, agents and lineups you meet here.
        </>
      }
    >
      <Button variant="ghost" size="sm" asChild>
        <Link href={mergeScope("/maps", scopeQuery(others))}>
          <ArrowLeft /> All maps
        </Link>
      </Button>
      {summary && (
        <Button variant="outline" size="sm" asChild>
          <ScopedLink href={`/utility?map=${encodeURIComponent(map)}`}>
            <Sparkles /> Utility on {mapName(map)}
          </ScopedLink>
        </Button>
      )}
    </PageHeader>
  );
}

function MapDetail({ d }: { d: Detail }) {
  usePageTitle(mapName(d.map));
  const [hovered, setHovered] = useState<string | null>(null);
  const [marked, setMarked] = useState<string | null>(null);
  // A marked zone can leave the list when the filters change. Then the plot must not keep it.
  const zone = d.zones.find((z) => z.zone === (hovered ?? marked))?.zone ?? null;
  const s = d.summary;
  if (!s) {
    return <EmptyState title={`No ${mapName(d.map)} games with the current filters`}>Widen the filters at the top of the page (dates, event or circuit), or choose another map there.</EmptyState>;
  }
  return (
    <div className="flex flex-col gap-4">
      {s.games < SMALL && (
        <div className="flex items-center gap-2 rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn ring-1 ring-warn/30">
          <AlertTriangle className="size-4 shrink-0" aria-hidden /> Small sample: only {plural(s.games, "map")} with the current filters. Take the rates on this page as a first impression.
        </div>
      )}
      <Tiles s={s} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Positions d={d} zone={zone} />
        <FightZones d={d} zone={zone} marked={marked} onMark={setMarked} onHover={setHovered} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <Sites d={d} s={s} />
        <Panel title="How rounds end" description={`What decided the ${plural(s.rounds, "round")}`}>
          <BarList
            max={1}
            rows={Object.entries(s.win_types)
              .sort((a, b) => b[1] - a[1])
              .map(([k, n]) => ({
                key: k,
                label: winType(k),
                sub: plural(n, "round"),
                value: n / s.rounds,
                display: pct(n / s.rounds, 1),
                color: WIN_TYPE_COLOR[k] ?? OTHER,
              }))}
          />
        </Panel>
      </div>
      <Teams d={d} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <AgentPicks d={d} lineups={2 * s.games} />
        <Compositions rows={d.compositions} />
      </div>
    </div>
  );
}

/** The answer gives rates with enough digits to get the exact count back. */
const countOf = (rate: number | null, n: number) => Math.round((rate ?? 0) * n);

function Tiles({ s }: { s: Summary }) {
  const rounds = num(s.rounds);
  const attackWon = countOf(s.atk_round_win_rate, s.rounds);
  const plants = countOf(s.plant_rate, s.rounds);
  return (
    <StatGrid>
      <StatTile label="Maps played" value={num(s.games)} sub={`${rounds} rounds, ${num(s.avg_rounds_per_game, 1)} per map`} accent />
      <StatTile label="Attack wins" value={pct(s.atk_round_win_rate, 1)} sub={`${num(attackWon)} of ${rounds} rounds`} />
      <StatTile label="Defense wins" value={pct(s.atk_round_win_rate === null ? null : 1 - s.atk_round_win_rate, 1)} sub={`${num(s.rounds - attackWon)} of ${rounds} rounds`} />
      <StatTile
        label="Attack wins pistols"
        value={pct(s.pistol_atk_win_rate, 1)}
        sub="two pistol rounds per map"
        info="Pistol rounds: the first round and the first one after the sides change."
      />
      <StatTile label="Spike planted" value={pct(s.plant_rate, 1)} sub={`in ${num(plants)} of ${rounds} rounds`} />
      <StatTile label="Attack wins after plant" value={pct(s.post_plant_atk_win_rate, 1)} sub={`${num(countOf(s.post_plant_atk_win_rate, plants))} of ${plural(plants, "plant")}`} />
    </StatGrid>
  );
}

/** "65% of 366": a rate with the number it is based on. */
function Rate({ value, n, digits = 0 }: { value: number | null; n: number; digits?: number }) {
  if (!n) return DASH;
  return (
    <>
      {pct(value, digits)} <span className="text-[11px] text-muted-foreground">of {num(n)}</span>
    </>
  );
}

/** "(18.7%)" after a count: its share of the whole. The fixed width keeps the counts in line. */
function Share({ value, digits = 0 }: { value: number | null; digits?: number }) {
  return <span className={cn("inline-block text-[11px] text-muted-foreground", digits ? "w-12" : "w-9")}>({pct(value, digits)})</span>;
}

/* ───────────── positions ───────────── */

const LAYERS: Record<Layer, { label: string; what: string; text: string }> = {
  deaths: { label: "Deaths", what: "deaths", text: "Where players died." },
  first_kills: { label: "First kills", what: "first kills", text: "The dot is the player who got the first kill, the line leads to the victim." },
  plants: { label: "Plants", what: "plants", text: "Where the spike was planted, colored by the side that won the round." },
};

function Positions({ d, zone }: { d: Detail; zone: string | null }) {
  const geometry = useApi<S["MapGeometryOut"]>(`/maps/${encodeURIComponent(d.map)}/geometry`, undefined, { staleTime: 60 * 60_000 });
  const g = geometry.data?.map === d.map ? geometry.data : null;
  const [layer, setLayer] = useState<Layer>("deaths");
  const [killSide, setKillSide] = useState<KillSide>("all");
  const points = useMemo(() => (layer === "plants" ? plantPoints(d) : killPoints(d, layer, killSide)), [d, layer, killSide]);
  const sites = g
    ? g.sites.map((x) => ({ label: x.site, x: x.centroid_x, y: x.centroid_y }))
    : d.sites.flatMap((x) => (x.centroid ? [{ label: x.site, x: x.centroid.x, y: x.centroid.y }] : []));
  const densityColor = killSide === "all" ? SERIES[0] : SIDE[killSide];
  const text = `${LAYERS[layer].text} ${shownText(d, layer, killSide, points.length)}`;
  return (
    <Panel
      title="Positions"
      description={text}
      info={`With many matches the plot shows a random part of the events, so it stays readable. Deaths logged far outside the map are left out, for example in the arena of Iso's ultimate. ${ZONE_NOTE}`}
      action={<Segmented label="What to show" value={layer} onChange={setLayer} options={(Object.keys(LAYERS) as Layer[]).map((k) => [k, LAYERS[k].label])} />}
    >
      {layer !== "plants" && (
        <Segmented
          label="Side that got the kill"
          value={killSide}
          onChange={setKillSide}
          options={[
            ["all", "Both sides"],
            ["attacker", "By attackers"],
            ["defender", "By defenders"],
          ]}
          className="mb-3"
        />
      )}
      {g || geometry.error ? (
        <MapPlot
          ariaLabel={`${mapName(d.map)} from above. ${text}`}
          points={points}
          mode={layer === "deaths" ? "density" : "points"}
          densityColor={densityColor}
          showLines={layer === "first_kills"}
          bounds={g?.bounds ?? d.bounds}
          floor={g?.floor}
          sites={sites}
          callouts={d.callouts}
          highlightZone={zone}
        />
      ) : (
        <LoadingBlock rows={10} />
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        {layer === "deaths" ? (
          <LegendItem color={densityColor} label="Brighter cell: more deaths" />
        ) : (
          <>
            <LegendItem color={SIDE.attacker} label={layer === "plants" ? "Attack won the round" : "First kill by attack"} />
            <LegendItem color={SIDE.defender} label={layer === "plants" ? "Defense won the round" : "First kill by defense"} />
          </>
        )}
        {g?.floor && <span>Floor shape drawn from logged positions, not game art.</span>}
      </div>
    </Panel>
  );
}

function plantPoints(d: Detail): PlotPoint[] {
  return d.plants.map((p) => ({
    x: p.x,
    y: p.y,
    color: p.atk_won ? SIDE.attacker : SIDE.defender,
    r: 3.5,
    tip: (
      <div>
        <div className="font-medium">{p.site ? `Plant on site ${p.site}` : "Plant"}</div>
        <div className="text-muted-foreground">Round won by {p.atk_won ? "attack" : "defense"}</div>
      </div>
    ),
  }));
}

function killPoints(d: Detail, layer: "deaths" | "first_kills", killSide: KillSide): PlotPoint[] {
  const kills = (layer === "deaths" ? d.kills : d.first_kills).filter((k) => killSide === "all" || k.killer_side === killSide);
  return kills.flatMap((k): PlotPoint[] => {
    // A death without a zone was logged far off the map, for example in the arena of Iso's ultimate.
    if (k.victim_x === null || k.victim_y === null || (d.callouts.length > 0 && !k.victim_zone)) return [];
    if (layer === "deaths") return [{ x: k.victim_x, y: k.victim_y, color: "" }];
    if (k.killer_x === null || k.killer_y === null) return [];
    return [
      {
        x: k.killer_x,
        y: k.killer_y,
        x2: k.victim_x,
        y2: k.victim_y,
        color: k.killer_side === "attacker" ? SIDE.attacker : SIDE.defender,
        r: 3.5,
        tip: (
          <div>
            <div className="font-medium">
              First kill by {side(k.killer_side).toLowerCase()}
              {k.weapon && ` with ${prettyId(k.weapon)}`}
            </div>
            {k.killer_zone && k.victim_zone && (
              <div className="text-muted-foreground">
                From {k.killer_zone} to {k.victim_zone}
              </div>
            )}
          </div>
        ),
      },
    ];
  });
}

/** How much of the data the plot shows: a random sample for large selections, otherwise everything. */
function shownText(d: Detail, layer: Layer, killSide: KillSide, drawn: number): string {
  const { what } = LAYERS[layer];
  const loaded = { deaths: d.kills, first_kills: d.first_kills, plants: d.plants }[layer].length;
  const total = d.totals[layer];
  const sampled = loaded < total;
  if (layer === "plants" || killSide === "all") return `${num(drawn)} of ${num(total)} ${what} shown${sampled ? " (random sample)" : ""}.`;
  const by = `${layer === "deaths" ? "kills" : what} by ${killSide === "attacker" ? "attackers" : "defenders"}`;
  return `${num(drawn)} ${by} shown, out of ${sampled ? `a random sample of ${num(loaded)} of ` : ""}${num(total)} ${what}.`;
}

/* ───────────── zones ───────────── */

function FightZones({
  d,
  zone,
  marked,
  onMark,
  onHover,
}: {
  d: Detail;
  /** The zone that the plot shows now, by pointing at it or because it is marked. */
  zone: string | null;
  marked: string | null;
  onMark: (zone: string | null) => void;
  onHover: (zone: string | null) => void;
}) {
  const covered = d.zones.reduce((n, z) => n + (z.share ?? 0), 0);
  return (
    <Panel
      title="Fight zones"
      description="Where players die and which side gets the kill. Point at a zone to see it on the map, click its name to keep it marked."
      info={ZONE_NOTE}
      footer={
        d.zones.length > 0 && (
          <>
            Zones with fewer than {d.zone_min_deaths} deaths are not listed.{covered < 0.995 && ` The ones above hold ${pct(covered)} of all deaths on the map.`}
          </>
        )
      }
      bodyClassName="pt-2"
    >
      {d.zones.length ? (
        <DataTable
          dense
          maxHeight={680}
          caption={`Deaths by zone on ${mapName(d.map)}`}
          rows={d.zones}
          rowKey={(r) => r.zone}
          defaultSort="kills"
          onRowHover={(r) => onHover(r?.zone ?? null)}
          highlight={(r) => r.zone === zone}
          columns={[
            {
              key: "zone",
              header: "Zone",
              sort: (r) => r.zone,
              cell: (r) => (
                <button
                  type="button"
                  aria-pressed={r.zone === marked}
                  onClick={() => onMark(r.zone === marked ? null : r.zone)}
                  onFocus={() => onHover(r.zone)}
                  onBlur={() => onHover(null)}
                  className={cn("font-medium underline-offset-2 hover:text-primary hover:underline", r.zone === marked && "text-primary underline")}
                >
                  {r.zone}
                </button>
              ),
            },
            {
              key: "kills",
              header: "Deaths",
              align: "right",
              sort: (r) => r.kills,
              cell: (r) => (
                <>
                  {num(r.kills)} <Share value={r.share} digits={1} />
                </>
              ),
              info: "Number of deaths in the zone, and their share of all deaths on the map.",
            },
            {
              key: "atk",
              header: "Killed by attackers",
              align: "right",
              sort: (r) => r.atk_share,
              cell: (r) => (
                <span className="inline-flex items-center gap-2">
                  <RateMeter value={r.atk_share} baseline={0.5} color={SIDE.attacker} className="w-10" />
                  <span className="w-8">{pct(r.atk_share)}</span>
                </span>
              ),
              info: "Share of these deaths where the attacking side got the kill. The line marks 50%.",
            },
            {
              key: "fkatk",
              header: "First kills by attackers",
              align: "right",
              sort: (r) => r.atk_first_kill_share,
              cell: (r) => <Rate value={r.atk_first_kill_share} n={r.first_kills} />,
              info: "Of the first kills of a round that happened in the zone, the share the attacking side got.",
            },
          ]}
        />
      ) : d.callouts.length ? (
        <EmptyState title="Not enough deaths yet">A zone needs at least {d.zone_min_deaths} deaths; choose more matches.</EmptyState>
      ) : (
        <EmptyState title="No zone names for this map">The public list of map callouts has no entry for it, so deaths cannot be grouped by zone.</EmptyState>
      )}
    </Panel>
  );
}

/* ───────────── sites ───────────── */

function Sites({ d, s }: { d: Detail; s: Summary }) {
  const plants = countOf(s.plant_rate, s.rounds);
  const located = d.sites.reduce((n, x) => n + x.plants, 0);
  const missing = plants - located;
  return (
    <Panel title="Sites" description="Where the spike is planted, how fast, and how often the attackers then win the round" info={siteNote(d.site_label_source)} bodyClassName="pt-2">
      {d.sites.length ? (
        <>
          <DataTable
            dense
            caption={`Bomb sites on ${mapName(d.map)}`}
            rows={d.sites}
            rowKey={(r) => r.site}
            columns={[
              { key: "site", header: "Site", cell: (r) => <span className="font-medium">Site {r.site}</span> },
              {
                key: "plants",
                header: "Plants",
                align: "right",
                cell: (r) => (
                  <>
                    {num(r.plants)} <Share value={r.plants / located} />
                  </>
                ),
              },
              {
                key: "time",
                header: "Planted after",
                align: "right",
                cell: (r) => (r.avg_plant_ms === null ? DASH : `${Math.round(r.avg_plant_ms / 1000)}s`),
                info: "Average time from the end of the buy phase to the plant.",
              },
              {
                key: "won",
                header: "Attack wins after it",
                align: "right",
                cell: (r) => (
                  <span className="inline-flex items-center gap-2">
                    <RateMeter value={r.post_plant_atk_win_rate} baseline={s.post_plant_atk_win_rate} color={SIDE.attacker} className="hidden w-28 sm:block" />
                    <span>
                      <Rate value={r.post_plant_atk_win_rate} n={r.plants} />
                    </span>
                  </span>
                ),
              },
            ]}
          />
          <p className="mt-2 text-[11px] text-muted-foreground">
            Average of this map: attack wins {pct(s.post_plant_atk_win_rate, 1)} of {plural(plants, "plant")} (the line in each bar).
            {missing > 0 && ` The table leaves out ${plural(missing, "plant")} without a logged position.`}
          </p>
        </>
      ) : (
        <EmptyState title="No plants with a logged position">Widen the filters at the top of the page to see how the sites are played.</EmptyState>
      )}
    </Panel>
  );
}

/* ───────────── teams, agents, lineups ───────────── */

function Teams({ d }: { d: Detail }) {
  const { scope, withScope } = useScope();
  const filters = useFilters();
  const circuits = useMemo(() => new Map((filters.data?.teams ?? []).map((t) => [t.id, t.circuit])), [filters.data]);
  const href = (id: string) => `/teams/${encodeURIComponent(id)}?map=${encodeURIComponent(d.map)}`;
  return (
    <Panel
      title={`Teams on ${mapName(d.map)}`}
      description={`Teams with at least 3 maps here. Open one to see its profile for ${mapName(d.map)} only.`}
      bodyClassName="pt-2"
    >
      {d.teams.length ? (
        <DataTable
          dense
          maxHeight={460}
          caption={`Teams on ${mapName(d.map)}`}
          rows={d.teams}
          rowKey={(r) => r.team_id}
          rowHref={(r) => withScope(href(r.team_id))}
          defaultSort="maps"
          columns={[
            {
              key: "name",
              header: "Team",
              sort: (r) => r.name.toLowerCase(),
              cell: (r) => (
                <span className="inline-flex items-center gap-1.5">
                  <ScopedLink href={href(r.team_id)} className="font-medium underline-offset-2 hover:text-primary hover:underline">
                    {r.name}
                  </ScopedLink>
                  {scope.circuit === "all" && <CircuitBadge circuit={circuits.get(r.team_id)} />}
                </span>
              ),
            },
            {
              key: "maps",
              header: "Maps played",
              align: "right",
              sort: (r) => r.maps,
              cell: (r) => (
                <>
                  {r.maps < FEW && <span className="mr-2 text-[11px] text-warn">few maps</span>}
                  {num(r.maps)}
                </>
              ),
            },
            { key: "wr", header: "Maps won", align: "right", sort: (r) => r.map_win_rate, cell: (r) => <Rate value={r.map_win_rate} n={r.maps} /> },
            { key: "rwr", header: "Rounds won", align: "right", sort: (r) => r.round_win_rate, cell: (r) => <Rate value={r.round_win_rate} n={r.rounds_played} /> },
            { key: "atk", header: "Won on attack", align: "right", sort: (r) => r.atk_round_win_rate, cell: (r) => <Rate value={r.atk_round_win_rate} n={r.atk_rounds} /> },
            { key: "def", header: "Won on defense", align: "right", sort: (r) => r.def_round_win_rate, cell: (r) => <Rate value={r.def_round_win_rate} n={r.def_rounds} /> },
            {
              key: "pistol",
              header: "Pistols won",
              align: "right",
              sort: (r) => r.pistol_win_rate,
              cell: (r) => <Rate value={r.pistol_win_rate} n={r.pistols_played} />,
              info: "Pistol rounds: the first round and the first one after the sides change.",
            },
            { key: "plant", header: "Spike planted", align: "right", sort: (r) => r.plant_rate, cell: (r) => <Rate value={r.plant_rate} n={r.atk_rounds} />, info: "Share of the team's attack rounds with a spike plant." },
          ]}
        />
      ) : (
        <EmptyState title={`No team played ${mapName(d.map)} three times with the current filters`}>Widen the filters at the top of the page to compare teams here.</EmptyState>
      )}
    </Panel>
  );
}

function AgentPicks({ d, lineups }: { d: Detail; lineups: number }) {
  const { withScope } = useScope();
  const shown = d.agents.slice(0, TOP_AGENTS);
  return (
    <Panel
      title="Agent picks"
      description={`Share of the ${num(lineups)} team lineups with the agent. ${shown.length < d.agents.length ? `The ${shown.length} most picked of ${d.agents.length} agents.` : "Every agent that was picked."} Open one to see its utility here.`}
      info="The share of maps won does not take into account how strong the teams were."
    >
      <BarList
        max={1}
        rows={shown.map((a) => ({
          key: a.agent_id,
          label: (
            <>
              {a.name} {a.role && <span className="text-[11px] text-muted-foreground">{a.role}</span>}
            </>
          ),
          sub: `${plural(a.picks, "pick")}, ${pct(a.win_rate)} won`,
          value: a.pick_rate,
          display: pct(a.pick_rate),
          href: withScope(`/utility?agent=${encodeURIComponent(a.agent_id)}&map=${encodeURIComponent(d.map)}`),
        }))}
      />
    </Panel>
  );
}

function Compositions({ rows }: { rows: S["Composition"][] }) {
  const agents = useAgents();
  return (
    <Panel title="Most played lineups" description="The five agents of one team, up to 10 lineups, and how many maps they won" bodyClassName="pt-2">
      {rows.length ? (
        <ul className="flex flex-col divide-y divide-border/60">
          {rows.map((c) => (
            <li key={c.composition.join("-")} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
              <span className="flex flex-1 basis-60 flex-wrap gap-1">
                {c.composition.map((a) => (
                  <Pill key={a}>{agents.name(a)}</Pill>
                ))}
              </span>
              <span className="tabular ml-auto text-[13px]">
                <span className="text-[11px] text-muted-foreground">
                  {c.played < FEW && <span className="text-warn">few maps, </span>}
                  won {num(c.won)} of {plural(c.played, "map")}
                </span>{" "}
                <span className="inline-block w-9 text-right font-medium">{pct(c.win_rate)}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No complete lineup with the current filters" />
      )}
    </Panel>
  );
}
