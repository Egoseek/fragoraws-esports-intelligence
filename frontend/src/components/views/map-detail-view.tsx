"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { LegendItem } from "@/components/charts/chart-frame";
import { HeatLegend, MapPlot, type PlotPoint } from "@/components/charts/map-plot";
import { MapShape } from "@/components/charts/map-shape";
import { AgentColumns } from "@/components/domain/agent-columns";
import { NameCell } from "@/components/domain/links";
import { SiteRings } from "@/components/domain/site-rings";
import { fact, PhoneActions, type Action } from "@/components/domain/team-board";
import { useZoneMark, ZoneTable } from "@/components/domain/zone-table";
import { Flag } from "@/components/kit/badges";
import { RateMeter } from "@/components/kit/bar-list";
import { Board, ChoiceLink, choiceLook } from "@/components/kit/board";
import { BoardSelect } from "@/components/kit/board-select";
import { Control, Controls } from "@/components/kit/controls";
import { DataTable } from "@/components/kit/data-table";
import { Rate, RateOf } from "@/components/kit/figure";
import { intervalText } from "@/components/kit/interval";
import { Note } from "@/components/kit/panel";
import { Parts } from "@/components/kit/parts";
import { Section, Sections } from "@/components/kit/sections";
import { Segmented } from "@/components/kit/segmented";
import { SideBars } from "@/components/kit/side-bars";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Desk, PageBody } from "@/components/shell/desk";
import { useAddress } from "@/lib/address";
import { byRole, useAgents } from "@/lib/agents";
import type { S } from "@/lib/api";
import { DASH, mapName, num, pct, plural, prettyId, side, winType } from "@/lib/format";
import { useOutlines, type Outline } from "@/lib/outlines";
import { usePageTitle } from "@/lib/page-title";
import { HEAT, OTHER, SIDE, WIN_TYPE_COLOR } from "@/lib/palette";
import { useApi, useFilters } from "@/lib/queries";
import { mergeScope, scopeQuery, useScope } from "@/lib/scope";
import { siteNote, ZONE_NOTE } from "@/lib/sites";
import { circuitName } from "@/lib/teams";
import { cn } from "@/lib/utils";

type Detail = S["MapDetail"];
type Summary = S["MapSummary"];
type Layer = "deaths" | "first_kills" | "plants";
type KillSide = "all" | "attacker" | "defender";

/** With fewer maps than this, one more map can still move the rates a lot. */
const SMALL = 10;
/** The same for one team or one line-up on this map. */
const FEW = 5;
/** Rows at first. */
const TEAMS = 12;

/** The answer gives rates with enough digits to get the exact count back. */
const countOf = (rate: number | null, n: number) => Math.round((rate ?? 0) * n);

export function MapDetailView() {
  const map = useAddress("map").toLowerCase();
  const { params } = useScope();
  // The address names the map, so a map filter that came along from another page must not apply here.
  const q = useApi<Detail>(`/maps/${encodeURIComponent(map)}`, { ...params, map: undefined });
  const d = q.data?.map === map ? q.data : undefined;
  const name = mapName(map);
  usePageTitle(name);
  const actions: Action[] = d?.summary ? [{ href: `/utility?map=${encodeURIComponent(map)}`, label: `Utility on ${name}` }] : [];
  return (
    <Sections>
      <MapHead map={map} s={d?.summary} actions={actions} />
      <Desk />
      <PageBody>
        <PhoneActions actions={actions} />
        <QueryView query={q} loading={<LoadingBlock rows={14} className="mt-10" />} className={q.data ? undefined : "mt-10"}>
          {(data) =>
            data.summary ? (
              <div key={data.map}>
                <Numbers d={data} s={data.summary} />
                <Fights d={data} />
                <Sites d={data} s={data.summary} />
                <Endings s={data.summary} />
                <Teams d={data} />
                <Agents d={data} lineups={2 * data.summary.games} />
                <Lineups rows={data.compositions} />
              </div>
            ) : (
              <EmptyState title={`No ${mapName(data.map)} games with the current filters`} className="mt-10">
                Widen the filters in the strip above (dates, event or circuit), or choose another map.
              </EmptyState>
            )
          }
        </QueryView>
      </PageBody>
    </Sections>
  );
}

