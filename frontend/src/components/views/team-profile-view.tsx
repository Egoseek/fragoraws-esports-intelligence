"use client";

import { ListFilter } from "lucide-react";
import { useState } from "react";
import { MapShape, MapSilhouette } from "@/components/charts/map-shape";
import { AgentColumns } from "@/components/domain/agent-columns";
import { MapLink, MoreLink, NameCell, ScopedLink } from "@/components/domain/links";
import { DataNote, MatchList, MatchRow } from "@/components/domain/match-row";
import { SiteRings } from "@/components/domain/site-rings";
import { PhoneActions, TeamBoard, teamActions } from "@/components/domain/team-board";
import { StrengthFlag } from "@/components/kit/badges";
import { TitleBoard } from "@/components/kit/board";
import { DataTable } from "@/components/kit/data-table";
import { Count, Rate } from "@/components/kit/figure";
import { InfoTip } from "@/components/kit/info-tip";
import { intervalText } from "@/components/kit/interval";
import { Note } from "@/components/kit/panel";
import { Point, Points } from "@/components/kit/points";
import { Section, Sections } from "@/components/kit/sections";
import { Segmented } from "@/components/kit/segmented";
import { SideBars } from "@/components/kit/side-bars";
import { signedPoints, Spread } from "@/components/kit/spread";
import { EmptyState, ErrorState, LoadingBlock, QueryView } from "@/components/kit/states";
import { SeamHead, Tally, type SeamTone } from "@/components/kit/tally";
import { Desk, PageBody } from "@/components/shell/desk";
import { Button } from "@/components/ui/button";
import { useAddress } from "@/lib/address";
import { byRole, useAgents } from "@/lib/agents";
import type { S } from "@/lib/api";
import { buyType, date, mapName, num, pct, plural, winType } from "@/lib/format";
import { METRIC_DEF, METRIC_LABEL, ROUND_METRICS, STRENGTH_METHOD } from "@/lib/metrics";
import { useOutlines } from "@/lib/outlines";
import { usePageTitle } from "@/lib/page-title";
import { WIN_TYPES } from "@/lib/palette";
import { failedRounds, roundsHref } from "@/lib/prep";
import { useApi, useFilters, useOurs } from "@/lib/queries";
import { SCOPE_KEYS, useScope } from "@/lib/scope";
import { siteNote } from "@/lib/sites";
import { averageName, circuitName } from "@/lib/teams";
import { tip } from "@/lib/tip";
import { cn } from "@/lib/utils";

type Profile = S["TeamProfile"];
type Team = S["TeamInfo"];
type Tone = "us" | "them";

/** With fewer rounds than this the API gives no verdict on a rate. */
const MIN_ROUNDS = 20;
const FEW_MAPS = 5;
const TOP_LINEUPS = 3;
const MAIN_AGENTS = 4;

export function TeamProfileView() {
  const id = useAddress("teamId");
  const { params } = useScope();
  const filters = useFilters();
  const query = useApi<Profile>(`/teams/${encodeURIComponent(id)}`, params);
  // After a change of the team, the query still holds the last one for a moment.
  const d = query.data?.team.id === id ? query.data : undefined;
  const team = d?.team ?? filters.data?.teams.find((t) => t.id === id);
  const tone: Tone = useOurs().has(id) ? "us" : "them";
  usePageTitle(team?.name);

  if (query.error && !team)
    return (
      <Sections>
        <TitleBoard title="Team profile" />
        <Desk />
        <PageBody className="pt-10">
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        </PageBody>
      </Sections>
    );
  return (
    <Sections>
      <TeamBoard team={team ?? { id, name: "" }} d={d} />
      <Desk />
      <PageBody>
        <PhoneActions actions={teamActions(id, tone === "us")} />
        <QueryView query={query} loading={<LoadingBlock rows={14} className="mt-10" />} className={query.data ? undefined : "mt-10"}>
          {(p) => <TeamProfile d={p} tone={tone} />}
        </QueryView>
      </PageBody>
    </Sections>
  );
}

