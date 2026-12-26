"use client";

import { MapSilhouette } from "@/components/charts/map-shape";
import { MapLink, MoreLink } from "@/components/domain/links";
import { DataNote, MatchList, MatchRow } from "@/components/domain/match-row";
import { CompareBoard, pairActions, PhoneActions } from "@/components/domain/team-board";
import { TeamPicker } from "@/components/domain/team-picker";
import { Flag, StrengthFlag } from "@/components/kit/badges";
import { Duel, Duels, type DuelSide } from "@/components/kit/duel";
import { Count, Rate } from "@/components/kit/figure";
import { InfoTip } from "@/components/kit/info-tip";
import { BarLegend, intervalText } from "@/components/kit/interval";
import { Note } from "@/components/kit/panel";
import { Point, Points, type PointSide } from "@/components/kit/points";
import { Section, Sections } from "@/components/kit/sections";
import { EmptyState, ErrorState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Desk, PageBody } from "@/components/shell/desk";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { mapName, num, pct, plural, points, title } from "@/lib/format";
import { METRIC_LABEL, ROUND_METRICS, STRENGTH_METHOD } from "@/lib/metrics";
import { usePageTitle } from "@/lib/page-title";
import { failedRounds, roundsHref } from "@/lib/prep";
import { useApi, useFilters, useOurs } from "@/lib/queries";
import { SCOPE_KEYS, useScope } from "@/lib/scope";
import { averageName, circuitName, homeTeams } from "@/lib/teams";
import { cn } from "@/lib/utils";

type Comparison = S["TeamCompareOut"];
type Team = S["CompareTeam"];
type Gap = S["RateGap"];
type Who = "us" | "them";

/** Fewer rounds than this are never judged. */
const MIN_ROUNDS = 20;
/** Meetings listed here. The match list has the rest. */
const MEETINGS = 6;

const INTERVAL_NOTE = `A 90% interval is the range in which the true value probably lies, given the number of rounds. It is widened, because rounds on one map are related. With fewer than ${MIN_ROUNDS} rounds on either side there is no verdict.`;

export function TeamCompareView() {
  const { params, searchParams, setParams } = useScope();
  const filters = useFilters();
  const ours = useOurs();
  const teams = filters.data?.teams ?? [];
  const a = searchParams.get("a") ?? undefined;
  const b = searchParams.get("b") ?? undefined;
  const home = homeTeams(teams)[0]?.id;
  // Without a first team it is ours. Ours stands on the left, whichever was picked first.
  const first = a ?? (b === home ? undefined : home) ?? b;
  const second = b === first ? undefined : b;
  const [left, right] = first && second && ours.has(second) && !ours.has(first) ? [second, first] : [first, second];
  const team = (id: string | undefined) => (id === undefined || !filters.data ? undefined : (teams.find((t) => t.id === id) ?? { id, name: "" }));

  const ready = !!filters.data && !!left && !!right;
  const query = useApi<Comparison>(ready ? "/teams/compare" : null, { ...params, a: left, b: right });
  const profile = useApi<S["TeamProfile"]>(filters.data && left ? `/teams/${encodeURIComponent(left)}` : null, params).data;
  // After a change of the teams, the query still holds the last pair for a moment.
  const d = ready && query.data?.teams[0].team_id === left && query.data.teams[1].team_id === right ? query.data : undefined;
  usePageTitle(d && d.teams.map((t) => t.name).join(" vs "));

  return (
    <Sections>
      <CompareBoard left={team(left)} right={team(right)} d={d} profile={profile?.team.id === left ? profile : undefined} />
      <Desk />
      <PageBody>
        {ready ? (
          <>
            <PhoneActions actions={pairActions(left, right)} />
            <QueryView query={query} loading={<LoadingBlock rows={14} className="mt-10" />} className={query.data ? undefined : "mt-10"}>
              {(d) => <Compare d={d} />}
            </QueryView>
          </>
        ) : filters.error ? (
          <ErrorState error={filters.error} onRetry={() => filters.refetch()} className="mt-10" />
        ) : !filters.data ? (
          <LoadingBlock rows={14} className="mt-10" />
        ) : (
          <EmptyState title={a && a === b ? "Pick two different teams" : "Pick the second team"} className="mt-10">
            <p>
              {a && a === b ? "Both sides show the same team. " : ""}Compare two teams round by round and map by map, and see which differences are clear and which may be chance.
            </p>
            <TeamPicker value={undefined} exclude={left} onChange={(id) => setParams({ a: left, b: id })} label="Second team" placeholder="Second team" className="mt-3.5" />
          </EmptyState>
        )}
      </PageBody>
    </Sections>
  );
}