/** The rounds of a map between attack and defense. */
function MapHead({ map, s, actions }: { map: string; s: Summary | null | undefined; actions: Action[] }) {
  const { searchParams } = useScope();
  const router = useRouter();
  const maps = useFilters().data?.maps ?? [];
  const outline = useOutlines().get(map);
  const rest = new URLSearchParams(searchParams.toString());
  rest.delete("map");
  const to = (path: string) => mergeScope(path, scopeQuery(rest));
  const attack = s?.atk_round_win_rate ?? null;
  const won = s ? countOf(attack, s.rounds) : 0;
  const known = s && attack !== null;
  return (
    <Board
      size="versus"
      label={`Attack and defense on ${mapName(map)}`}
      seam={known && (s.favors ? "Rounds won, clear edge" : "Rounds won, not clear")}
      left={{
        tone: "attack",
        name: mapName(map),
        slim: "Attack",
        figure: known ? <Rate value={attack} /> : undefined,
        top: (
          <div className="flex w-full items-center gap-0.5">
            <Link href={to("/maps")} className={cn(choiceLook(), "-ml-2.5 phone:-ml-2")}>
              <ArrowLeft className="size-4" strokeWidth={2.4} aria-hidden /> All maps
            </Link>
            {maps.length > 0 && <BoardSelect label="Map" value={map} onChange={(m) => router.push(to(`/maps/${encodeURIComponent(m)}`))} options={maps.map((m) => ({ value: m.name, label: mapName(m.name) }))} className="phone:hidden" />}
            {actions.map((a) => (
              <span key={a.href} className="phone:hidden">
                <ChoiceLink href={a.href}>
                  {a.label} <ArrowRight className="size-4" strokeWidth={2.4} aria-hidden />
                </ChoiceLink>
              </span>
            ))}
          </div>
        ),
        facts: known && (
          <>
            {fact("attack", "Attack", `won ${num(won)} rounds`)}
            <span>of {num(s.rounds)}</span>
          </>
        ),
      }}
      right={{
        tone: "defense",
        slim: "Defense",
        figure: known ? <Rate value={1 - attack} /> : undefined,
        facts: known && (
          <>
            {fact("defense", "Defense", `won ${num(s.rounds - won)} rounds`)}
            <span>of {num(s.rounds)}</span>
          </>
        ),
        children: outline && (
          <div className="absolute top-[1.4rem] right-(--m) bottom-[calc(2.1rem+var(--lines)*1.25rem)] w-[42%]">
            <MapShape outline={outline} pad={0} className="size-full fill-(--half-ink)" />
          </div>
        ),
      }}
    />
  );
}

/* ───────────── the map in numbers ───────────── */

function Numbers({ d, s }: { d: Detail; s: Summary }) {
  const rounds = num(s.rounds);
  const plants = countOf(s.plant_rate, s.rounds);
  return (
    <Section
      id="numbers"
      label="Numbers"
      title={`${mapName(d.map)} in numbers`}
      aside={
        <>
          <p>
            {s.favors ? `The ${s.favors} clearly wins more rounds here.` : "Neither side clearly wins more rounds here."} The attack won {pct(s.atk_round_win_rate, 1)} of them, 90% interval {intervalText(s.atk_low, s.atk_high)}.
          </p>
          {s.games < SMALL && (
            <Flag tone="warn" sign="caution" className="text-foreground">
              Small sample: only {plural(s.games, "map")} with the current filters. Take the rates on this page as a first impression.
            </Flag>
          )}
        </>
      }
    >
      <StatGrid big>
        <StatTile label="Maps played" value={num(s.games)} sub={plural(s.rounds, "round")} />
        <StatTile label="Rounds per map" value={num(s.avg_rounds_per_game, 1)} sub="on average, with overtime" />
        <StatTile label="Attack wins pistols" value={<Rate value={s.pistol_atk_win_rate} />} sub="two pistol rounds per map" info="Pistol rounds: the first round and the first one after the sides change." />
        <StatTile label="Spike planted" value={<Rate value={s.plant_rate} />} sub={`in ${num(plants)} of ${rounds} rounds`} />
        <StatTile label="Attack wins after plant" value={<Rate value={s.post_plant_atk_win_rate} />} sub={`${num(countOf(s.post_plant_atk_win_rate, plants))} of ${plural(plants, "plant")}`} />
      </StatGrid>
    </Section>
  );
}

