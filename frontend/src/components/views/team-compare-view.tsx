"use client";

import { ArrowLeftRight, ArrowRight, Bot, ClipboardList } from "lucide-react";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { LegendItem } from "@/components/charts/chart-frame";
import { MapLink, ScopedLink, TeamLink } from "@/components/domain/links";
import { DataNote, MatchRow } from "@/components/domain/match-row";
import { TeamPicker } from "@/components/domain/team-picker";
import { Pill } from "@/components/kit/badges";
import { DataTable, type Column } from "@/components/kit/data-table";
import { InfoTip } from "@/components/kit/info-tip";
import { IntervalBar } from "@/components/kit/interval";
import { Panel } from "@/components/kit/panel";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { DASH, num, pct, plural } from "@/lib/format";
import { METRIC_LABEL, ROUND_METRICS, STRENGTH_METHOD } from "@/lib/metrics";
import { usePageTitle } from "@/lib/page-title";
import { SERIES } from "@/lib/palette";
import { roundsHref } from "@/lib/prep";
import { useApi, useFilters } from "@/lib/queries";
import { SCOPE_KEYS, useScope } from "@/lib/scope";
import { averageName, circuitName, homeTeams } from "@/lib/teams";
import { cn } from "@/lib/utils";

type Comparison = S["TeamCompareOut"];
type Team = S["CompareTeam"];
type Gap = S["RateGap"];
type MapRow = S["MapMatrixRow"];
type Metric = (typeof ROUND_METRICS)[number];

/** The first and the second team, in every panel. */
const COLORS = [SERIES[0], SERIES[1]] as const;
/** Fewer rounds than this are never judged, so their rates stay quiet. */
const MIN_ROUNDS = 20;
/** Meetings listed here. The match list has the rest. */
const MEETINGS = 4;

export function TeamCompareView() {
  const { params, searchParams, setParams } = useScope();
  const filters = useFilters();
  const a = searchParams.get("a") ?? undefined;
  const b = searchParams.get("b") ?? undefined;
  const ready = !!a && !!b && a !== b;
  const q = useApi<Comparison>(ready ? "/teams/compare" : null, { ...params, a, b });
  usePageTitle(ready && q.data ? q.data.teams.map((t) => t.name).join(" vs ") : null);
  const own = homeTeams(filters.data?.teams ?? []).map((t) => t.id);

  return (
    <div className="flex flex-col gap-4">
      <div className="no-print flex flex-wrap items-center gap-3 rounded-xl bg-card p-3 ring-1 ring-border">
        <div className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:flex sm:w-auto">
          <Picker color={COLORS[0]} value={a} onChange={(v) => setParams({ a: v })} exclude={b} label="First team" placeholder="First team" />
          <Button variant="ghost" size="icon-sm" aria-label="Swap teams" className="row-span-2 max-sm:rotate-90" onClick={() => setParams({ a: b, b: a })} disabled={!a || !b}>
            <ArrowLeftRight />
          </Button>
          <Picker color={COLORS[1]} value={b} onChange={(v) => setParams({ b: v })} exclude={a} label="Second team" placeholder="Second team" />
        </div>
        {ready && (
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <Button asChild variant="outline" size="sm">
              <ScopedLink href={prepHref(a, b, own)}>
                <ClipboardList /> Prepare this match
              </ScopedLink>
            </Button>
            <Button asChild size="sm">
              <ScopedLink href={`/assistant?kind=compare&team=${encodeURIComponent(a)}&team_b=${encodeURIComponent(b)}`}>
                <Bot /> AI matchup report
              </ScopedLink>
            </Button>
          </div>
        )}
      </div>
      {ready ? (
        <QueryView query={q} loading={<LoadingBlock rows={10} />}>
          {(d) => <Compare d={d} />}
        </QueryView>
      ) : a && b ? (
        <EmptyState title="Pick two different teams">Both pickers above show the same team.</EmptyState>
      ) : (
        <EmptyState title="Pick two teams">Choose both teams above to compare their records, round metrics and maps.</EmptyState>
      )}
    </div>
  );
}