function Compare({ d }: { d: Comparison }) {
  const [A, B] = d.teams;
  const missing = d.teams.filter((t) => t.summary.maps === 0);
  if (missing.length) return <NoMaps teams={missing} />;
  const apart = A.baseline_circuit !== B.baseline_circuit;
  return (
    <>
      {apart && (
        <DataNote warn className="mt-7">
          {A.name} and {B.name} play in different circuits and have no common opponents. Each team is measured against its own circuit, so a difference here does not say who would win.
        </DataNote>
      )}
      <Differences d={d} className={apart ? "mt-8" : undefined} />
      <Metrics d={d} />
      <Maps d={d} />
      <Strengths d={d} />
      <Meetings d={d} />
    </>
  );
}

function NoMaps({ teams }: { teams: Team[] }) {
  const { scope, setParams } = useScope();
  const filters = useFilters();
  const circuits = new Map(filters.data?.teams.map((t) => [t.id, t.circuit]));
  const elsewhere = teams.filter((t) => scope.circuit !== "all" && circuits.has(t.team_id) && circuits.get(t.team_id) !== scope.circuit);
  const names = (list: Team[]) => list.map((t) => t.name).join(" and ");
  return (
    <EmptyState title={`No maps for ${names(teams)}`} className="mt-10">
      <p>
        {elsewhere.length
          ? `${names(elsewhere)} ${elsewhere.length === 1 ? "does" : "do"} not play in ${circuitName(scope.circuit)}, the circuit chosen in the filters.`
          : "The current filters leave nothing to compare. Widen them in the strip above."}
      </p>
      <Button variant="outline" size="sm" className="mt-3" onClick={() => setParams(Object.fromEntries(SCOPE_KEYS.map((k) => [k, null])))}>
        Reset filters
      </Button>
    </EmptyState>
  );
}

/* ───────────── the difference between two rates ───────────── */

const isClear = (gap: Gap | undefined) => gap?.verdict === "first" || gap?.verdict === "second";

/** A difference seen from the team that leads: all its numbers count from that side. `low` can be negative. */
function leadOf(gap: Gap): { leader: 0 | 1; diff: string; interval: string } {
  const [leader, diff, low, high] = gap.diff >= 0 ? ([0, gap.diff, gap.low, gap.high] as const) : ([1, -gap.diff, -gap.high, -gap.low] as const);
  const signed = (v: number) => points(Math.round(v * 1000) / 1000 + 0).replace("-", "−");
  return { leader, diff: signed(diff), interval: `90% interval ${signed(low)} to ${signed(high)}` };
}

/** "NRG are clearly better in 3 of 13 metrics, Cloud9 in 1." */
function summary(d: Comparison, tested: number): string {
  const count = (verdict: Gap["verdict"]) => Object.values(d.gaps).filter((g) => g.verdict === verdict).length;
  const [[name, most], [other, least]] = [[d.teams[0].name, count("first")] as const, [d.teams[1].name, count("second")] as const].sort((x, y) => y[1] - x[1]);
  if (!most) return "No clear difference between these teams.";
  return `${name} are clearly better in ${most} of ${plural(tested, "metric")}${least ? `, ${other} in ${least}` : ""}.`;
}

