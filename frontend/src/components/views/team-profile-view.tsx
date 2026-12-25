"use client";

import { AlertTriangle, Bot, ChevronRight, ClipboardList, GitCompareArrows, Sparkles } from "lucide-react";
import { useState } from "react";
import { MapLink, PlayerLink, ScopedLink } from "@/components/domain/links";
import { MatchRow } from "@/components/domain/match-row";
import { CircuitBadge, Delta, EvidenceBadge, Pill } from "@/components/kit/badges";
import { BarList, RateMeter } from "@/components/kit/bar-list";
import { DataTable, type Column } from "@/components/kit/data-table";
import { InfoTip } from "@/components/kit/info-tip";
import { IntervalBar, IntervalLegend, intervalText, sharedDomain } from "@/components/kit/interval";
import { PageHeader } from "@/components/kit/page-header";
import { Panel } from "@/components/kit/panel";
import { Segmented } from "@/components/kit/segmented";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { useAgents } from "@/lib/agents";
import { buyType, date, mapName, num, pct, plural, shortDate, signedPct, winType } from "@/lib/format";
import { METRIC_DEF, METRIC_LABEL, ROUND_METRICS, STRENGTH_METHOD } from "@/lib/metrics";
import { usePageTitle } from "@/lib/page-title";
import { OTHER, SIDE, WIN_TYPE_COLOR, WIN_TYPES } from "@/lib/palette";
import { roundsHref } from "@/lib/prep";
import { useApi, useFilters } from "@/lib/queries";
import { SCOPE_KEYS, useScope } from "@/lib/scope";
import { siteNote } from "@/lib/sites";
import { averageName, circuitName, homeTeams } from "@/lib/teams";
import { cn } from "@/lib/utils";

type Profile = S["TeamProfile"];
type Team = S["TeamInfo"];

/** With fewer rounds than this the API gives no verdict on a rate. */
const MIN_ROUNDS = 20;
const FEW_MAPS = 5;
const TOP_LINEUPS = 3;
const TOP_AGENTS = 12;
const MAIN_AGENTS = 4;

export function TeamProfileView({ id }: { id: string }) {
  const { params } = useScope();
  const q = useApi<Profile>(`/teams/${encodeURIComponent(id)}`, params);
  return (
    <QueryView query={q} loading={<LoadingBlock rows={12} />}>
      {(d) => <TeamProfile d={d} />}
    </QueryView>
  );
}

function TeamProfile({ d }: { d: Profile }) {
  usePageTitle(d.team.name);
  const average = averageName(d.baseline_circuit);
  return (
    <div className="flex flex-col gap-4">
      <Header team={d.team} />
      {d.summary.maps === 0 ? (
        <NoGames team={d.team} />
      ) : (
        <>
          {d.summary.maps < FEW_MAPS && (
            <p className="flex items-center gap-2 rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn ring-1 ring-warn/30">
              <AlertTriangle className="size-4 shrink-0" aria-hidden /> Small sample: only {plural(d.summary.maps, "map")} with the current filters. Take the rates on this page as a first impression.
            </p>
          )}
          <Tiles d={d} average={average} />
          <Flags d={d} average={average} />
          <RoundMetrics d={d} average={average} />
          <MapTable d={d} />
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
            <Economy economy={d.economy} />
            <RoundEndings ends={d.win_types} />
          </div>
          <PlantSites d={d} />
          <Compositions d={d} />
          <AgentPool team={d.team} agents={d.agents} />
          <Roster d={d} />
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
            <RecentForm form={d.form} />
            <RecentSeries d={d} />
          </div>
        </>
      )}
    </div>
  );
}

/* ───────────── header and headline numbers ───────────── */

