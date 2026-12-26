"use client";

import { useState } from "react";
import { MapSilhouette } from "@/components/charts/map-shape";
import { MapLink, ScopedLink } from "@/components/domain/links";
import { TitleBoard } from "@/components/kit/board";
import { DataTable, type Column } from "@/components/kit/data-table";
import { Rate } from "@/components/kit/figure";
import { InfoTip } from "@/components/kit/info-tip";
import { GapBar, intervalText, RateBar } from "@/components/kit/interval";
import { Note } from "@/components/kit/panel";
import { Section, Sections } from "@/components/kit/sections";
import { Segmented } from "@/components/kit/segmented";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { SeamHead } from "@/components/kit/tally";
import { Desk, PageBody } from "@/components/shell/desk";
import type { S } from "@/lib/api";
import { listOf, mapName, num, pct, plural, winType } from "@/lib/format";
import { useOutlines } from "@/lib/outlines";
import { WIN_TYPES } from "@/lib/palette";
import { useApi, useFilters } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { tip } from "@/lib/tip";
import { cn } from "@/lib/utils";

type MapRow = S["MapSummary"];

/** With fewer maps than this, one more map can still move the rates a lot. */
const SMALL = 10;

const ORDER = {
  games: { label: "Times played", by: (m: MapRow) => m.games },
  attack: { label: "Attack wins", by: (m: MapRow) => m.atk_round_win_rate },
  defense: { label: "Defense wins", by: (m: MapRow) => (m.atk_round_win_rate === null ? null : 1 - m.atk_round_win_rate) },
  plants: { label: "Plant rate", by: (m: MapRow) => m.plant_rate },
} as const;
type Order = keyof typeof ORDER;

/** Small samples come last: a rate from a few maps should not lead the list. */
function sortMaps(maps: MapRow[], order: Order): MapRow[] {
  const value = ORDER[order].by;
  return [...maps].sort((a, b) => Number(a.games < SMALL) - Number(b.games < SMALL) || (value(b) ?? -1) - (value(a) ?? -1));
}

/** The answer gives rates with enough digits to get the exact count back. */
const countOf = (rate: number | null, n: number) => Math.round((rate ?? 0) * n);

export function MapsView() {
  const { params } = useScope();
  const maps = useApi<MapRow[]>("/maps", params);
  return (
    <Sections>
      <TitleBoard title="Maps">
        <p>Which side each map favors, how often the spike goes down and how rounds end. Open a map for its sites, the places of its fights, its teams and its agents.</p>
        <MapStrip />
      </TitleBoard>
      <Desk />
      <PageBody>
        <QueryView
          query={maps}
          loading={<LoadingBlock rows={12} className="mt-10" />}
          isEmpty={(rows) => rows.length === 0}
          empty={
            <EmptyState title="No maps played with the current filters" className="mt-10">
              Widen the filters in the strip above: dates, event, circuit or map.
            </EmptyState>
          }
        >
          {(rows) => (
            <div>
              <Sides rows={rows} />
              <Endings rows={rows} />
            </div>
          )}
        </QueryView>
      </PageBody>
    </Sections>
  );
}

/** Every map of the data as its outline: the short way to one of them. */
function MapStrip() {
  const maps = useFilters().data?.maps ?? [];
  const outlines = useOutlines();
  return (
    <nav aria-label="Open a map" className="no-print -mx-1 flex h-13 items-center phone:hidden">
      {maps.map(({ name }) => (
        <ScopedLink key={name} href={`/maps/${encodeURIComponent(name)}`} data-fly={mapName(name)} aria-label={mapName(name)} {...tip(mapName(name))} className="group grid h-13 min-w-0 flex-1 place-items-center px-1 hover:bg-accent">
          {outlines.size > 0 && !outlines.has(name) ? (
            <span className="max-w-full truncate text-xs tracking-tight text-muted-foreground group-hover:text-foreground">{mapName(name)}</span>
          ) : (
            <MapSilhouette map={name} className="h-9 w-full text-hollow group-hover:text-foreground" />
          )}
        </ScopedLink>
      ))}
    </nav>
  );
}

/* ───────────── attack or defense ───────────── */