function Differences({ d, className }: { d: Comparison; className?: string }) {
  const ours = useOurs();
  const list = ROUND_METRICS.filter((m) => isClear(d.gaps[m.key])).sort((x, y) => Math.abs(d.gaps[y.key].diff) - Math.abs(d.gaps[x.key].diff));
  const tested = Object.values(d.gaps).filter((g) => g.verdict !== "insufficient").length;
  return (
    <Section
      id="differences"
      label="Differences"
      title="Clear differences"
      className={className}
      info={INTERVAL_NOTE}
      aside={
        <>
          <p className="text-xl leading-snug font-semibold text-balance text-foreground">{summary(d, tested)}</p>
          <p>Both teams in the same situations. A difference is clear only when its whole 90% interval lies on one side of zero.</p>
        </>
      }
    >
      {list.length > 0 && (
        <Points plan={<span className="font-semibold">What it counts, and what to watch</span>}>
          {list.map((m, i) => {
            const { leader, diff, interval } = leadOf(d.gaps[m.key]);
            const [lead, trail] = leader === 0 ? d.teams : [d.teams[1], d.teams[0]];
            const side = (t: Team, tone: Who): PointSide => {
              const r = t.round_metrics[m.key];
              const base = t.baseline_metrics[m.key]?.rate ?? null;
              return { tone, rate: r.rate, average: base, lit: t === lead, lines: [`${num(r.successes)} of ${num(r.n)} rounds`, base !== null && `${averageName(t.baseline_circuit)} ${pct(base, 1)}`] };
            };
            const lost = trail.round_metrics[m.key].n - trail.round_metrics[m.key].successes;
            const mine = ours.has(d.teams[0].team_id);
            return (
              <Point
                key={m.key}
                n={i + 1}
                flag={
                  <Flag tone={!mine ? "plain" : leader === 0 ? "good" : "bad"} sign={mine && leader === 1 ? "down" : "up"}>
                    {lead.name} better
                  </Flag>
                }
                title={m.label}
                left={side(d.teams[0], "us")}
                right={side(d.teams[1], "them")}
                idea={false}
                plan={m.def}
                follow={{ href: roundsHref(trail.team_id, m.key, "failure"), label: `Watch: ${failedRounds(m.key, lost, trail.name)}`, watch: true }}
              >
                {lead.name} +{diff} points, {interval}.
              </Point>
            );
          })}
        </Points>
      )}
      {!list.length && <EmptyState title="None">With the current filters, no difference between these teams is clear. That does not mean that they are equal: with more rounds, smaller differences would show.</EmptyState>}
      <Note>Two equal teams would still show a clear difference in about 1 of 10 metrics, by chance alone. Look at the rounds before you plan around one.</Note>
    </Section>
  );
}

/* ───────────── every metric ───────────── */