/* ───────────── where the fights happen ───────────── */

const LAYERS: Record<Layer, { label: string; what: string; text: string }> = {
  deaths: { label: "Deaths", what: "deaths", text: "Where players died." },
  first_kills: { label: "First kills", what: "first kills", text: "The dot is the player who got the first kill, the line leads to the victim." },
  plants: { label: "Plants", what: "plants", text: "Where the spike was planted, in the color of the side that won the round." },
};

function Fights({ d }: { d: Detail }) {
  const geometry = useApi<S["MapGeometryOut"]>(`/maps/${encodeURIComponent(d.map)}/geometry`, undefined, { staleTime: 60 * 60_000 });
  const g = geometry.data?.map === d.map ? geometry.data : null;
  const [layer, setLayer] = useState<Layer>("deaths");
  const [killSide, setKillSide] = useState<KillSide>("all");
  const mark = useZoneMark(d.zones);
  const points = useMemo(() => (layer === "plants" ? plantPoints(d) : killPoints(d, layer, killSide)), [d, layer, killSide]);
  const sites = g ? g.sites.map((x) => ({ label: x.site, x: x.centroid_x, y: x.centroid_y })) : d.sites.flatMap((x) => (x.centroid ? [{ label: x.site, x: x.centroid.x, y: x.centroid.y }] : []));
  const densityColor = killSide === "all" ? HEAT : SIDE[killSide];
  const text = `${LAYERS[layer].text} ${shownText(d, layer, killSide, points.length)}`;
  return (
    <Section
      id="fights"
      label="Fights"
      title="Where fights happen"
      info={`With many matches the drawing shows a random part of the events, so it stays readable. Deaths logged far outside the map are left out, for example in the arena of Iso's ultimate. ${ZONE_NOTE}`}
      aside={
        <>
          <p>{text}</p>
          <Controls className="mt-1.5">
            <Control label="Show">
              <Segmented label="Show" value={layer} onChange={setLayer} options={(Object.keys(LAYERS) as Layer[]).map((k) => [k, LAYERS[k].label] as const)} />
            </Control>
            {layer !== "plants" && (
              <Control label="Side that got the kill">
                <Segmented
                  label="Side that got the kill"
                  value={killSide}
                  onChange={setKillSide}
                  options={[
                    ["all", "Both"],
                    ["attacker", "Attack", "attack"],
                    ["defender", "Defense", "defense"],
                  ]}
                />
              </Control>
            )}
          </Controls>
        </>
      }
    >
      <div className="halves items-start gap-y-9">
        <div className="min-w-0">
          {g || geometry.error ? (
            <MapPlot
              bare
              className="[--map-height:clamp(22rem,43vw,40rem)] phone:[--map-height:min(96vw,40rem)]"
              ariaLabel={`${mapName(d.map)} from above. ${text}`}
              points={points}
              side={layer === "plants" ? "all" : killSide}
              mode={layer === "deaths" ? "density" : "points"}
              densityColor={densityColor}
              showLines={layer === "first_kills"}
              bounds={g?.bounds ?? d.bounds}
              outline={g?.outline}
              sites={sites}
              callouts={d.callouts}
              highlightZone={mark.zone}
            />
          ) : (
            <LoadingBlock rows={12} />
          )}
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
            {layer === "deaths" ? (
              <HeatLegend color={densityColor} what="deaths" />
            ) : (
              <>
                <LegendItem color={SIDE.attacker} label={layer === "plants" ? "Attack won the round" : "First kill by attack"} />
                <LegendItem color={SIDE.defender} label={layer === "plants" ? "Defense won the round" : "First kill by defense"} />
              </>
            )}
          </div>
        </div>
        <Zones d={d} mark={mark} />
      </div>
    </Section>
  );
}