function TeamProfile({ d, tone }: { d: Profile; tone: Tone }) {
  const average = averageName(d.baseline_circuit);
  if (d.summary.maps === 0) return <NoGames team={d.team} />;
  return (
    <>
      {d.summary.maps < FEW_MAPS && (
        <DataNote warn className="mt-7">
          Small sample: only {plural(d.summary.maps, "map")} with the current filters. Take the rates on this page as a first impression.
        </DataNote>
      )}
      <Strengths d={d} tone={tone} average={average} />
      <Metrics d={d} tone={tone} average={average} />
      <Maps d={d} />
      <PlantSites d={d} />
      <Economy economy={d.economy} tone={tone} />
      <Endings ends={d.win_types} tone={tone} />
      <Compositions d={d} />
      <Agents d={d} />
      <Roster d={d} />
      <Latest d={d} />
    </>
  );
}

function NoGames({ team }: { team: Team }) {
  const { scope, setParams } = useScope();
  const otherCircuit = scope.circuit !== "all" && team.circuit !== null && scope.circuit !== team.circuit;
  return (
    <EmptyState title={`No games of ${team.name} with the current filters`} className="mt-10">
      <p>
        {otherCircuit
          ? `${team.name} plays in ${circuitName(team.circuit)}, but the filters show only ${circuitName(scope.circuit)}.`
          : `The data has matches of this team from ${date(team.first_seen)} to ${date(team.last_seen)}. Widen the dates, the event or the map in the filters.`}
      </p>
      <Button variant="outline" size="sm" className="mt-3" onClick={() => setParams(Object.fromEntries(SCOPE_KEYS.map((k) => [k, null])))}>
        Remove all filters
      </Button>
    </EmptyState>
  );
}

/* ───────────── against the average ───────────── */

/** The first section. After the note about a small sample it needs its own distance. */
function Strengths({ d, tone, average }: { d: Profile; tone: Tone; average: string }) {
  const test = useApi<S["ReliabilityOut"]>("/reliability", undefined, { staleTime: 60 * 60_000 }).data?.teams.backtest;
  const flags = d.strengths_weaknesses;
  const rest = Object.keys(d.round_metrics).length - flags.length;
  const team = d.team;
  return (
    <Section
      id="strengths"
      label="Strengths"
      title="Strengths and weaknesses"
      className={d.summary.maps < FEW_MAPS ? "mt-8" : undefined}
      info={
        <>
          {STRENGTH_METHOD} With {ROUND_METRICS.length} metrics, about one flag per team can appear by chance.
          {test?.flagged.rate ? ` Tested on this data: ${pct(test.flagged.rate)} of ${num(test.flagged.n)} flags from the first half of a team's matches pointed the same way in the second half.` : ""}
        </>
      }
      aside={<p>Round metrics that are clearly different from the {average}, the largest gap first. The reasons are for you to check on video.</p>}
    >
      {flags.length > 0 ? (
        <>
          <Points plan={<span className="font-semibold">What it counts, and what to watch</span>}>
            {flags.map((f, i) => {
              const m = d.round_metrics[f.metric];
              const base = d.baseline_metrics[f.metric];
              const lost = m.n - m.successes;
              return (
                <Point
                  key={f.metric}
                  n={i + 1}
                  flag={<StrengthFlag good={f.verdict === "strength"} />}
                  title={METRIC_LABEL[f.metric] ?? f.label}
                  left={{ tone, rate: f.rate, average: f.baseline, lit: true, lines: [`${num(m.successes)} of ${num(m.n)} rounds`, <>90% interval <span className="whitespace-nowrap">{intervalText(m.low, m.high)}</span></>] }}
                  right={{ tone: "average", rate: f.baseline, lines: [average, base && `${num(base.successes)} of ${num(base.n)} rounds`] }}
                  idea={false}
                  plan={METRIC_DEF[f.metric]}
                  follow={lost > 0 ? { href: roundsHref(team.id, f.metric, "failure"), label: `Watch: ${failedRounds(f.metric, lost, team.name)}`, watch: true } : { href: roundsHref(team.id, f.metric), label: `See the ${plural(m.n, "round")}` }}
                >
                  {signedPoints(f.delta)} points against the {average}.
                </Point>
              );
            })}
          </Points>
          {rest > 0 && (
            <p className="mt-4 text-sm text-muted-foreground">
              {rest === 1 ? "The other round metric is" : `The other ${rest} round metrics are`} not clearly different from the {average}. That is not a weakness.
            </p>
          )}
        </>
      ) : (
        <EmptyState title={`Nothing is clearly different from the ${average}`}>
          In {plural(d.summary.rounds_played, "round")}, no round metric lies clearly above or below it. That is not a weakness. With more rounds, smaller gaps would show.
        </EmptyState>
      )}
    </Section>
  );
}