function Metrics({ d }: { d: Comparison }) {
  const [A, B] = d.teams;
  const same = A.baseline_circuit === B.baseline_circuit;
  return (
    <Section
      id="metrics"
      label="Metrics"
      title="Every round metric"
      info={INTERVAL_NOTE}
      aside={
        <p>
          {A.name} to the left, {B.name} to the right, from 0% at the seam to 100% at the edge. Full color marks the better team of a clear difference. Each count opens the rounds behind it.
        </p>
      }
    >
      <BarLegend average={same ? title(averageName(A.baseline_circuit)) : "Average of the team's own circuit"} className="mb-3" />
      <Duels>
        {ROUND_METRICS.filter((m) => A.round_metrics[m.key] || B.round_metrics[m.key]).map((m) => {
          const gap: Gap | undefined = d.gaps[m.key];
          const lead = gap && gap.verdict !== "insufficient" ? leadOf(gap) : null;
          const clear = isClear(gap);
          const level = lead?.diff === "0.0";
          const verdict = clear && lead ? `${d.teams[lead.leader].name} better` : !gap ? "Only one team has such rounds" : !lead ? "Too few rounds" : level ? "No difference" : "Not clear";
          const side = (t: Team, i: 0 | 1): DuelSide => {
            const r: S["RateInterval"] | undefined = t.round_metrics[m.key];
            const base = t.baseline_metrics[m.key]?.rate ?? null;
            return {
              tone: i ? "them" : "us",
              label:
                lead && lead.leader === i && !level ? (
                  <>
                    +{lead.diff} points <span className="font-normal text-muted-foreground phone:block">{lead.interval}</span>
                  </>
                ) : undefined,
              rate: r?.rate ?? null,
              low: r?.low,
              high: r?.high,
              average: base,
              lit: clear && lead?.leader === i,
              few: !!r && r.n < MIN_ROUNDS,
              count: r?.n ? <Count hits={r.successes} n={r.n} href={roundsHref(t.team_id, m.key)} title={`${t.name}: open the rounds behind “${m.label}”`} /> : "no rounds",
              tip: r?.n ? `${t.name}, ${m.label.toLowerCase()}: ${pct(r.rate, 1)} (${num(r.successes)} of ${num(r.n)}). 90% interval ${intervalText(r.low, r.high)}. ${title(averageName(t.baseline_circuit))} ${pct(base, 1)}.` : undefined,
            };
          };
          return (
            <Duel
              key={m.key}
              lit={clear}
              title={
                <>
                  {m.label} <InfoTip label={`${m.label}: what it counts`}>{m.def}</InfoTip>
                </>
              }
              left={side(A, 0)}
              right={side(B, 1)}
              verdict={<span className={clear && lead ? "font-semibold text-foreground" : "text-faint"}>{verdict}</span>}
              verdictLength={verdict.length}
            />
          );
        })}
      </Duels>
    </Section>
  );
}

/* ───────────── maps ───────────── */

type Stats = S["TeamStats"];

function Maps({ d }: { d: Comparison }) {
  const [A, B] = d.teams;
  const played = (r: S["MapMatrixRow"]) => (r.a?.maps ?? 0) + (r.b?.maps ?? 0);
  const both = (r: S["MapMatrixRow"]) => Number(!!r.a && !!r.b);
  const rows = [...d.map_matrix].sort((x, y) => both(y) - both(x) || played(y) - played(x) || x.map.localeCompare(y.map));
  const side = (t: Team, s: Stats | null, map: string, tone: Who): DuelSide => {
    if (!s) return { tone, rate: null, count: "not played" };
    return {
      tone,
      label: (
        <>
          {s.maps_won}–{s.maps - s.maps_won} maps <span className="font-normal text-muted-foreground">{pct(s.map_win_rate)} won</span>
        </>
      ),
      rate: s.round_win_rate,
      average: 0.5,
      few: s.rounds_played < MIN_ROUNDS,
      count: (
        <>
          <Count n={s.rounds_played} unit="rounds" href={`${roundsHref(t.team_id, "round_win")}&map=${encodeURIComponent(map)}`} title={`Open these rounds of ${t.name}`} />
          <span className="block">
            <span className="phone:block">Attack {share(s.atk_round_win_rate, s.atk_rounds)}</span>
            <span className="phone:hidden">, </span>
            <span className="phone:block">defense {share(s.def_round_win_rate, s.def_rounds)}</span>
          </span>
        </>
      ),
      tip: `${t.name} on ${mapName(map)}: ${pct(s.round_win_rate, 1)} of ${plural(s.rounds_played, "round")} won.`,
    };
  };
  return (
    <Section id="maps" label="Maps" title="Map by map" aside={<p>Every map that either team played: the share of rounds won, with 50% as the white line, and the maps won and lost. Dashed bars come from fewer than {MIN_ROUNDS} rounds.</p>}>
      <Duels>
        {rows.map((r) => (
          <Duel
            key={r.map}
            figureColumn="16.5rem"
            averageName={null}
            title={
              <span className="inline-flex items-center gap-3">
                <MapSilhouette map={r.map} className="h-8 w-10" />
                <MapLink map={r.map} className="type-wide text-lg" />
              </span>
            }
            left={side(A, r.a, r.map, "us")}
            right={side(B, r.b, r.map, "them")}
          />
        ))}
      </Duels>
      <Note>Few rounds per map, so read this as a hint. &ldquo;Prepare this match&rdquo; at the top of the page tests the difference map by map.</Note>
    </Section>
  );
}