function Sides({ rows }: { rows: MapRow[] }) {
  const [order, setOrder] = useState<Order>("games");
  const maps = sortMaps(rows, order);
  const games = rows.reduce((n, m) => n + m.games, 0);
  const favoring = (side: MapRow["favors"]) => sortMaps(rows, "attack").flatMap((m) => (m.favors === side ? [mapName(m.map)] : []));
  const attack = favoring("attack");
  const defense = favoring("defense").reverse();
  // One scale for all rows, wide enough for the intervals that say something.
  const known = rows.filter((m) => m.games >= SMALL);
  const furthest = Math.max(0.05, ...(known.length ? known : rows).flatMap((m) => (m.atk_low === null || m.atk_high === null ? [] : [0.5 - m.atk_low, m.atk_high - 0.5])));
  const reach = Math.min(0.5, Math.ceil(furthest * 50) / 50);
  return (
    <Section
      id="sides"
      label="Attack or defense"
      title={rows.length > 1 ? "Which side each map favors" : "Which side the map favors"}
      aside={
        <>
          <p>
            {attack.length > 0 && (
              <>
                The attack clearly wins more rounds on <b className="font-semibold text-foreground">{listOf(attack)}</b>
                {defense.length > 0 ? ", " : ". "}
              </>
            )}
            {defense.length > 0 && (
              <>
                {attack.length > 0 ? "the" : "The"} defense {attack.length > 0 ? "" : "clearly wins more rounds "}on <b className="font-semibold text-foreground">{listOf(defense)}</b>.{" "}
              </>
            )}
            {attack.length + defense.length === 0 ? "No map clearly favors one side with the current filters." : attack.length + defense.length < rows.length && "Every other map is too close to 50% to say."}
          </p>
          {rows.length > 1 && <Segmented label="Order of the maps" value={order} onChange={setOrder} className="no-print mt-1" options={(Object.keys(ORDER) as Order[]).map((k) => [k, ORDER[k].label, k === "attack" || k === "defense" ? k : undefined] as const)} />}
        </>
      }
    >
      <div className="team-maps">
        <div className="team-map team-map-head">
          <span>Map</span>
          <span>Rounds</span>
          <SeamHead left="Attack wins more" right="Defense wins more" tones={["attack", "defense"]} />
          <span>
            <span className="text-right">Attack wins pistols</span>
            <InfoTip label="What pistol rounds are">Pistol rounds: the first round and the first one after the sides change, so two on each map played.</InfoTip>
          </span>
          <span>
            <span className="text-right">Spike planted</span>
            <InfoTip label="What this counts">Share of all rounds with a spike plant.</InfoTip>
          </span>
          <span>
            <span className="text-right">Attack wins after plant</span>
            <InfoTip label="What this counts">Share of the rounds with a spike plant that the attacking side won.</InfoTip>
          </span>
        </div>
        <ul>
          {maps.map((m) => (
            <SideRow key={m.map} m={m} reach={reach} />
          ))}
        </ul>
        <div className="team-map team-map-axis" aria-hidden>
          <span>
            <span>{pct(0.5 + reach)}</span>
            <span>50%</span>
            <span>{pct(0.5 + reach)}</span>
          </span>
        </div>
      </div>
      <Note>
        {plural(rows.length, "map")}, played {games === 1 ? "once" : `${num(games)} times in all`}. Each box is the 90% interval of the side that wins more rounds, with a mark at the measured rate. A filled box stays clear of 50%, a hollow one does not.
        {rows.some((m) => m.games < SMALL) && ` Gray numbers come from fewer than ${SMALL} maps.`}
      </Note>
    </Section>
  );
}