function Metrics({ d, tone, average }: { d: Profile; tone: Tone; average: string }) {
  const flags = new Map(d.strengths_weaknesses.map((f) => [f.metric, f.verdict]));
  return (
    <Section
      id="metrics"
      label="Metrics"
      title="Every round metric"
      info={STRENGTH_METHOD}
      aside={
        <p>
          Each box is a 90% interval, and the white line is the {average} with the same filters. A box that touches the line stays hollow: that difference is not clear. Each count opens its rounds.
        </p>
      }
    >
      <Spread
        name={d.team.name}
        average={average}
        tone={tone}
        rows={ROUND_METRICS.filter((m) => d.round_metrics[m.key]).map(({ key, label, def }) => {
          const m = d.round_metrics[key];
          const base = d.baseline_metrics[key]?.rate ?? null;
          const verdict = flags.get(key);
          return {
            key,
            label,
            info: def,
            rate: m.rate,
            low: m.low,
            high: m.high,
            average: base,
            count: m.n ? <Count hits={m.successes} n={m.n} href={roundsHref(d.team.id, key)} title={`Open the rounds behind “${label}”`} /> : "no rounds",
            lit: !!verdict,
            verdict: verdict ? <StrengthFlag good={verdict === "strength"} /> : m.n < MIN_ROUNDS ? <span className="text-faint">Too few rounds</span> : undefined,
            tip: `${label}: ${pct(m.rate, 1)}. 90% interval ${intervalText(m.low, m.high)}. ${average}: ${pct(base, 1)}.`,
          };
        })}
      />
    </Section>
  );
}

/* ───────────── maps ───────────── */

type MapStats = S["MapTeamStats"];

const ORDER = {
  maps: { label: "Most played", by: (m: MapStats) => m.maps },
  rounds: { label: "Rounds won", by: (m: MapStats) => m.round_win_rate },
  attack: { label: "Attack", by: (m: MapStats) => m.atk_round_win_rate },
  defense: { label: "Defense", by: (m: MapStats) => m.def_round_win_rate },
} as const;
type Order = keyof typeof ORDER;

function Maps({ d }: { d: Profile }) {
  const [order, setOrder] = useState<Order>("maps");
  const by = ORDER[order].by;
  const maps = [...d.maps].sort((a, b) => (by(b) ?? -1) - (by(a) ?? -1) || b.maps - a.maps);
  return (
    <Section
      id="maps"
      label="Maps"
      title="Map performance"
      aside={
        <>
          <p>Maps won and lost, and the share of rounds won on attack, on defense and in all. The white lines are 50%.</p>
          {d.maps.length > 1 && (
            <Segmented label="Order of the maps" value={order} onChange={setOrder} className="no-print mt-1" options={(Object.keys(ORDER) as Order[]).map((k) => [k, ORDER[k].label, k === "attack" || k === "defense" ? k : undefined] as const)} />
          )}
        </>
      }
    >
      <div className="team-maps">
        <div className="team-map team-map-head">
          <span>Map</span>
          <span>Won–lost</span>
          <SeamHead left="Attack" right="Defense" tones={["attack", "defense"]} />
          <span>All rounds</span>
          <span>
            Pistol <InfoTip label="What pistol rounds are">{METRIC_DEF.pistol_win}</InfoTip>
          </span>
          <span>
            Plant rate <InfoTip label="What the plant rate is">{METRIC_DEF.plant_rate}</InfoTip>
          </span>
        </div>
        <ul>
          {maps.map((m) => (
            <MapRow key={m.map} m={m} team={d.team.id} filter={d.maps.length > 1} />
          ))}
        </ul>
      </div>
      <Note>
        The number under each rate counts its rounds and opens the list. Gray rates and dashed bars come from fewer than {MIN_ROUNDS} rounds.
        {d.maps.some((m) => !m.in_rotation) && " A date under a map means that the circuit no longer played it in the last 45 days of the data."}
      </Note>
    </Section>
  );
}