function plantPoints(d: Detail): PlotPoint[] {
  return d.plants.map((p) => ({
    x: p.x,
    y: p.y,
    color: p.atk_won ? SIDE.attacker : SIDE.defender,
    r: 3.5,
    tip: (
      <>
        <div className="font-semibold">{p.site ? `Plant on site ${p.site}` : "Plant"}</div>
        <div className="text-muted-foreground">Round won by {p.atk_won ? "attack" : "defense"}</div>
      </>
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
          <>
            <div className="font-semibold">
              First kill by {side(k.killer_side).toLowerCase()}
              {k.weapon && ` with ${prettyId(k.weapon)}`}
            </div>
            {k.killer_zone && k.victim_zone && (
              <div className="text-muted-foreground">
                From {k.killer_zone} to {k.victim_zone}
              </div>
            )}
          </>
        ),
      },
    ];
  });
}

/** How much of the data the drawing shows: a random sample for large selections, otherwise everything. */
function shownText(d: Detail, layer: Layer, killSide: KillSide, drawn: number): string {
  const { what } = LAYERS[layer];
  const loaded = { deaths: d.kills, first_kills: d.first_kills, plants: d.plants }[layer].length;
  const total = d.totals[layer];
  const sampled = loaded < total;
  if (layer === "plants" || killSide === "all") return `${num(drawn)} of ${num(total)} ${what} shown${sampled ? " (random sample)" : ""}.`;
  const by = `${layer === "deaths" ? "kills" : what} by ${killSide === "attacker" ? "attackers" : "defenders"}`;
  return `${num(drawn)} ${by} shown, out of ${sampled ? `a random sample of ${num(loaded)} of ` : ""}${num(total)} ${what}.`;
}

function Zones({ d, mark }: { d: Detail; mark: ReturnType<typeof useZoneMark> }) {
  const covered = d.zones.reduce((n, z) => n + (z.share ?? 0), 0);
  if (!d.zones.length)
    return d.callouts.length ? (
      <EmptyState title="Not enough deaths yet">A zone needs at least {d.zone_min_deaths} deaths. Choose more matches.</EmptyState>
    ) : (
      <EmptyState title="No zone names for this map">The public list of map callouts has no entry for it, so deaths cannot be grouped by zone.</EmptyState>
    );
  return (
    <div className="min-w-0">
      <h3 className="text-lg leading-tight font-bold">Deaths by zone, and which side got the kill</h3>
      <p className="mt-1 mb-3 text-sm text-muted-foreground">Point at a zone to see it on the map, click its name to keep it marked.</p>
      <ZoneTable
        caption={`Deaths by zone on ${mapName(d.map)}`}
        rows={d.zones}
        mark={mark}
        defaultSort="kills"
        columns={[
          {
            key: "kills",
            header: "Deaths",
            align: "right",
            sort: (r) => r.kills,
            cell: (r) => (
              <>
                {num(r.kills)} <span className="inline-block w-12 text-xs text-muted-foreground">{pct(r.share, 1)}</span>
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
              <span className="inline-flex items-center gap-2.5">
                <RateMeter value={r.atk_share} baseline={0.5} color={SIDE.attacker} className="w-14" />
                <span className="w-8">{pct(r.atk_share)}</span>
              </span>
            ),
            info: "Share of these deaths where the attacking side got the kill. The white line is 50%.",
          },
          {
            key: "fkatk",
            header: "First kills by attackers",
            align: "right",
            sort: (r) => r.atk_first_kill_share,
            cell: (r) =>
              r.first_kills ? (
                <>
                  {pct(r.atk_first_kill_share)} <span className="inline-block min-w-14 text-xs text-muted-foreground">of {num(r.first_kills)}</span>
                </>
              ) : (
                DASH
              ),
            info: "Of the first kills of a round that happened in the zone, the share that the attacking side got.",
          },
        ]}
      />
      <Note>
        Zones with fewer than {d.zone_min_deaths} deaths are not listed.{covered < 0.995 && ` The listed ones hold ${pct(covered)} of all deaths on the map.`}
      </Note>
    </div>
  );
}