/** Match Prep takes the first team as ours, so a Cloud9 team goes first even when it was picked second here. */
function prepHref(a: string, b: string, own: string[]): string {
  const [us, them] = own.includes(b) && !own.includes(a) ? [b, a] : [a, b];
  return `/prep?us=${encodeURIComponent(us)}&them=${encodeURIComponent(them)}`;
}

function Picker({ color, ...picker }: { color: string } & ComponentProps<typeof TeamPicker>) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Square color={color} />
      <TeamPicker {...picker} className="w-full shrink sm:w-56" />
    </div>
  );
}

function Square({ color }: { color: string }) {
  return <span className="inline-block size-2.5 shrink-0 rounded-[3px]" style={{ background: color }} aria-hidden />;
}

function Compare({ d }: { d: Comparison }) {
  const [A, B] = d.teams;
  const missing = d.teams.filter((t) => t.summary.maps === 0);
  if (missing.length) return <NoMaps teams={missing} />;
  return (
    <div className="flex flex-col gap-4">
      {A.baseline_circuit !== B.baseline_circuit && (
        <DataNote>
          {A.name} and {B.name} play in different circuits and have no common opponents. Each team is measured against its own circuit, so a difference here does not say who would win.
        </DataNote>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-5">
        <Records teams={d.teams} />
        <HeadToHead d={d} />
      </div>
      <RoundMetrics d={d} />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
        {d.teams.map((t, i) => (
          <Strengths key={t.team_id} t={t} color={COLORS[i]} />
        ))}
      </div>
      <Maps d={d} />
    </div>
  );
}

function NoMaps({ teams }: { teams: Team[] }) {
  const { scope, setParams } = useScope();
  const filters = useFilters();
  const circuits = new Map(filters.data?.teams.map((t) => [t.id, t.circuit]));
  const elsewhere = teams.filter((t) => scope.circuit !== "all" && circuits.has(t.team_id) && circuits.get(t.team_id) !== scope.circuit);
  const names = (list: Team[]) => list.map((t) => t.name).join(" and ");
  return (
    <EmptyState title={`No maps for ${names(teams)}`}>
      <p>
        {elsewhere.length
          ? `${names(elsewhere)} ${elsewhere.length === 1 ? "does" : "do"} not play in ${circuitName(scope.circuit)}, the circuit chosen in the bar above.`
          : "The current filters leave nothing to compare. Widen them in the bar above."}
      </p>
      <Button variant="outline" size="sm" className="mt-3" onClick={() => setParams(Object.fromEntries(SCOPE_KEYS.map((k) => [k, null])))}>
        Reset filters
      </Button>
    </EmptyState>
  );
}

/* ───────────── records ───────────── */

function Records({ teams }: { teams: Team[] }) {
  const rows: [string, (t: Team) => ReactNode][] = [
    ["Maps won–lost", (t) => <MapRecord s={t.summary} />],
    ["Rounds won–lost", (t) => (t.round_metrics.round_win ? `${num(t.round_metrics.round_win.successes)}–${num(t.round_metrics.round_win.n - t.round_metrics.round_win.successes)}` : DASH)],
    ["K/D", (t) => num(t.summary.kd, 2)],
  ];
  return (
    <Panel className="xl:col-span-2" title="Records" description="Totals for the current filters. The tested differences are below.">
      <table className="w-full text-[13px]">
        <thead>
          <tr>
            <td />
            {teams.map((t, i) => (
              <th key={t.team_id} scope="col" className="pb-2 pl-3 text-right font-medium">
                <span className="inline-flex items-center gap-2">
                  <Square color={COLORS[i]} />
                  <TeamLink id={t.team_id} name={t.name} />
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label} className="border-t border-border/60">
              <th scope="row" className="py-2.5 text-left font-normal text-muted-foreground">
                {label}
              </th>
              {teams.map((t) => (
                <td key={t.team_id} className="tabular py-2.5 pl-3 text-right whitespace-nowrap">
                  {value(t)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function MapRecord({ s }: { s: S["TeamStats"] }) {
  return (
    <>
      {s.maps_won}–{s.maps - s.maps_won} <span className="text-[11px] text-muted-foreground">({pct(s.map_win_rate)})</span>
    </>
  );
}

function HeadToHead({ d }: { d: Comparison }) {
  const [A, B] = d.teams;
  const meetings = d.head_to_head;
  const won = meetings.filter((m) => m.winner_team_id === A.team_id).length;
  return (
    <Panel
      className="xl:col-span-3"
      title="Head-to-head"
      description={meetings.length ? `${A.name} won ${won} of ${num(meetings.length)} series. W and L are results from ${A.name}'s side.` : undefined}
      action={
        meetings.length > MEETINGS && (
          <ScopedLink href={`/matches?team=${A.team_id}&opponent=${B.team_id}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
            All {meetings.length} series <ArrowRight className="size-3" aria-hidden />
          </ScopedLink>
        )
      }
      bodyClassName="p-2"
    >
      {meetings.length ? (
        meetings.slice(0, MEETINGS).map((m) => <MatchRow key={m.id} m={m} focusTeam={A.team_id} />)
      ) : (
        <EmptyState title="No meetings">These teams have not played each other in the matches of the current filters.</EmptyState>
      )}
    </Panel>
  );
}

/* ───────────── round metrics ───────────── */

const isClear = (gap: Gap | undefined) => gap?.verdict === "first" || gap?.verdict === "second";

/** 0.189 -> "18.9", with a real minus sign and without "−0.0". */
const points = (v: number) => num(Math.round(v * 1000) / 10 + 0, 1).replace("-", "−");

function RoundMetrics({ d }: { d: Comparison }) {
  const [A, B] = d.teams;
  const metrics = ROUND_METRICS.filter((m) => A.round_metrics[m.key] || B.round_metrics[m.key]);
  const clear = metrics.filter((m) => isClear(d.gaps[m.key]));
  const rest = metrics.filter((m) => !isClear(d.gaps[m.key]));
  const sameAverage = A.baseline_circuit === B.baseline_circuit;
  return (
    <Panel
      title="Round metrics"
      description="Both teams in the same situations, and the difference between them in percentage points. It is clear only when its whole 90% interval lies on one side of zero."
      info={`A 90% interval is the range in which the true value probably lies, given the number of rounds. It is widened, because rounds on one map are related. With fewer than ${MIN_ROUNDS} rounds on either side there is no verdict.`}
      footer="Two equal teams would still show a clear difference in about 1 of 10 metrics, by chance alone. Look at the rounds before you plan around one: the counts open them."
    >
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground">
        {d.teams.map((t, i) => (
          <LegendItem key={t.team_id} color={COLORS[i]} label={t.name} />
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-9">
            <IntervalBar rate={0.5} low={0.05} high={0.95} className="min-w-0" />
          </span>
          Rate and its 90% interval
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-0.5 rounded-full bg-foreground/75" aria-hidden />
          {sameAverage ? averageName(A.baseline_circuit) : "Average of the team's own circuit"}
        </span>
        <span>Bars run from 0% to 100%</span>
      </div>
      <div className="flex flex-col gap-4">
        <MetricGroup title="Clear differences" d={d} metrics={clear} none="None. With the current filters, no difference between these teams is clear." />
        {rest.length > 0 && <MetricGroup title="No clear difference" d={d} metrics={rest} />}
      </div>
    </Panel>
  );
}

function MetricGroup({ title, d, metrics, none }: { title: string; d: Comparison; metrics: Metric[]; none?: string }) {
  return (
    <section>
      <h3 className="border-b border-border pb-1.5 text-xs font-semibold">{title}</h3>
      {metrics.length ? (
        <ul>
          {metrics.map((m) => (
            <MetricRow key={m.key} d={d} metric={m} />
          ))}
        </ul>
      ) : (
        <p className="pt-2.5 text-[13px] text-muted-foreground">{none}</p>
      )}
    </section>
  );
}

function MetricRow({ d, metric }: { d: Comparison; metric: Metric }) {
  const gap: Gap | undefined = d.gaps[metric.key];
  const averages = d.teams.map((t) => `${averageName(t.baseline_circuit)} ${pct(t.baseline_metrics[metric.key]?.rate, 1)}`);
  const winner = gap?.verdict === "first" ? 0 : gap?.verdict === "second" ? 1 : null;
  return (
    <li className="avoid-break grid grid-cols-[minmax(0,1fr)] items-center gap-x-6 gap-y-1.5 border-t border-border/60 py-3 first:border-0 xl:grid-cols-[12.5rem_minmax(0,1fr)_13.5rem]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 xl:block">
        <h4 className="flex items-center gap-1.5 text-[13px] font-medium">
          {metric.label}
          <InfoTip label={`${metric.label}: what it counts`}>{metric.def}</InfoTip>
        </h4>
        <p className="tabular text-[11px] text-muted-foreground">{[...new Set(averages)].join(", ")}</p>
      </div>
      <div>
        {d.teams.map((t, i) => (
          <TeamRate key={t.team_id} t={t} metric={metric} color={COLORS[i]} muted={winner === null} strong={winner === i} />
        ))}
      </div>
      <Difference gap={gap} teams={d.teams} />
    </li>
  );
}

/** Full color only for a clear difference. */
function TeamRate({ t, metric, color, muted, strong }: { t: Team; metric: Metric; color: string; muted: boolean; strong: boolean }) {
  const m: S["RateInterval"] | undefined = t.round_metrics[metric.key];
  return (
    <div className="flex items-center gap-2.5">
      <Square color={color} />
      {/* Phones have no room for the name next to the bar: there the color and the order tell the teams apart. */}
      <span className="sr-only sm:hidden">{t.name}</span>
      <span className="hidden w-28 shrink-0 truncate text-[11px] text-muted-foreground sm:block">{t.name}</span>
      {/* A neutral bar is drawn in the muted text color. In here, that is the color of the team. */}
      <div className="min-w-0 flex-1" style={{ "--muted-foreground": muted ? `color-mix(in srgb, ${color} 70%, var(--card))` : color } as CSSProperties}>
        <IntervalBar rate={m?.rate ?? null} low={m?.low} high={m?.high} league={t.baseline_metrics[metric.key]?.rate} className="h-5" />
      </div>
      <span className={cn("tabular w-12 shrink-0 text-right text-[13px]", strong && "font-semibold")}>{pct(m?.rate, 1)}</span>
      <span className="tabular w-20 shrink-0 text-right text-[11px] whitespace-nowrap text-muted-foreground">
        {m?.n ? (
          <ScopedLink href={roundsHref(t.team_id, metric.key)} className="underline decoration-dotted underline-offset-2 hover:text-primary" aria-label={`${t.name}, ${metric.label.toLowerCase()}: ${num(m.successes)} of ${num(m.n)}, open these rounds`}>
            {num(m.successes)} of {num(m.n)}
          </ScopedLink>
        ) : (
          "no rounds"
        )}
      </span>
    </div>
  );
}

/** The lead of the team with the higher rate. */
function Difference({ gap, teams }: { gap: Gap | undefined; teams: Team[] }) {
  if (!gap || gap.verdict === "insufficient") return <p className="text-xs text-muted-foreground">{gap ? `Too few rounds to test: each team needs ${MIN_ROUNDS}.` : "Only one team has such rounds."}</p>;
  const [leader, diff, low, high] = gap.diff >= 0 ? [teams[0], gap.diff, gap.low, gap.high] : [teams[1], -gap.diff, -gap.high, -gap.low];
  return (
    <div className="tabular flex flex-wrap items-baseline justify-between gap-x-3 xl:block">
      {isClear(gap) ? (
        <p className="text-[13px] font-medium">
          {leader.name} +{points(diff)} points <Pill className="ml-1 bg-primary/10 text-primary">clear</Pill>
        </p>
      ) : (
        <p className="text-[13px] text-muted-foreground">{points(diff) === "0.0" ? "No difference" : `${leader.name} +${points(diff)} points, not clear`}</p>
      )}
      <p className="text-[11px] text-muted-foreground">
        90% interval {points(low)} to {points(high)}
      </p>
    </div>
  );
}

/* ───────────── strengths and weaknesses ───────────── */

function Strengths({ t, color }: { t: Team; color: string }) {
  const average = averageName(t.baseline_circuit);
  const judged = Object.values(t.round_metrics).some((m) => m.n >= MIN_ROUNDS);
  return (
    <Panel
      title={
        <>
          <Square color={color} />
          {t.name}: strengths and weaknesses
        </>
      }
      description={`Compared with the ${average} for the current filters, not with the other team.`}
      info={STRENGTH_METHOD}
    >
      {t.strengths_weaknesses.length ? (
        <ul>
          {t.strengths_weaknesses.map((sw) => {
            const strength = sw.verdict === "strength";
            return (
              <li key={sw.metric} className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-x-3 border-t border-border/60 py-2.5 first:border-0 first:pt-0 last:pb-0">
                <span className={cn("text-xs leading-5 font-semibold", strength ? "text-good" : "text-bad")}>{strength ? "Strength" : "Weakness"}</span>
                <div>
                  <div className="text-[13px] font-medium">{METRIC_LABEL[sw.metric] ?? sw.label}</div>
                  <div className="tabular text-xs text-muted-foreground">
                    {points(Math.abs(sw.delta))} points {strength ? "above" : "below"} the {average} ({pct(sw.baseline, 1)}), from {plural(sw.n, "round")}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-[13px] text-muted-foreground">
          {judged ? `Nothing stands out: no metric is clearly above or below the ${average}. That is not a weakness.` : `Too few rounds to judge. A metric needs at least ${MIN_ROUNDS}.`}
        </p>
      )}
    </Panel>
  );
}

/* ───────────── maps ───────────── */

function Maps({ d }: { d: Comparison }) {
  const [A, B] = d.teams;
  return (
    <Panel
      title="Map by map"
      description={`Every map that either team played: maps won and lost, then the share of attack and defense rounds won. Gray: fewer than ${MIN_ROUNDS} rounds.`}
      footer='Few rounds per map, so read this as a hint. "Prepare this match" at the top of the page tests the difference map by map.'
    >
      <DataTable
        dense
        caption={`Every map that ${A.name} or ${B.name} played`}
        rows={d.map_matrix}
        rowKey={(r) => r.map}
        defaultSort="map"
        defaultDir="asc"
        columns={[{ key: "map", header: "Map", sort: (r) => r.map, cell: (r) => <MapLink map={r.map} /> }, ...mapColumns(A, COLORS[0], (r) => r.a), ...mapColumns(B, COLORS[1], (r) => r.b)]}
      />
    </Panel>
  );
}

function mapColumns(t: Team, color: string, stats: (r: MapRow) => S["TeamStats"] | null): Column<MapRow>[] {
  const header = (what: string) => (
    <span>
      <span className="mr-1.5 inline-block size-2 rounded-[2px]" style={{ background: color }} aria-hidden />
      {t.name} {what}
    </span>
  );
  return [
    {
      key: `${t.team_id}-maps`,
      header: header("maps"),
      align: "right",
      className: "border-l border-l-border",
      headerClassName: "border-l",
      sort: (r) => stats(r)?.maps_won,
      cell: (r) => {
        const s = stats(r);
        return s ? <MapRecord s={s} /> : <span className="text-muted-foreground">not played</span>;
      },
    },
    { key: `${t.team_id}-attack`, header: header("attack"), align: "right", sort: (r) => stats(r)?.atk_round_win_rate, cell: (r) => <Share rate={stats(r)?.atk_round_win_rate} n={stats(r)?.atk_rounds} /> },
    { key: `${t.team_id}-defense`, header: header("defense"), align: "right", sort: (r) => stats(r)?.def_round_win_rate, cell: (r) => <Share rate={stats(r)?.def_round_win_rate} n={stats(r)?.def_rounds} /> },
  ];
}

function Share({ rate, n }: { rate: number | null | undefined; n: number | undefined }) {
  if (!n) return <span className="text-muted-foreground">{DASH}</span>;
  return (
    <span className={cn(n < MIN_ROUNDS && "text-muted-foreground")}>
      {pct(rate)} <span className="inline-block min-w-9 text-left text-[11px] text-muted-foreground">of {num(n)}</span>
    </span>
  );
}