const share = (rate: number | null, n: number) => (n ? `${pct(rate)} of ${num(n)}` : "no rounds");

/* ───────────── strengths and weaknesses ───────────── */

function Strengths({ d }: { d: Comparison }) {
  return (
    <Section id="strengths" label="Strengths" title="Strengths and weaknesses" info={STRENGTH_METHOD} aside={<p>Each team compared with the average of its own circuit for the current filters, not with the other team.</p>}>
      <div className="halves items-start gap-y-9">
        {d.teams.map((t, i) => (
          <TeamStrengths key={t.team_id} t={t} color={i ? "bg-them" : "bg-us"} />
        ))}
      </div>
    </Section>
  );
}

function TeamStrengths({ t, color }: { t: Team; color: string }) {
  const average = averageName(t.baseline_circuit);
  const judged = Object.values(t.round_metrics).some((m) => m.n >= MIN_ROUNDS);
  return (
    <div className="avoid-break min-w-0">
      <h3 className={cn("flex h-13 items-center px-4 text-ink", color)}>
        <span className="type-wide truncate text-2xl tracking-[-0.02em]">{t.name}</span>
      </h3>
      {t.strengths_weaknesses.length ? (
        <ul>
          {t.strengths_weaknesses.map((f) => {
            const good = f.verdict === "strength";
            return (
              <li key={f.metric} className="grid grid-cols-[7.5rem_minmax(0,1fr)_auto] items-center gap-x-4 border-b border-border py-3 phone:grid-cols-[minmax(0,1fr)_auto] phone:gap-y-1.5">
                <StrengthFlag good={good} className="phone:col-span-2" />
                <span className="min-w-0">
                  <b className="block leading-snug font-semibold">{METRIC_LABEL[f.metric] ?? f.label}</b>
                  <span className="block text-sm text-pretty text-muted-foreground">
                    {points(Math.abs(f.delta))} points {good ? "above" : "below"} the {average} ({pct(f.baseline, 1)}), from {plural(f.n, "round")}
                  </span>
                </span>
                <Rate value={f.rate} className="type-figure text-[1.875rem]" />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="border-b border-border py-4 text-sm text-pretty text-muted-foreground">
          {judged ? `Nothing stands out: no metric is clearly above or below the ${average}. That is not a weakness.` : `Too few rounds to judge. A metric needs at least ${MIN_ROUNDS}.`}
        </p>
      )}
    </div>
  );
}

/* ───────────── meetings ───────────── */

function Meetings({ d }: { d: Comparison }) {
  const [A, B] = d.teams;
  const list = d.head_to_head;
  const won = list.filter((m) => m.winner_team_id === A.team_id).length;
  return (
    <Section
      id="meetings"
      label="Head-to-head"
      title="Head-to-head"
      aside={
        list.length > 0 && (
          <>
            <p>
              {A.name} won {num(won)} of {plural(list.length, "series", "series")} against {B.name}. W and L are results from {A.name}&apos;s side.
            </p>
            {list.length > MEETINGS && <MoreLink href={`/matches?team=${encodeURIComponent(A.team_id)}&opponent=${encodeURIComponent(B.team_id)}`}>All {num(list.length)} series</MoreLink>}
          </>
        )
      }
    >
      {list.length ? (
        <MatchList>
          {list.slice(0, MEETINGS).map((m) => (
            <MatchRow key={m.id} m={m} focusTeam={A.team_id} rival={B.team_id} />
          ))}
        </MatchList>
      ) : (
        <EmptyState title="No meetings">These teams have not played each other in the matches of the current filters.</EmptyState>
      )}
    </Section>
  );
}