function Header({ team }: { team: Team }) {
  const teams = useFilters().data?.teams ?? [];
  const homes = homeTeams(teams);
  const namesake = teams.some((t) => t.id !== team.id && t.name === team.name && t.circuit === team.circuit);
  const id = encodeURIComponent(team.id);
  const isHome = homes.some((t) => t.id === team.id);
  // An opponent is best compared with our own team of the same circuit.
  const rival = isHome ? undefined : homes.find((t) => t.circuit === team.circuit);
  const facts = [
    team.last_seen && `Last match ${date(team.last_seen)}`,
    team.first_seen && `in the data since ${date(team.first_seen)}`,
    team.other_names.length > 0 && `also listed as ${team.other_names.join(", ")}`,
    namesake && `ID ${team.id} (another team has the same name)`,
  ];
  return (
    <PageHeader
      eyebrow="Team profile"
      title={
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {team.name}
          <CircuitBadge circuit={team.circuit} />
        </span>
      }
      description={facts.filter(Boolean).join(" · ")}
    >
      <Button asChild size="sm">
        <ScopedLink href={isHome ? `/prep?us=${id}` : `/prep?them=${id}`}>
          <ClipboardList /> {isHome ? "Prepare a match" : "Prepare this match"}
        </ScopedLink>
      </Button>
      <Button asChild variant="outline" size="sm">
        <ScopedLink href={`/assistant?team=${id}`}>
          <Bot /> AI scouting report
        </ScopedLink>
      </Button>
      <Button asChild variant="ghost" size="sm">
        <ScopedLink href={rival ? `/teams/compare?a=${encodeURIComponent(rival.id)}&b=${id}` : `/teams/compare?a=${id}`}>
          <GitCompareArrows /> {rival ? `Compare with ${rival.name}` : "Compare"}
        </ScopedLink>
      </Button>
      <Button asChild variant="ghost" size="sm">
        <ScopedLink href={`/utility?team=${id}`}>
          <Sparkles /> Utility
        </ScopedLink>
      </Button>
    </PageHeader>
  );
}

function NoGames({ team }: { team: Team }) {
  const { scope, setParams } = useScope();
  const otherCircuit = scope.circuit !== "all" && team.circuit !== null && scope.circuit !== team.circuit;
  return (
    <EmptyState title={`No games of ${team.name} with the current filters`}>
      <p>
        {otherCircuit
          ? `${team.name} plays in ${circuitName(team.circuit)}, but the filters above show only ${circuitName(scope.circuit)}.`
          : `The data has matches of this team from ${date(team.first_seen)} to ${date(team.last_seen)}. Widen the dates, the event or the map in the filters above.`}
      </p>
      <Button variant="outline" size="sm" className="mt-3" onClick={() => setParams(Object.fromEntries(SCOPE_KEYS.map((k) => [k, null])))}>
        Remove all filters
      </Button>
    </EmptyState>
  );
}

const RATE_TILES: { metric: string; label: string; info?: string }[] = [
  { metric: "round_win", label: "Round win rate" },
  { metric: "atk_round_win", label: "Attack" },
  { metric: "def_round_win", label: "Defense" },
  { metric: "pistol_win", label: "Pistol rounds", info: METRIC_DEF.pistol_win },
];

function Tiles({ d, average }: { d: Profile; average: string }) {
  const { scope } = useScope();
  const s = d.summary;
  const series = s.series_won + s.series_lost;
  return (
    <StatGrid>
      <StatTile
        accent
        label={scope.map ? `Series with ${mapName(scope.map)}` : "Series record"}
        value={`${s.series_won}–${s.series_lost}`}
        // The map filter picks the series, but a series is won over all of its maps.
        sub={scope.map ? "Whole series that included this map" : `${pct(series ? s.series_won / series : null)} of ${num(series)} series won`}
      />
      <StatTile label="Map record" value={`${s.maps_won}–${s.maps - s.maps_won}`} sub={`${pct(s.map_win_rate)} of ${plural(s.maps, "map")} won`} />
      {RATE_TILES.map(({ metric, label, info }) => {
        const m = d.round_metrics[metric];
        return (
          <StatTile
            key={metric}
            label={label}
            info={info}
            value={pct(m.rate, 1)}
            sub={
              <>
                <ScopedLink href={roundsHref(d.team.id, metric)} className="tabular block w-fit underline decoration-dotted underline-offset-2 hover:text-primary">
                  {num(m.successes)} of {num(m.n)} rounds won
                  <span className="sr-only">: open the list</span>
                </ScopedLink>
                <span className="tabular block text-balance">
                  {average} {pct(d.baseline_metrics[metric]?.rate, 1)}
                </span>
              </>
            }
          />
        );
      })}
    </StatGrid>
  );
}

/* ───────────── round metrics ───────────── */