/* ───────────── sites ───────────── */

function Sites({ d, s }: { d: Detail; s: Summary }) {
  const outline = useOutlines().get(d.map);
  const plants = countOf(s.plant_rate, s.rounds);
  const located = d.sites.reduce((n, x) => n + x.plants, 0);
  const missing = plants - located;
  return (
    <Section
      id="sites"
      label="Sites"
      title="Plant sites"
      info={siteNote(d.site_label_source)}
      aside={<p>Where the spike is planted, how fast, and how often the attackers then win the round.{outline && " The size of a ring is the number of plants, its solid part the rounds that the attack won after them."}</p>}
    >
      {d.sites.length ? (
        <div className="halves items-center gap-y-7">
          {outline && <SiteMap outline={outline} sites={d.sites} located={located} />}
          <div className="min-w-0">
            <DataTable
              caption={`Bomb sites on ${mapName(d.map)}`}
              rows={d.sites}
              rowKey={(r) => r.site}
              columns={[
                {
                  key: "site",
                  header: "Site",
                  className: "h-16",
                  cell: (r) => (
                    <b className="type-wide text-2xl leading-none">
                      <span className="sr-only">Site </span>
                      {r.site}
                    </b>
                  ),
                },
                {
                  key: "plants",
                  header: "Plants",
                  align: "right",
                  sort: (r) => r.plants,
                  cell: (r) => (
                    <span className="flex flex-col items-end gap-1">
                      <Rate value={r.plants / located} digits={0} className="type-figure text-[1.375rem]" />
                      <span className="text-xs leading-none text-muted-foreground">{num(r.plants)}</span>
                    </span>
                  ),
                },
                {
                  key: "time",
                  header: "Planted after",
                  align: "right",
                  sort: (r) => r.avg_plant_ms,
                  cell: (r) => (r.avg_plant_ms === null ? DASH : <span className="type-figure text-[1.375rem]">{Math.round(r.avg_plant_ms / 1000)} s</span>),
                  info: "Average time from the end of the buy phase to the plant.",
                },
                {
                  key: "won",
                  header: (
                    <>
                      Attack wins<span className="phone:hidden"> after it</span>
                    </>
                  ),
                  align: "right",
                  sort: (r) => r.post_plant_atk_win_rate,
                  className: "w-[44%] phone:w-auto",
                  cell: (r) => (
                    <span className="flex items-center justify-end gap-4">
                      <RateMeter value={r.post_plant_atk_win_rate} baseline={s.post_plant_atk_win_rate} color={SIDE.attacker} className="h-3 w-full min-w-12 phone:hidden" />
                      <span className="w-16 shrink-0">
                        <RateOf rate={r.post_plant_atk_win_rate} n={r.plants} />
                      </span>
                    </span>
                  ),
                },
              ]}
            />
            <Note>
              All sites together: the attack wins {pct(s.post_plant_atk_win_rate, 1)} of {plural(plants, "plant")}, the white line in each bar.
              {missing > 0 && ` The table leaves out ${plural(missing, "plant")} without a logged position.`}
            </Note>
          </div>
        </div>
      ) : (
        <EmptyState title="No plants with a logged position">Widen the filters in the strip above to see how the sites are played.</EmptyState>
      )}
    </Section>
  );
}

function SiteMap({ outline, sites, located }: { outline: Outline; sites: Detail["sites"]; located: number }) {
  return (
    <div className="bg-card p-[clamp(1rem,2vw,2.25rem)]">
      <MapShape outline={outline} pad={0} label="The outline of the map with a ring on every site. The table next to it has the same numbers." className="h-[clamp(15rem,23vw,23rem)] w-full overflow-visible fill-current text-[#363c46]">
        <SiteRings outline={outline} tone="attack" box={[200, 170]} sites={sites.map((x) => ({ site: x.site, share: x.plants / located, won: x.post_plant_atk_win_rate }))} />
      </MapShape>
    </div>
  );
}