function MapRow({ m, team, filter }: { m: MapStats; team: string; filter: boolean }) {
  const name = mapName(m.map);
  const rate = (metric: string, value: number | null, n: number, label?: string) => (
    <span className="team-map-rate" data-phone={label}>
      <Rate value={value} className={cn("type-figure text-[1.375rem]", n < MIN_ROUNDS ? "text-faint" : "text-foreground")} />
      <Count n={n} href={`${roundsHref(team, metric)}&map=${encodeURIComponent(m.map)}`} title={`Open these rounds: ${METRIC_LABEL[metric]} on ${name}`} />
    </span>
  );
  return (
    <li className="team-map">
      <MapSilhouette map={m.map} className="team-map-shape" />
      <span className="team-map-name">
        <span className="min-w-0">
          <MapLink map={m.map} className="type-wide block truncate text-lg leading-tight" />
          <span className="block text-xs leading-snug text-muted-foreground">
            {m.in_rotation ? (
              plural(m.maps, "map")
            ) : (
              <>
                <span className="min-[1000px]:max-[1279px]:hidden">last played </span>
                {date(m.last_played)}
              </>
            )}
          </span>
        </span>
        {filter && (
          <ScopedLink
            href={`/teams/${encodeURIComponent(team)}?map=${encodeURIComponent(m.map)}`}
            aria-label={`Only ${name}: all numbers of this page`}
            {...tip(`Only ${name}: all numbers of this page`)}
            className="no-print grid size-8 shrink-0 place-items-center text-faint hover:bg-accent hover:text-foreground"
          >
            <ListFilter className="size-4" aria-hidden />
          </ScopedLink>
        )}
      </span>
      <span className="team-map-record">
        <b className="type-figure text-2xl text-foreground">
          {m.maps_won}–{m.maps - m.maps_won}
        </b>
        <span>{pct(m.map_win_rate)}</span>
      </span>
      {rate("atk_round_win", m.atk_round_win_rate, m.atk_rounds)}
      <SideBars attack={{ rate: m.atk_round_win_rate, n: m.atk_rounds }} defense={{ rate: m.def_round_win_rate, n: m.def_rounds }} min={MIN_ROUNDS} className="team-map-bars" />
      {rate("def_round_win", m.def_round_win_rate, m.def_rounds)}
      {rate("round_win", m.round_win_rate, m.rounds_played, "All rounds")}
      {rate("pistol_win", m.pistol_win_rate, m.pistols_played, "Pistol")}
      {rate("plant_rate", m.plant_rate, m.atk_rounds, "Plant rate")}
    </li>
  );
}

/* ───────────── plant sites ───────────── */

const SITE_TEXT = {
  attack: { say: "Where this team plants, and how often it then wins the round.", won: "rounds won after the plant", none: "This team has no plant with a logged site in the current filters." },
  defense: { say: "Where opponents plant, and how often this team wins the retake.", won: "retakes won", none: "Opponents have no plant with a logged site in the current filters." },
};

function PlantSites({ d }: { d: Profile }) {
  const [side, setSide] = useState<"attack" | "defense">("attack");
  const outlines = useOutlines();
  const text = SITE_TEXT[side];
  const sites = d.sites[side];
  const maps = d.maps.map((m) => ({ map: m.map, sites: sites.filter((s) => s.map === m.map) })).filter((m) => m.sites.length > 0);
  const plants = side === "attack" ? d.round_metrics.plant_rate.successes : d.round_metrics.retake_win.n;
  const unknown = plants - sites.reduce((n, s) => n + s.n, 0);
  return (
    <Section
      id="sites"
      label="Sites"
      title="Plant sites"
      info={siteNote(sites.every((s) => /^[A-C]$/.test(s.site)) ? "callout" : "positional")}
      aside={
        <>
          <p>
            {text.say} The size of a ring is the number of plants, its solid part the {text.won}.
          </p>
          <Segmented
            label="Side"
            value={side}
            onChange={setSide}
            className="no-print mt-1"
            options={[
              ["attack", "On attack", "attack"],
              ["defense", "On defense", "defense"],
            ]}
          />
        </>
      }
    >
      {maps.length ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15.5rem),1fr))] gap-[3px]">
          {maps.map((m) => (
            <MapSites key={m.map} map={m.map} sites={m.sites} side={side} outline={outlines.get(m.map)} />
          ))}
        </ul>
      ) : (
        <EmptyState title="No plant sites">{text.none}</EmptyState>
      )}
      <Note>
        Few plants per site: use this to choose what to watch, not as proof.{unknown > 0 && ` ${plural(unknown, "plant")} without a logged site ${unknown === 1 ? "is" : "are"} left out.`}
      </Note>
    </Section>
  );
}