/** The count behind a rate. It opens the list of exactly these rounds. */
function RoundsLink({ team, metric, m, className }: { team: Team; metric: string; m: S["RateInterval"]; className?: string }) {
  if (!m.n) return <span className={cn("text-xs text-muted-foreground", className)}>no rounds</span>;
  return (
    <ScopedLink href={roundsHref(team.id, metric)} className={cn("tabular inline-flex w-fit items-center text-xs font-medium whitespace-nowrap text-primary underline-offset-2 hover:underline", className)}>
      {num(m.successes)} of {num(m.n)} rounds
      <span className="sr-only">: open the list for {METRIC_LABEL[metric]}</span>
      <ChevronRight className="size-3.5" aria-hidden />
    </ScopedLink>
  );
}

function Flags({ d, average }: { d: Profile; average: string }) {
  const test = useApi<S["ReliabilityOut"]>("/reliability", undefined, { staleTime: 60 * 60_000 }).data?.teams.backtest;
  const flags = d.strengths_weaknesses;
  const rest = Object.keys(d.round_metrics).length - flags.length;
  return (
    <Panel
      title="Strengths and weaknesses"
      description={`Round metrics that are clearly different from the ${average}, largest gap first`}
      info={
        <>
          {STRENGTH_METHOD} With {ROUND_METRICS.length} metrics, about one flag per team can appear by chance.
          {test?.flagged.rate ? ` Tested on this data: ${pct(test.flagged.rate)} of ${num(test.flagged.n)} flags from the first half of a team's matches pointed the same way in the second half.` : ""}
        </>
      }
      footer={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <EvidenceBadge kind="observation" /> Counted from the rounds. The reasons are for you to check on video.
        </span>
      }
    >
      {flags.length ? (
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3">
          {flags.map((f) => (
            <li key={f.metric} className="avoid-break flex flex-col gap-1 rounded-lg bg-muted/40 px-3 py-2.5 ring-1 ring-border">
              <div className="flex items-center justify-between gap-3">
                <span className={cn("rounded px-1.5 py-0.5 text-[10.5px] font-bold tracking-wide uppercase ring-1", f.verdict === "strength" ? "text-good ring-good/30" : "text-bad ring-bad/30")}>
                  {f.verdict}
                </span>
                <Delta value={f.delta}>{signedPct(f.delta, 1)}</Delta>
              </div>
              <h3 className="mt-0.5 text-[13px] font-medium text-pretty">{METRIC_LABEL[f.metric] ?? f.label}</h3>
              <p className="tabular text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">{pct(f.rate, 1)}</span>, {average} {pct(f.baseline, 1)}
              </p>
              <RoundsLink team={d.team} metric={f.metric} m={d.round_metrics[f.metric]} />
            </li>
          ))}
          {rest > 0 && (
            <li className="flex items-center rounded-lg border border-dashed border-border px-3 py-2.5 text-xs text-pretty text-muted-foreground">
              {rest === 1 ? "The other round metric is" : `The other ${rest} round metrics are`} not clearly different from the {average}. That is not a weakness.
            </li>
          )}
        </ul>
      ) : (
        <EmptyState title={`Nothing is clearly different from the ${average}`} className="py-6">
          In {plural(d.summary.rounds_played, "round")}, no round metric lies clearly above or below it. That is not a weakness. With more rounds, smaller gaps would show.
        </EmptyState>
      )}
    </Panel>
  );
}

// Wide screens: name, interval, rate, rounds, average, difference, verdict.
const METRIC_COLUMNS = "xl:grid-cols-[13rem_minmax(0,1fr)_3.25rem_9.5rem_4.5rem_5.5rem_6rem] xl:gap-x-4";