/* ───────────── how rounds end ───────────── */

/** Which side wins the round like this. After an elimination it can be both. */
const WINNER: Record<string, string> = { bombExploded: "won by the attack", bombDefused: "won by the defense", timeExpired: "won by the defense, no plant in time", opponentEliminated: "won by either side" };

function Endings({ s }: { s: Summary }) {
  const ends = Object.entries(s.win_types).sort((a, b) => b[1] - a[1]);
  if (!s.rounds || !ends.length) return null;
  return (
    <Section id="endings" label="How rounds end" title="How rounds end" info="How GRID logged the end of every completed round. Rounds that were voided and replayed are left out." aside={<p>What decided the {plural(s.rounds, "round")} on this map.</p>}>
      <Parts
        parts={ends.map(([type, n]) => ({
          key: type,
          label: winType(type),
          n,
          color: WIN_TYPE_COLOR[type] ?? OTHER,
          sub: `${plural(n, "round")}${WINNER[type] ? `, ${WINNER[type]}` : ""}`,
        }))}
      />
    </Section>
  );
}

/* ───────────── teams, agents, line-ups ───────────── */

function Teams({ d }: { d: Detail }) {
  const { withScope } = useScope();
  const teams = useFilters().data?.teams;
  const circuits = useMemo(() => new Map((teams ?? []).map((t) => [t.id, t.circuit])), [teams]);
  const name = mapName(d.map);
  const href = (id: string) => `/teams/${encodeURIComponent(id)}?map=${encodeURIComponent(d.map)}`;
  return (
    <Section id="teams" label="Teams" title={`Teams on ${name}`} aside={<p>Teams with at least 3 maps here. Open one to see its profile for {name} only. The white line in a bar is 50%, a dashed bar comes from fewer than 20 rounds.</p>}>
      {d.teams.length ? (
        <DataTable
          caption={`Teams on ${name}`}
          rows={d.teams}
          rowKey={(r) => r.team_id}
          rowHref={(r) => withScope(href(r.team_id))}
          defaultSort="maps"
          limit={TEAMS}
          unit="teams"
          columns={[
            { key: "name", header: "Team", sort: (r) => r.name.toLowerCase(), className: "h-14 max-w-60 phone:max-w-44", cell: (r) => <NameCell href={href(r.team_id)} name={r.name} sub={circuitName(circuits.get(r.team_id))} /> },
            {
              key: "maps",
              header: "Won–lost",
              align: "right",
              info: "Maps won and lost. The column sorts by the number of maps played.",
              sort: (r) => r.maps,
              cell: (r) => (
                <span className="flex flex-col items-end gap-1">
                  <b className={cn("type-figure text-[1.375rem]", r.maps < FEW && "text-faint")}>
                    {r.maps_won}–{r.maps - r.maps_won}
                  </b>
                  <span className="text-xs leading-none text-muted-foreground">
                    {plural(r.maps, "map")}
                    {r.maps < FEW && ", few"}
                  </span>
                </span>
              ),
            },
            { key: "wr", header: "Maps won", align: "right", sort: (r) => r.map_win_rate, cell: (r) => <Rate value={r.map_win_rate} digits={0} className={cn("type-figure text-[1.375rem]", r.maps < FEW && "text-faint")} /> },
            { key: "rwr", header: "Rounds won", align: "right", sort: (r) => r.round_win_rate, cell: (r) => <RateOf rate={r.round_win_rate} n={r.rounds_played} /> },
            { key: "atk", header: "Attack", align: "right", className: "pr-1", sort: (r) => r.atk_round_win_rate, cell: (r) => <RateOf rate={r.atk_round_win_rate} n={r.atk_rounds} /> },
            {
              key: "sides",
              header: <span className="sr-only">Attack and defense as bars</span>,
              className: "w-[26%] min-w-44 px-1",
              cell: (r) => <SideBars attack={{ rate: r.atk_round_win_rate, n: r.atk_rounds }} defense={{ rate: r.def_round_win_rate, n: r.def_rounds }} />,
            },
            { key: "def", header: "Defense", className: "pl-1", sort: (r) => r.def_round_win_rate, cell: (r) => <RateOf rate={r.def_round_win_rate} n={r.def_rounds} left /> },
            { key: "pistol", header: "Pistols won", align: "right", sort: (r) => r.pistol_win_rate, cell: (r) => <RateOf rate={r.pistol_win_rate} n={r.pistols_played} />, info: "Pistol rounds: the first round and the first one after the sides change." },
            { key: "plant", header: "Spike planted", align: "right", sort: (r) => r.plant_rate, cell: (r) => <RateOf rate={r.plant_rate} n={r.atk_rounds} />, info: "Share of the team's attack rounds with a spike plant." },
          ]}
        />
      ) : (
        <EmptyState title={`No team played ${name} three times with the current filters`}>Widen the filters in the strip above to compare teams here.</EmptyState>
      )}
    </Section>
  );
}