function MapSites({ map, sites, side, outline }: { map: string; sites: S["SiteBreakdown"][]; side: "attack" | "defense"; outline: ReturnType<typeof useOutlines> extends Map<string, infer O> ? O | undefined : never }) {
  const total = sites.reduce((n, s) => n + s.n, 0);
  return (
    <li className="avoid-break flex flex-col bg-card px-4 pt-3.5 pb-4 phone:grid phone:grid-cols-[8rem_minmax(0,1fr)] phone:gap-x-4 phone:only:grid-cols-1">
      <h3 className="flex items-baseline justify-between gap-3 phone:col-span-2">
        <MapLink map={map} className="type-wide text-lg leading-tight" />
        <span className="text-xs text-muted-foreground">{plural(total, "plant")}</span>
      </h3>
      {outline && (
        <MapShape outline={outline} className="my-3 h-42 w-full overflow-visible fill-current text-[#363c46] phone:my-2 phone:h-30">
          <SiteRings outline={outline} tone={side} sites={sites.map((s) => ({ site: s.site, share: s.n / total, won: s.rate }))} />
        </MapShape>
      )}
      <ul className="tabular mt-auto grid gap-1.5 pt-1 text-sm phone:my-auto phone:nth-2:col-span-2 phone:text-xs">
        {sites.map((s) => (
          <li key={s.site} className="grid grid-cols-[1.25rem_3.25rem_minmax(0,1fr)] items-baseline gap-x-2">
            <b className="type-wide text-[0.9375rem]">
              <span className="sr-only">Site </span>
              {s.site}
            </b>
            <Rate value={s.n / total} digits={0} className="type-figure text-xl" />
            <span className="text-right text-muted-foreground">
              won {num(s.won)} of {num(s.n)} ({pct(s.rate)})
            </span>
          </li>
        ))}
      </ul>
    </li>
  );
}

/* ───────────── economy and endings ───────────── */

const BUY_ORDER = ["pistol", "eco", "semi-eco", "semi-buy", "full-buy"];

function Economy({ economy, tone }: { economy: S["Breakdown"][]; tone: Tone }) {
  const rank = (e: S["Breakdown"]) => BUY_ORDER.indexOf(String(e.buy));
  return (
    <Section
      id="economy"
      label="Economy"
      title="Economy"
      info="Eco is a loadout below 5,000 credits for the whole team, semi-eco below 10,000, semi-buy below 20,000, full buy from 20,000. Pistol is the first round of the map and the first one after the sides change."
      aside={<p>Rounds won and lost by the team&apos;s own buy. Buy types come from the value of the whole team&apos;s loadout at the end of the buy phase. The data has no purchase events, so this is an approximation.</p>}
    >
      <Tally
        left="Rounds won"
        right="Rounds lost"
        tones={[tone, "plain"]}
        rows={[...economy]
          .sort((a, b) => rank(a) - rank(b))
          .map((e) => ({ key: String(e.buy), label: buyType(String(e.buy)), figure: <Rate value={e.rate} />, left: e.won, right: e.n - e.won, note: plural(e.n, "round") }))}
      />
    </Section>
  );
}

function Endings({ ends, tone }: { ends: S["WinTypes"]; tone: Tone }) {
  // The same order on both sides, so that they can be compared line by line.
  const types = [...new Set<string>([...WIN_TYPES, ...[...ends.won, ...ends.lost].map((w) => String(w.win_type))])];
  const total = (k: "won" | "lost") => ends[k].reduce((n, w) => n + w.n, 0);
  const [won, lost] = [total("won"), total("lost")];
  const share = (n: number, all: number) => (
    <>
      {num(n)} <span className="font-normal text-muted-foreground">{pct(all ? n / all : null)}</span>
    </>
  );
  const tones: [SeamTone, SeamTone] = [tone, "plain"];
  return (
    <Section
      id="endings"
      label="Endings"
      title="How rounds end"
      info="In rounds won, this team did it: it eliminated the opponents, its spike detonated, or it defused. In rounds lost, the opponent did. Time expired means that the attackers did not plant in time, so the defense won."
      aside={<p>How often each ending appears among the rounds won and the rounds lost.</p>}
    >
      <Tally
        left={`${plural(won, "round")} won`}
        right={`${plural(lost, "round")} lost`}
        tones={tones}
        rows={types.map((type) => {
          const n = (k: "won" | "lost") => ends[k].find((w) => w.win_type === type)?.n ?? 0;
          return { key: type, label: winType(type), left: n("won"), right: n("lost"), leftText: share(n("won"), won), rightText: share(n("lost"), lost), note: plural(n("won") + n("lost"), "round") };
        })}
      />
    </Section>
  );
}