function RoundMetrics({ d, average }: { d: Profile; average: string }) {
  const metrics = ROUND_METRICS.filter((m) => d.round_metrics[m.key]);
  const domain = sharedDomain(metrics.map(({ key }) => ({ ...d.round_metrics[key], league: d.baseline_metrics[key]?.rate })));
  return (
    <Panel title="Round metrics" description={`Every round metric next to the ${average} with the same filters. Each count opens the rounds behind it.`}>
      <div aria-hidden className={cn("hidden border-b border-border pb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase xl:grid", METRIC_COLUMNS)}>
        <span>Metric</span>
        <span className="tabular flex justify-between font-normal">
          <span>{pct(domain[0])}</span>
          <span>{pct(domain[1])}</span>
        </span>
        <span className="text-right">Rate</span>
        <span className="text-right">Rounds</span>
        <span className="text-right">Average</span>
        <span className="text-right">Difference</span>
        <span>Verdict</span>
      </div>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-x-8 md:grid-cols-2 xl:grid-cols-1">
        {metrics.map((metric) => (
          <MetricRow key={metric.key} d={d} metric={metric} domain={domain} />
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <IntervalLegend league={average} />
        <span className="xl:hidden">
          All bars run from {pct(domain[0])} to {pct(domain[1])}.
        </span>
      </div>
    </Panel>
  );
}

function MetricRow({ d, metric, domain }: { d: Profile; metric: (typeof ROUND_METRICS)[number]; domain: [number, number] }) {
  const m = d.round_metrics[metric.key];
  const average = d.baseline_metrics[metric.key]?.rate ?? null;
  const verdict = d.strengths_weaknesses.find((f) => f.metric === metric.key)?.verdict;
  const interval = `90% interval ${intervalText(m.low, m.high)}`;
  const diff = m.rate !== null && average !== null ? m.rate - average : null;
  return (
    <li className={cn("avoid-break grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 border-b border-border/60 py-2.5 xl:py-2 xl:last:border-0", METRIC_COLUMNS)}>
      <span className="flex items-center gap-1.5 text-[13px] font-medium">
        {metric.label}
        <InfoTip label={`What "${metric.label}" means`}>{metric.def}</InfoTip>
      </span>
      <div className="col-span-3 xl:col-span-1" title={m.n ? interval : undefined}>
        <IntervalBar rate={m.rate} low={m.low} high={m.high} league={average} tone={verdict === "strength" ? "good" : verdict === "weakness" ? "bad" : "neutral"} domain={domain} />
      </div>
      <span className="tabular col-start-3 row-start-1 text-right text-[13px] font-semibold xl:col-start-auto xl:row-start-auto">
        {pct(m.rate, 1)}
        {m.n > 0 && <span className="sr-only">, {interval}</span>}
      </span>
      <div className="col-span-3 flex flex-wrap items-center gap-x-3 xl:contents">
        <RoundsLink team={d.team} metric={metric.key} m={m} className="xl:justify-self-end" />
        <span className="tabular text-xs text-muted-foreground xl:text-right">
          <span className="xl:sr-only">average </span>
          {pct(average, 1)}
        </span>
        <Delta value={diff} muted={!verdict} className="xl:justify-self-end">
          <span className="sr-only">difference </span>
          {signedPct(diff, 1)}
        </Delta>
      </div>
      <span className={cn("col-start-2 row-start-1 text-xs xl:col-start-auto xl:row-start-auto", verdict ? "font-semibold" : "text-muted-foreground", verdict === "strength" && "text-good", verdict === "weakness" && "text-bad")}>
        {verdict === "strength" ? "Strength" : verdict === "weakness" ? "Weakness" : m.n < MIN_ROUNDS ? "Too few rounds" : "Not clear"}
      </span>
    </li>
  );
}

/* ───────────── maps ───────────── */

type MapRow = S["MapTeamStats"];

const MAP_RATES: { metric: string; header: string; rate: (r: MapRow) => number | null; n: (r: MapRow) => number; color?: string; info?: string }[] = [
  { metric: "round_win", header: "Rounds won", rate: (r) => r.round_win_rate, n: (r) => r.rounds_played },
  { metric: "atk_round_win", header: "Attack", rate: (r) => r.atk_round_win_rate, n: (r) => r.atk_rounds, color: SIDE.attacker },
  { metric: "def_round_win", header: "Defense", rate: (r) => r.def_round_win_rate, n: (r) => r.def_rounds, color: SIDE.defender },
  { metric: "pistol_win", header: "Pistol", rate: (r) => r.pistol_win_rate, n: (r) => r.pistols_played, info: METRIC_DEF.pistol_win },
  { metric: "plant_rate", header: "Plant rate", rate: (r) => r.plant_rate, n: (r) => r.atk_rounds, info: METRIC_DEF.plant_rate },
];

function MapTable({ d }: { d: Profile }) {
  const columns: Column<MapRow>[] = [
    {
      key: "map",
      header: "Map",
      sort: (r) => r.map,
      cell: (r) => (
        <span className={cn("flex flex-col", !r.in_rotation && "opacity-70")}>
          <MapLink map={r.map} />
          {!r.in_rotation && <span className="text-[11px] text-muted-foreground">last played {date(r.last_played)}</span>}
        </span>
      ),
    },
    { key: "maps", header: "Won–lost", align: "right", sort: (r) => r.maps, cell: (r) => `${r.maps_won}–${r.maps - r.maps_won}` },
    {
      key: "mapwin",
      header: "Maps won",
      align: "right",
      sort: (r) => r.map_win_rate,
      cell: (r) => (
        <span className="inline-flex items-center gap-1.5">
          <RateMeter value={r.map_win_rate} baseline={0.5} className="w-10" />
          <span className="w-10">{pct(r.map_win_rate)}</span>
        </span>
      ),
    },
    ...MAP_RATES.map(
      ({ metric, header, rate, n, color, info }): Column<MapRow> => ({
        key: metric,
        header,
        info,
        align: "right",
        sort: rate,
        cell: (r) => (
          <span className="inline-flex items-center gap-1.5">
            {color && <RateMeter value={rate(r)} baseline={0.5} color={color} className="w-10" />}
            <span className={cn("w-12", n(r) < MIN_ROUNDS && "text-muted-foreground")}>{pct(rate(r), 1)}</span>
            <ScopedLink href={`${roundsHref(d.team.id, metric)}&map=${encodeURIComponent(r.map)}`} className="w-10 text-left text-[11px] text-muted-foreground underline-offset-2 hover:text-primary hover:underline">
              of {num(n(r))}
              <span className="sr-only">
                {" rounds: open the list for "}
                {METRIC_LABEL[metric]} on {mapName(r.map)}
              </span>
            </ScopedLink>
          </span>
        ),
      }),
    ),
  ];
  if (d.maps.length > 1)
    columns.push({
      key: "only",
      header: "Filter",
      cell: (r) => (
        <ScopedLink href={`/teams/${encodeURIComponent(d.team.id)}?map=${encodeURIComponent(r.map)}`} className="text-xs text-primary underline-offset-2 hover:underline">
          Only {mapName(r.map)}
        </ScopedLink>
      ),
    });
  return (
    <Panel title="Map performance" description="Maps won and lost, and the share of rounds won in all, on attack and on defense" bodyClassName="pt-3">
      <DataTable dense caption={`Maps of ${d.team.name}`} rows={d.maps} rowKey={(r) => r.map} defaultSort="maps" columns={columns} />
      <p className="mt-2 text-[11px] text-muted-foreground">
        The number after each rate counts its rounds and opens the list. The tick in a bar marks 50%. Gray rates come from fewer than {MIN_ROUNDS} rounds.
        {d.maps.some((m) => !m.in_rotation) && " A date under a map means that the circuit no longer played it in the last 45 days of the data."}
      </p>
    </Panel>
  );
}

/* ───────────── economy, round endings, sites ───────────── */

const BUY_ORDER = ["pistol", "eco", "semi-eco", "semi-buy", "full-buy"];

function Economy({ economy }: { economy: S["Breakdown"][] }) {
  const rank = (e: S["Breakdown"]) => BUY_ORDER.indexOf(String(e.buy));
  return (
    <Panel
      title="Economy"
      description="Round win rate by the team's own buy"
      info="Buy types come from the value of the whole team's loadout at the end of the buy phase: eco below 5,000 credits, semi-eco below 10,000, semi-buy below 20,000, full buy from 20,000. Pistol is the first round of the map and the first one after the sides change. The data has no purchase events, so this is an approximation."
    >
      <BarList
        max={1}
        reference={0.5}
        referenceLabel="50% of rounds won"
        rows={[...economy].sort((a, b) => rank(a) - rank(b)).map((e) => ({ key: String(e.buy), label: buyType(String(e.buy)), sub: `${num(e.won)} of ${num(e.n)} rounds won`, value: e.rate, display: pct(e.rate, 1) }))}
      />
    </Panel>
  );
}

function RoundEndings({ ends }: { ends: S["WinTypes"] }) {
  const logged = [...ends.won, ...ends.lost].map((w) => String(w.win_type));
  // The same order in both lists, so that they can be compared line by line.
  const types = [...new Set<string>([...WIN_TYPES, ...logged])];
  return (
    <Panel
      title="How rounds end"
      description="Share of each ending among the rounds won and the rounds lost"
      info="In rounds won, this team did it: it eliminated the opponents, its spike detonated, or it defused. In rounds lost, the opponent did. Time expired means that the attackers did not plant in time, so the defense won."
    >
      <div className="flex flex-col gap-5">
        {(["won", "lost"] as const).map((k) => {
          const total = ends[k].reduce((n, w) => n + w.n, 0);
          return (
            <section key={k}>
              <h3 className="mb-2 text-xs font-medium">
                {plural(total, "round")} {k}
              </h3>
              <BarList
                max={1}
                rows={types.map((type) => {
                  const n = ends[k].find((w) => w.win_type === type)?.n ?? 0;
                  const share = total ? n / total : null;
                  return {
                    key: type,
                    label: winType(type),
                    value: share,
                    display: (
                      <span className="inline-block w-20">
                        {pct(share)} <span className="text-[11px] font-normal text-muted-foreground">({num(n)})</span>
                      </span>
                    ),
                    color: WIN_TYPE_COLOR[type] ?? OTHER,
                  };
                })}
              />
            </section>
          );
        })}
      </div>
    </Panel>
  );
}

const SITE_TEXT = {
  attack: { description: "Where this team plants, and how often it then wins the round", won: "rounds won after the plant", none: "This team has no plant with a logged site in the current filters." },
  defense: { description: "Where opponents plant, and how often this team wins the retake", won: "retakes won", none: "Opponents have no plant with a logged site in the current filters." },
};

function PlantSites({ d }: { d: Profile }) {
  const [side, setSide] = useState<"attack" | "defense">("attack");
  const sites = d.sites[side];
  const text = SITE_TEXT[side];
  const maps = d.maps.map((m) => ({ map: m.map, sites: sites.filter((s) => s.map === m.map) })).filter((m) => m.sites.length > 0);
  const plants = side === "attack" ? d.round_metrics.plant_rate.successes : d.round_metrics.retake_win.n;
  const unknown = plants - sites.reduce((n, s) => n + s.n, 0);
  return (
    <Panel
      title="Plant sites"
      description={text.description}
      info={siteNote(sites.every((s) => /^[A-C]$/.test(s.site)) ? "callout" : "positional")}
      action={
        <Segmented
          label="Side"
          value={side}
          onChange={setSide}
          options={[
            ["attack", "On attack"],
            ["defense", "On defense"],
          ]}
        />
      }
      footer={`Few plants per site: use this to choose what to watch, not as proof.${unknown > 0 ? ` ${plural(unknown, "plant")} without a logged site ${unknown === 1 ? "is" : "are"} left out.` : ""}`}
    >
      {maps.length ? (
        <>
          <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,19rem),1fr))] gap-x-8 gap-y-5">
            {maps.map((m) => (
              <MapSites key={m.map} map={m.map} sites={m.sites} color={side === "attack" ? SIDE.attacker : SIDE.defender} />
            ))}
          </ul>
          <p className="mt-4 text-[11px] text-muted-foreground">Bar: share of the plants on that map. Solid part: {text.won}.</p>
        </>
      ) : (
        <EmptyState title="No plant sites">{text.none}</EmptyState>
      )}
    </Panel>
  );
}