function Agents({ d, lineups }: { d: Detail; lineups: number }) {
  return (
    <Section
      id="agents"
      label="Agents"
      title="Agent picks"
      info="The share of maps won does not take into account how strong the teams were."
      aside={<p>In how many of the {num(lineups)} line-ups each agent was. Open an agent to see how it uses its abilities here.</p>}
    >
      {d.agents.length ? (
        <AgentColumns
          agents={d.agents.map((a) => ({
            key: a.agent_id,
            name: a.name,
            role: a.role,
            value: a.pick_rate ?? 0,
            figure: a.pick_rate && a.pick_rate < 0.005 ? "<1%" : <Rate value={a.pick_rate} digits={0} />,
            sub: `${plural(a.picks, "pick")}, ${pct(a.win_rate)} won`,
            href: `/utility?agent=${encodeURIComponent(a.agent_id)}&map=${encodeURIComponent(d.map)}`,
          }))}
        />
      ) : (
        <EmptyState title="No agents">The match feed logged no agents for these maps.</EmptyState>
      )}
    </Section>
  );
}

function Lineups({ rows }: { rows: S["Composition"][] }) {
  const agents = useAgents();
  return (
    <Section id="lineups" label="Line-ups" title="Most played line-ups" aside={<p>The five agents of one team, up to 10 line-ups, and how many maps they won.</p>}>
      {rows.length ? (
        <DataTable
          caption="Most played line-ups"
          rows={rows}
          rowKey={(c) => c.composition.join()}
          defaultSort="played"
          columns={[
            {
              key: "agents",
              header: "Agents",
              className: "whitespace-normal",
              cell: (c) => (
                <span className="flex flex-wrap gap-x-4 gap-y-0.5 text-[0.9375rem] leading-snug font-semibold wide:grid wide:grid-cols-5">
                  {[...c.composition]
                    .sort((a, b) => byRole(agents.role(a), agents.role(b)))
                    .map((a) => (
                      <span key={a}>{agents.name(a)}</span>
                    ))}
                </span>
              ),
            },
            { key: "played", header: "Played", align: "right", sort: (c) => c.played, cell: (c) => <span className={cn("type-figure text-[1.375rem]", c.played < FEW && "text-faint")}>{num(c.played)}</span> },
            { key: "won", header: "Won", align: "right", sort: (c) => c.won, cell: (c) => <span className={cn("type-figure text-[1.375rem]", c.played < FEW && "text-faint")}>{num(c.won)}</span> },
            {
              key: "rate",
              header: "Maps won",
              align: "right",
              sort: (c) => c.win_rate,
              cell: (c) => (
                <span className="flex flex-col items-end gap-1">
                  <Rate value={c.win_rate} digits={0} className={cn("type-figure text-[1.375rem]", c.played < FEW && "text-faint")} />
                  {c.played < FEW && <span className="text-xs leading-none text-muted-foreground">few maps</span>}
                </span>
              ),
            },
          ]}
        />
      ) : (
        <EmptyState title="No complete line-up with the current filters" />
      )}
    </Section>
  );
}