/* ───────────── line-ups, agents, players ───────────── */

function Compositions({ d }: { d: Profile }) {
  // The maps already come most played first.
  const maps = d.maps.map((m) => ({ map: m.map, played: m.maps, lineups: d.compositions.filter((c) => c.map === m.map) })).filter((m) => m.lineups.length > 0);
  return (
    <Section
      id="compositions"
      label="Line-ups"
      title="Compositions"
      aside={<p>The most played five agents per map, starting with the map that this team plays most. Below the first line, the agents that changed stand in white.</p>}
    >
      {maps.length ? (
        <ul className="halves items-start gap-y-9 print:gap-y-6">
          {maps.map((m) => (
            <MapLineups key={m.map} {...m} />
          ))}
        </ul>
      ) : (
        <EmptyState title="No line-ups">The match feed logged no agents for these maps.</EmptyState>
      )}
    </Section>
  );
}

/** The agents of a line-up in the order of the usual one: a new agent stands where the one of its role was. */
function alike(usual: string[], composition: string[], role: (id: string) => string | null): string[] {
  const fresh = composition.filter((a) => !usual.includes(a));
  const take = (fits: (a: string) => boolean) => {
    const at = fresh.findIndex(fits);
    return at < 0 ? undefined : fresh.splice(at, 1)[0];
  };
  const places = usual.map((a) => (composition.includes(a) ? a : take((b) => role(b) === role(a))));
  return [...places.map((a) => a ?? take(() => true)), ...fresh].filter((a) => a !== undefined);
}