function MapSites({ map, sites, color }: { map: string; sites: S["SiteBreakdown"][]; color: string }) {
  const total = sites.reduce((n, s) => n + s.n, 0);
  return (
    <li className="avoid-break">
      <h3 className="text-xs font-medium">
        {mapName(map)} <span className="font-normal text-muted-foreground">· {plural(total, "plant")}</span>
      </h3>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {sites.map((s) => (
          <li key={s.site} className="tabular grid grid-cols-[2.75rem_minmax(0,1fr)_2.25rem_7.5rem] items-center gap-x-2.5 text-xs">
            <span>Site {s.site}</span>
            <span className="relative h-2 rounded-r-[3px] bg-muted/50" aria-hidden>
              <span className="absolute inset-y-0 left-0 rounded-r-[3px] opacity-35" style={{ width: `${(s.n / total) * 100}%`, background: color }} />
              <span className="absolute inset-y-0 left-0 rounded-r-[3px]" style={{ width: `${(s.won / total) * 100}%`, background: color }} />
            </span>
            <span className="text-right font-medium">{pct(s.n / total)}</span>
            <span className="text-right text-[11px] text-muted-foreground">
              {num(s.won)} of {num(s.n)} won ({pct(s.rate)})
            </span>
          </li>
        ))}
      </ul>
    </li>
  );
}