function SideRow({ m, reach }: { m: MapRow; reach: number }) {
  const small = m.games < SMALL;
  const rate = m.atk_round_win_rate;
  const won = countOf(rate, m.rounds);
  const plants = countOf(m.plant_rate, m.rounds);
  const cell = (value: number | null, sub: string, label?: string) => (
    <span className="team-map-rate" data-phone={label}>
      <Rate value={value} className={cn("type-figure text-[1.375rem]", small ? "text-faint" : "text-foreground")} />
      <span>{sub}</span>
    </span>
  );
  const verdict = m.favors ? `The ${m.favors} clearly wins more rounds.` : "Too close to 50% to name a side.";
  return (
    <li className="team-map relative">
      <MapSilhouette map={m.map} className="team-map-shape" />
      <span className="team-map-name">
        <span className="min-w-0">
          <MapLink map={m.map} className="type-wide block truncate text-lg leading-tight after:absolute after:inset-0" />
          <span className="block text-xs leading-snug text-muted-foreground">
            {plural(m.games, "map")}, {plural(m.rounds, "round")}
            {small && <span className="block">small sample</span>}
          </span>
        </span>
      </span>
      <span className="team-map-record">
        <b className={cn("type-figure text-2xl", small ? "text-faint" : "text-foreground")}>{num(m.avg_rounds_per_game, 1)}</b>
        <span>
          <span className="wide:hidden">rounds </span>per map
        </span>
      </span>
      {cell(rate, `${num(won)} won`)}
      <span className="team-map-bars relative z-10">
        {rate !== null && m.atk_low !== null && m.atk_high !== null && (
          <GapBar
            diff={0.5 - rate}
            low={0.5 - m.atk_high}
            high={0.5 - m.atk_low}
            tone={m.favors ?? "plain"}
            lit={m.favors !== null}
            reach={reach}
            label={`${mapName(m.map)}: the attack wins ${pct(rate, 1)} of the rounds, 90% interval ${intervalText(m.atk_low, m.atk_high)}. ${verdict}`}
          />
        )}
      </span>
      {cell(rate === null ? null : 1 - rate, `${num(m.rounds - won)} won`)}
      {cell(m.pistol_atk_win_rate, "2 per map", "Attack, pistols")}
      {cell(m.plant_rate, `${num(plants)} rounds`, "Planted")}
      {cell(m.post_plant_atk_win_rate, `of ${num(plants)}`, "Attack after it")}
    </li>
  );
}

/* ───────────── how rounds end ───────────── */

/** Who wins the round with it. After an elimination it can be both. */
const WINNER: Record<string, string> = { bombExploded: "The attack wins the round.", bombDefused: "The defense wins the round.", timeExpired: "The defense wins the round: the spike was not planted in time.", opponentEliminated: "All five players of one team are dead. Either side can win like this." };

function Endings({ rows }: { rows: MapRow[] }) {
  const { withScope } = useScope();
  const types = [...new Set<string>([...WIN_TYPES, ...rows.flatMap((m) => Object.keys(m.win_types))])];
  const share = (m: MapRow, type: string) => (m.rounds ? (m.win_types[type] ?? 0) / m.rounds : 0);
  const longest = Math.max(1e-9, ...rows.flatMap((m) => types.map((t) => share(m, t))));
  // The map where each ending happens most often, without the ones that were hardly played.
  const known = rows.filter((m) => m.games >= SMALL);
  const top = new Map(types.map((t) => [t, known.length > 1 ? [...known].sort((a, b) => share(b, t) - share(a, t))[0].map : undefined]));
  const columns: Column<MapRow>[] = [
    { key: "map", header: "Map", sort: (m) => m.map, cell: (m) => <MapLink map={m.map} /> },
    { key: "rounds", header: "Rounds", align: "right", sort: (m) => m.rounds, cell: (m) => num(m.rounds) },
    ...types.map(
      (t): Column<MapRow> => ({
        key: t,
        header: winType(t),
        info: WINNER[t],
        sort: (m) => share(m, t),
        className: "wide:w-[19%] pl-6",
        headerClassName: "pl-6",
        cell: (m) => (
          <span className="grid grid-cols-[3.25rem_minmax(2.5rem,1fr)_3rem] items-center gap-2.5">
            <Rate value={share(m, t)} className={cn("type-figure text-lg", m.games < SMALL ? "text-faint" : "text-foreground")} />
            <RateBar rate={share(m, t) || null} domain={[0, longest]} lit={top.get(t) === m.map} few={m.games < SMALL} className="h-2.5 min-w-0 bg-transparent" />
            <span className="tabular text-right text-xs text-muted-foreground">{num(m.win_types[t] ?? 0)}</span>
          </span>
        ),
      }),
    ),
  ];
  return (
    <Section
      id="endings"
      label="How rounds end"
      title="How rounds end"
      info="How GRID logged the end of every completed round. Rounds that were voided and replayed are left out."
      aside={<p>What decided the rounds on each map: the share, and the number of rounds.{known.length > 1 && " The light bar in a column is the map where it happens most often."}</p>}
    >
      <DataTable dense caption="How rounds end on every map with the current filters" rows={rows} rowKey={(m) => m.map} rowHref={(m) => withScope(`/maps/${encodeURIComponent(m.map)}`)} defaultSort="rounds" columns={columns} />
    </Section>
  );
}