function MapLineups({ map, played, lineups }: { map: string; played: number; lineups: S["Composition"][] }) {
  const agents = useAgents();
  const [open, setOpen] = useState(false);
  const usual = [...lineups[0].composition].sort((a, b) => byRole(agents.role(a), agents.role(b)));
  const hidden = lineups.length - TOP_LINEUPS;
  return (
    <li className="min-w-0">
      <h3 className="flex items-center gap-3.5 border-b border-line pb-2">
        <MapSilhouette map={map} className="h-9 w-11 shrink-0" />
        <MapLink map={map} className="type-wide text-lg leading-tight" />
        <span className="ml-auto text-right text-xs text-muted-foreground">
          {plural(played, "map")}, {plural(lineups.length, "line-up")}
        </span>
      </h3>
      <ul>
        {(open ? lineups : lineups.slice(0, TOP_LINEUPS)).map((c, i) => (
          <li key={c.composition.join()} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-5 border-b border-border py-2.5 text-sm">
            <span className="flex flex-wrap gap-x-3.5 gap-y-0.5 leading-snug min-[1200px]:grid min-[1200px]:grid-cols-5">
              {alike(usual, c.composition, agents.role).map((a) => (
                <span key={a} className={cn(i > 0 && usual.includes(a) ? "text-muted-foreground" : "font-semibold")}>
                  {agents.name(a)}
                </span>
              ))}
            </span>
            <span className="tabular text-right leading-snug text-muted-foreground">
              <span className="block whitespace-nowrap">
                <b className="font-semibold text-foreground">{num(c.played)} played</b>, {num(c.won)} won
              </span>
              <span className="block text-xs whitespace-nowrap">last {date(c.last_played)}</span>
            </span>
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="no-print mt-1.5 min-h-7 text-sm font-semibold underline-offset-3 hover:underline">
          {open ? "Show fewer" : `${plural(hidden, "more line-up")}`}
          <span className="sr-only"> on {mapName(map)}</span>
        </button>
      )}
    </li>
  );
}

function Agents({ d }: { d: Profile }) {
  return (
    <Section
      id="agents"
      label="Agents"
      title="Agent pool"
      aside={<p>On how many maps the team played each agent, and how many of them it won. Open an agent to see how this team uses its abilities.</p>}
    >
      {d.agents.length ? (
        <AgentColumns
          agents={d.agents.map((a) => ({
            key: a.agent_id,
            name: a.name,
            role: a.role,
            value: a.picks,
            figure: num(a.picks),
            sub: `${num(a.wins)} of ${plural(a.picks, "map")} won`,
            href: `/utility?team=${encodeURIComponent(d.team.id)}&agent=${encodeURIComponent(a.agent_id)}`,
          }))}
        />
      ) : (
        <EmptyState title="No agents">The match feed logged no agents for these maps.</EmptyState>
      )}
    </Section>
  );
}

function Roster({ d }: { d: Profile }) {
  const { withScope } = useScope();
  const agents = useAgents();
  const recent = d.roster_recent_maps;
  // Players of the latest maps first, then by rounds played.
  const rows = [...d.roster].sort((a, b) => Number(b.recent_maps > 0) - Number(a.recent_maps > 0) || b.rounds - a.rounds);
  const href = (r: S["RosterPlayer"]) => `/players/${encodeURIComponent(r.player_id)}`;
  return (
    <Section
      id="players"
      label="Players"
      title="Roster"
      aside={<p>Current players first. All numbers are for this team and the current filters. Who is current and the last map do not depend on the map and event filters.</p>}
    >
      <DataTable
        caption={`Players of ${d.team.name}`}
        rows={rows}
        rowKey={(r) => r.player_id}
        rowHref={(r) => withScope(href(r))}
        columns={[
          {
            key: "name",
            header: "Player",
            sort: (r) => r.name.toLowerCase(),
            className: "h-14",
            cell: (r) => <NameCell href={href(r)} name={r.name} sub={r.recent_maps === 0 ? (recent === 1 ? "Not in the last map" : `Not in the last ${recent} maps`) : undefined} />,
          },
          {
            key: "agents",
            header: "Main agents",
            info: "The agents this player used for this team, most played first.",
            className: "text-muted-foreground",
            cell: (r) => {
              const names = (r.agents ?? []).map(agents.name);
              return (
                <span {...(names.length > MAIN_AGENTS ? tip(names.join(", ")) : {})}>
                  {names.slice(0, MAIN_AGENTS).join(", ") || "–"}
                  {names.length > MAIN_AGENTS && ` +${names.length - MAIN_AGENTS}`}
                </span>
              );
            },
          },
          { key: "last", header: "Last map", align: "right", className: "text-muted-foreground", sort: (r) => r.last_played, cell: (r) => date(r.last_played) },
          { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => num(r.rounds) },
          { key: "adr", header: "ADR", align: "right", info: "Average damage per round.", sort: (r) => r.adr, cell: (r) => <span className="type-figure text-[1.75rem]">{num(r.adr, 1)}</span> },
          { key: "kd", header: "K/D", align: "right", info: "Kills per death.", sort: (r) => r.kd, cell: (r) => num(r.kd, 2) },
          { key: "kast", header: "KAST", align: "right", info: "Share of rounds with a kill, assist, survival, or a death traded within 5 seconds.", sort: (r) => r.kast, cell: (r) => pct(r.kast) },
          { key: "fkpr", header: "FK/R", align: "right", info: "First kills per round.", sort: (r) => r.fkpr, cell: (r) => num(r.fkpr, 2) },
          { key: "fdpr", header: "FD/R", align: "right", info: "First deaths per round.", sort: (r) => r.fdpr, cell: (r) => num(r.fdpr, 2) },
          { key: "op", header: "Operator rounds", align: "right", info: "Rounds in which the player had an Operator at the end of the buy phase.", sort: (r) => r.operator_rounds, cell: (r) => num(r.operator_rounds) },
        ]}
      />
    </Section>
  );
}

/* ───────────── matches ───────────── */

function Latest({ d }: { d: Profile }) {
  const { team, recent_matches: series } = d;
  return (
    <Section
      id="matches"
      label="Matches"
      title="Latest series"
      aside={
        <>
          <p>
            The last {plural(series.length, "series", "series")}, newest first. A row opens the series, a map its rounds. In the data since {date(team.first_seen)}
            {team.other_names.length > 0 && `, also listed as ${team.other_names.join(", ")}`}.
          </p>
          <MoreLink href={`/matches?team=${encodeURIComponent(team.id)}`}>All series of {team.name}</MoreLink>
        </>
      }
    >
      <MatchList>
        {series.map((m) => (
          <MatchRow key={m.id} m={m} focusTeam={team.id} />
        ))}
      </MatchList>
    </Section>
  );
}