/* ───────────── lineups, agents, players ───────────── */

/** Says how much is hidden and shows it, so that no list ends without a note. */
function MoreButton({ hidden, word, of, open, onToggle }: { hidden: number; word: string; of?: string; open: boolean; onToggle: () => void }) {
  if (hidden <= 0) return null;
  return (
    <button type="button" aria-expanded={open} onClick={onToggle} className="mt-1 rounded py-1 text-[11px] font-medium text-primary underline-offset-2 hover:underline">
      {open ? "Show fewer" : `+${plural(hidden, `more ${word}`)}`}
      {of && <span className="sr-only"> on {of}</span>}
    </button>
  );
}

function Compositions({ d }: { d: Profile }) {
  // The maps already come most played first.
  const maps = d.maps.map((m) => ({ map: m.map, played: m.maps, lineups: d.compositions.filter((c) => c.map === m.map) })).filter((m) => m.lineups.length > 0);
  return (
    <Panel title="Compositions" description="The most played lineups of five agents, starting with the map this team plays most">
      {maps.length ? (
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,27rem),1fr))] items-start gap-x-8 gap-y-4">
          {maps.map((m) => (
            <MapLineups key={m.map} {...m} />
          ))}
        </ul>
      ) : (
        <EmptyState title="No lineups">The match feed logged no agents for these maps.</EmptyState>
      )}
    </Panel>
  );
}

function MapLineups({ map, played, lineups }: { map: string; played: number; lineups: S["Composition"][] }) {
  const agents = useAgents();
  const [open, setOpen] = useState(false);
  return (
    <li>
      <h3 className="flex flex-wrap items-baseline gap-x-2 border-b border-border/60 pb-1 text-[13px]">
        <MapLink map={map} />
        <span className="tabular text-[11px] font-normal text-muted-foreground">
          played {plural(played, "time")}, {plural(lineups.length, "lineup")}
        </span>
      </h3>
      <ul className="pt-1">
        {(open ? lineups : lineups.slice(0, TOP_LINEUPS)).map((c) => (
          <li key={c.composition.join()} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-1">
            <span className="flex flex-wrap gap-1">
              {c.composition.map((a) => (
                <Pill key={a}>{agents.name(a)}</Pill>
              ))}
            </span>
            <span className="tabular text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{num(c.played)} played</span>, {num(c.won)} won, last {date(c.last_played)}
            </span>
          </li>
        ))}
      </ul>
      <MoreButton hidden={lineups.length - TOP_LINEUPS} word="lineup" of={mapName(map)} open={open} onToggle={() => setOpen(!open)} />
    </li>
  );
}

function AgentPool({ team, agents }: { team: Team; agents: S["TeamAgent"][] }) {
  const { withScope } = useScope();
  const [open, setOpen] = useState(false);
  return (
    <Panel title="Agent pool" description="On how many maps the team played each agent, and how many of them it won. Open an agent to see how this team uses its abilities.">
      {agents.length ? (
        <BarList
          className="grid grid-cols-[minmax(0,1fr)] gap-x-8 md:grid-cols-2 xl:grid-cols-3"
          max={agents[0].picks}
          rows={(open ? agents : agents.slice(0, TOP_AGENTS)).map((a) => ({
            key: a.agent_id,
            label: a.name,
            sub: `${a.role ? `${a.role} · ` : ""}${num(a.wins)} of ${num(a.picks)} won`,
            value: a.picks,
            display: <span className="inline-block w-14">{plural(a.picks, "map")}</span>,
            href: withScope(`/utility?team=${encodeURIComponent(team.id)}&agent=${encodeURIComponent(a.agent_id)}`),
          }))}
        />
      ) : (
        <EmptyState title="No agents">The match feed logged no agents for these maps.</EmptyState>
      )}
      <MoreButton hidden={agents.length - TOP_AGENTS} word="agent" open={open} onToggle={() => setOpen(!open)} />
    </Panel>
  );
}

function Roster({ d }: { d: Profile }) {
  const { withScope } = useScope();
  const agents = useAgents();
  const recent = d.roster_recent_maps;
  // Players of the latest maps first, then by rounds played.
  const rows = [...d.roster].sort((a, b) => Number(b.recent_maps > 0) - Number(a.recent_maps > 0) || b.rounds - a.rounds);
  return (
    <Panel title="Roster" description="Current players first. All numbers are for this team and the current filters; who is current and the last map do not depend on the map and event filters." bodyClassName="pt-3">
      <DataTable
        dense
        caption={`Players of ${d.team.name}`}
        rows={rows}
        rowKey={(r) => r.player_id}
        rowHref={(r) => withScope(`/players/${encodeURIComponent(r.player_id)}`)}
        columns={[
          {
            key: "name",
            header: "Player",
            sort: (r) => r.name.toLowerCase(),
            cell: (r) => (
              <span className="flex flex-col">
                <PlayerLink id={r.player_id} name={r.name} />
                {r.recent_maps === 0 && <span className="text-[11px] text-muted-foreground">{recent === 1 ? "Not in the last map" : `Not in the last ${recent} maps`}</span>}
              </span>
            ),
          },
          {
            key: "agents",
            header: "Main agents",
            info: "The agents this player used for this team, most played first.",
            cell: (r) => {
              const names = (r.agents ?? []).map(agents.name);
              return (
                <span className="text-xs text-muted-foreground" title={names.join(", ")}>
                  {names.slice(0, MAIN_AGENTS).join(", ") || "–"}
                  {names.length > MAIN_AGENTS && ` +${names.length - MAIN_AGENTS}`}
                </span>
              );
            },
          },
          { key: "last", header: "Last map", align: "right", sort: (r) => r.last_played, cell: (r) => <span className="text-muted-foreground">{date(r.last_played)}</span> },
          { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => num(r.rounds) },
          { key: "adr", header: "ADR", align: "right", info: "Average damage per round.", sort: (r) => r.adr, cell: (r) => num(r.adr, 1) },
          { key: "kd", header: "K/D", align: "right", info: "Kills per death.", sort: (r) => r.kd, cell: (r) => num(r.kd, 2) },
          { key: "kast", header: "KAST", align: "right", info: "Share of rounds with a kill, assist, survival, or a death traded within 5 seconds.", sort: (r) => r.kast, cell: (r) => pct(r.kast) },
          { key: "fkpr", header: "FK/R", align: "right", info: "First kills per round.", sort: (r) => r.fkpr, cell: (r) => num(r.fkpr, 2) },
          { key: "fdpr", header: "FD/R", align: "right", info: "First deaths per round.", sort: (r) => r.fdpr, cell: (r) => num(r.fdpr, 2) },
          { key: "op", header: "Operator rounds", align: "right", info: "Rounds in which the player had an Operator at the end of the buy phase.", sort: (r) => r.operator_rounds, cell: (r) => num(r.operator_rounds) },
        ]}
      />
    </Panel>
  );
}

/* ───────────── form ───────────── */

function RecentForm({ form }: { form: S["FormEntry"][] }) {
  return (
    <Panel title="Recent form" description={`The last ${plural(form.length, "map")}, newest first. A row opens the map round by round.`} bodyClassName="p-2">
      <ul>
        {form.map((f) => (
          <li key={f.game_id}>
            <ScopedLink href={`/games/${encodeURIComponent(f.game_id)}`} title={f.event} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-[13px] hover:bg-accent/30">
              <span className={cn("w-4 text-center text-[11px] font-bold", f.won ? "text-good" : "text-bad")}>
                <span aria-hidden>{f.won ? "W" : "L"}</span>
                <span className="sr-only">{f.won ? "Win" : "Loss"}</span>
              </span>
              <span className="tabular w-12 text-xs font-semibold">
                {f.score}–{f.opp_score}
              </span>
              <span className="w-14 text-xs">{mapName(f.map)}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">vs {f.opponent_name}</span>
              <span className="tabular shrink-0 text-[11px] text-muted-foreground">
                <span className="sm:hidden">{shortDate(f.scheduled_start)}</span>
                <span className="hidden sm:inline">{date(f.scheduled_start)}</span>
              </span>
            </ScopedLink>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function RecentSeries({ d }: { d: Profile }) {
  return (
    <Panel
      title="Recent series"
      description={`The last ${plural(d.recent_matches.length, "series", "series")}, newest first. The score opens the series.`}
      action={
        <ScopedLink href={`/matches?team=${encodeURIComponent(d.team.id)}`} className="text-xs font-medium text-primary underline-offset-2 hover:underline">
          All series
        </ScopedLink>
      }
      bodyClassName="p-2"
    >
      {d.recent_matches.map((m) => (
        <MatchRow key={m.id} m={m} focusTeam={d.team.id} compact />
      ))}
    </Panel>
  );
}
