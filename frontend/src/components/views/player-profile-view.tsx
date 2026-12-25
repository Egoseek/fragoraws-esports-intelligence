"use client";

import { ArrowDown, ArrowUp, Bot, CircleQuestionMark, Crosshair, Equal, Sparkles } from "lucide-react";
import { Fragment, useState } from "react";
import { ChartFrame, LegendItem, MiniTable } from "@/components/charts/chart-frame";
import { LineTrend } from "@/components/charts/charts";
import { MapLink, ScopedLink, TeamLink } from "@/components/domain/links";
import { Delta, EvidenceBadge, SampleSize, SideDot } from "@/components/kit/badges";
import { BarList } from "@/components/kit/bar-list";
import { DataTable, type Column } from "@/components/kit/data-table";
import { InfoTip } from "@/components/kit/info-tip";
import { IntervalBar, intervalText } from "@/components/kit/interval";
import { PageHeader } from "@/components/kit/page-header";
import { Panel } from "@/components/kit/panel";
import { Segmented } from "@/components/kit/segmented";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { useAgents } from "@/lib/agents";
import { date, num, pct, plural, prettyId, shortDate, side } from "@/lib/format";
import { usePageTitle } from "@/lib/page-title";
import { INK, SERIES } from "@/lib/palette";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { averageName } from "@/lib/teams";
import { cn } from "@/lib/utils";

type Profile = S["PlayerProfile"];
type Tendency = S["Tendency"];

export function PlayerProfileView({ id }: { id: string }) {
  const { params } = useScope();
  const q = useApi<Profile>(`/players/${encodeURIComponent(id)}`, params);
  return (
    <QueryView query={q} loading={<LoadingBlock rows={12} />}>
      {(d) => <PlayerProfile d={d} />}
    </QueryView>
  );
}

function PlayerProfile({ d }: { d: Profile }) {
  usePageTitle(d.player.name);
  const t = d.totals;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow={d.main_role ? `${d.main_role} · player profile` : "Player profile"}
        title={d.player.name}
        description={
          <>
            {d.player.latest_team_id && (
              <>
                Latest team: <TeamLink id={d.player.latest_team_id} name={d.player.latest_team_name} /> ·{" "}
              </>
            )}
            Matches from {date(d.player.first_seen)} to {date(d.player.last_seen)}
            {d.player.other_names.length > 0 && <> · Also played as {d.player.other_names.join(", ")}</>}
            {d.teams.length > 1 && (
              <>
                <br />
                These figures cover {plural(d.teams.length, "team")}:{" "}
                {d.teams.map((x, i) => (
                  <Fragment key={x.team_id}>
                    {i > 0 && ", "}
                    <TeamLink id={x.team_id} name={x.name} /> ({plural(x.rounds, "round")})
                  </Fragment>
                ))}
              </>
            )}
          </>
        }
      >
        {t.operator_rounds > 0 && (
          <Button asChild variant="outline" size="sm">
            <ScopedLink href={`/operator/${d.player.id}`}>
              <Crosshair /> Operator profile
            </ScopedLink>
          </Button>
        )}
        {/* The player only: a team filter would drop the rounds for earlier teams. */}
        <Button asChild variant="outline" size="sm">
          <ScopedLink href={`/utility?player=${d.player.id}`}>
            <Sparkles /> Utility
          </ScopedLink>
        </Button>
        <Button asChild size="sm">
          <ScopedLink href={`/assistant?player=${d.player.id}`}>
            <Bot /> AI tendency report
          </ScopedLink>
        </Button>
      </PageHeader>

      {t.rounds === 0 ? (
        <EmptyState title="No rounds for this player in the current filters">Reset or widen the filters at the top of the page.</EmptyState>
      ) : (
        <>
          <StatGrid>
            <StatTile accent label="Rounds" value={num(t.rounds)} sub={`${num(t.maps_won)} of ${plural(t.maps, "map")} won`} />
            <StatTile label="ADR" value={num(t.adr, 1)} sub="average damage per round" />
            <StatTile
              label="K/D"
              value={num(t.kd, 2)}
              sub={
                <>
                  {num(t.kills)} kills · {num(t.deaths)} deaths
                  <br />
                  {num(t.kpr, 2)} kills per round
                </>
              }
            />
            <StatTile
              label="KAST"
              value={pct(t.kast)}
              sub={
                <>
                  of {plural(t.rounds, "round")}
                  <br />
                  {pct(t.traded_death_pct)} of {plural(t.deaths, "death")} traded
                </>
              }
              info="Share of rounds with a kill, an assist, survival, or a death that a teammate traded within 5 seconds."
            />
            <StatTile label="Opening duels won" value={pct(t.opening_win_rate)} sub={`${num(t.first_kills)} of ${plural(t.first_kills + t.first_deaths, "duel")}`} info="First kills ÷ (first kills + first deaths)." />
            <StatTile
              label="Final-blow headshots"
              value={pct(t.hs_kill_pct)}
              sub={
                <>
                  of {plural(t.kills, "kill")}
                  <br />
                  {pct(t.head_hit_pct)} of all hits were to the head
                </>
              }
              info="Share of kills whose final damage event hit the head. GRID reports damage events rather than bullets, so both numbers differ from the in-game HS%."
            />
          </StatGrid>

          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-2">
            <Tendencies d={d} />
            <div className="flex min-w-0 flex-col gap-4">
              <Form d={d} />
              <Sides d={d} />
            </div>
          </div>

          <Clutches d={d} />

          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-2">
            <AgentPool d={d} />
            <Panel title="Map performance" bodyClassName="pt-2">
              <DataTable
                dense
                rows={d.maps}
                rowKey={(r) => r.map}
                defaultSort="rounds"
                columns={[{ key: "map", header: "Map", sort: (r) => r.map, cell: (r) => <MapLink map={r.map} /> }, ...SPLIT_COLUMNS]}
              />
            </Panel>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
            <Weapons d={d} />
            <Abilities d={d} />
          </div>
        </>
      )}
    </div>
  );
}

/* ───────────── tendencies ───────────── */

/** A gap must reach this part of the role average before the API calls it higher or lower. */
const MIN_GAP = 0.15;
/** Decimals of the figures that are not shares, as in the tables. Every other figure is a share in percent. */
const DECIMALS: Record<string, number | undefined> = { adr: 1, fkpr: 2, fdpr: 2, casts_per_round: 2 };

const DIRECTION = {
  higher: { word: "Higher", icon: ArrowUp, className: "bg-primary/10 text-primary ring-primary/25" },
  lower: { word: "Lower", icon: ArrowDown, className: "bg-primary/10 text-primary ring-primary/25" },
  unclear: { word: "Unclear", icon: CircleQuestionMark, className: "bg-warn/10 text-warn ring-warn/25" },
  similar: { word: "Similar", icon: Equal, className: "text-muted-foreground ring-border" },
} as const;

/** How far the bars reach to each side of the average. All rows share it, so they can be compared. */
function sharedReach(tendencies: Tendency[]): number {
  const gaps = tendencies.flatMap((t) => [t.value, t.low ?? t.value, t.high ?? t.value].map((v) => Math.abs(v / t.peer_value - 1)));
  return Math.min(1, Math.max(0.3, Math.ceil(Math.max(...gaps) * 10) / 10));
}

function Tendencies({ d }: { d: Profile }) {
  const role = d.main_role;
  const average = averageName(d.baseline_circuit);
  const reach = d.tendencies.length ? sharedReach(d.tendencies) : 0;
  const roleRounds = d.agents.filter((a) => a.role === role).reduce((sum, a) => sum + a.rounds, 0);
  return (
    <Panel
      title={role ? `Tendencies vs other ${role}s` : "Tendencies"}
      description={role && `Only maps on ${role} agents count.${d.tendencies.length ? ` The line in the middle of each bar is the ${average} for this role.` : ""}`}
      info={`${role ?? "The main role"} is the role with most of this player's rounds. The average covers every round that anyone played on this role in the same circuit and filters. “Higher” and “Lower” need two things: a gap of at least 15% of the average, and a 90% interval that does not reach the average. “Unclear” is a gap of 15% or more that the interval cannot confirm. The interval treats each map as one unit.`}
      footer={
        d.tendencies.length > 0 && (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <EvidenceBadge kind="observation" /> Measured differences in style, not in quality. Watch the rounds to see why.
          </span>
        )
      }
    >
      {d.tendencies.length ? (
        <>
          <ul>
            {d.tendencies.map((t) => (
              <TendencyRow key={t.metric} t={t} reach={reach} />
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-3 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="relative inline-block h-3 w-7">
                <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-muted-foreground opacity-45" />
                <span className="absolute top-1/2 left-1/2 size-2 -translate-1/2 rounded-full bg-muted-foreground" />
              </span>
              This player and the 90% interval
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="inline-block h-3 w-0.5 rounded-full bg-foreground/75" />
              {average}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="inline-block h-3 w-5 rounded-sm bg-muted" />
              Gap under 15%
            </span>
            <span>
              Bars reach {pct(reach)} to each side. Gaps are relative: 10% above an average of 50% is 55%.
            </span>
          </div>
        </>
      ) : (
        <EmptyState title="Not enough rounds to compare">
          {role ? `This needs at least 100 rounds on the main role. The current filters hold ${num(roleRounds)} on ${role} agents.` : "The role of this player's agents is not known."} Widen the filters at the top of the page.
        </EmptyState>
      )}
    </Panel>
  );
}

function TendencyRow({ t, reach }: { t: Tendency; reach: number }) {
  const { word, icon: Icon, className } = DIRECTION[t.direction];
  const digits = DECIMALS[t.metric];
  const show = (v: number) => (digits === undefined ? pct(v) : num(v, digits));
  // The interval is symmetric, so near the edge it can pass 0 or 100%.
  const range = (low: number, high: number) => (digits === undefined ? intervalText(Math.max(0, low), Math.min(1, high), 0) : `${show(Math.max(0, low))}–${show(high)}`);
  const gap = Math.round(Math.abs(t.relative_diff) * 100);
  return (
    <li className="border-t border-border/60 py-2.5 first:border-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-[13px] font-medium">{t.label}</h3>
        <span className="tabular ml-auto inline-flex items-center gap-2 text-[11px] text-muted-foreground">
          {gap ? `${gap}% ${t.relative_diff > 0 ? "above" : "below"} average` : "at the average"}
          <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold ring-1", className)}>
            <Icon className="size-3" aria-hidden />
            {word}
          </span>
        </span>
      </div>
      <div className="mt-1 flex items-center gap-3">
        <div className="relative min-w-0 flex-1">
          <div aria-hidden className="absolute inset-y-0 rounded-sm bg-muted" style={{ left: `${50 - (50 * MIN_GAP) / reach}%`, right: `${50 - (50 * MIN_GAP) / reach}%` }} />
          <IntervalBar rate={t.value / t.peer_value} low={t.low === null ? null : t.low / t.peer_value} high={t.high === null ? null : t.high / t.peer_value} league={1} domain={[1 - reach, 1 + reach]} />
        </div>
        <span className="tabular w-11 shrink-0 text-right text-[13px] font-semibold">{show(t.value)}</span>
      </div>
      <p className="tabular mt-0.5 text-[11px] text-muted-foreground">
        average {show(t.peer_value)} · {t.low === null || t.high === null ? "too few maps for an interval" : `90% interval ${range(t.low, t.high)}`} · {num(t.n)} {t.unit}
      </p>
      {t.direction === "unclear" && <p className="mt-0.5 text-[11px] text-warn">A large gap, but the sample does not confirm it. It may be chance.</p>}
    </li>
  );
}

/* ───────────── form and sides ───────────── */

const TREND_METRICS = [
  { key: "adr", label: "ADR", fmt: (v: number) => num(v, 0) },
  { key: "kd", label: "K/D", fmt: (v: number) => num(v, 2) },
  { key: "kast", label: "KAST", fmt: (v: number) => pct(v) },
  { key: "fkpr", label: "First kills / round", fmt: (v: number) => num(v, 2) },
] as const;
type TrendKey = (typeof TREND_METRICS)[number]["key"];

function Form({ d }: { d: Profile }) {
  const [metric, setMetric] = useState<TrendKey>("adr");
  const m = TREND_METRICS.find((x) => x.key === metric)!;
  const average = d.totals[metric];
  // "Mar 3" is not a full date when the series cover more than one year.
  const manyYears = new Set(d.trend.map((p) => p.date.slice(0, 4))).size > 1;
  return (
    <Panel
      title="Form by series"
      description="One point per series in the current filters. Hover or tap a point for the opponent and the event."
      action={<Segmented label="Figure in the chart" value={metric} onChange={setMetric} options={TREND_METRICS.map((x): [TrendKey, string] => [x.key, x.label])} />}
    >
      {d.trend.length >= 2 ? (
        <ChartFrame
          legend={<LegendItem dashed color={INK.secondary} label="Average of all these rounds" />}
          chart={
            <LineTrend
              data={d.trend}
              x="date"
              series={[{ key: metric, label: m.label, color: SERIES[0] }]}
              fmt={m.fmt}
              xFmt={(v) => (manyYears ? date(String(v)) : shortDate(String(v)))}
              tipLabel={(p) => (
                <>
                  vs {p.opponent ?? "unknown opponent"}
                  <span className="block font-normal text-muted-foreground">{p.event}</span>
                  <span className="block font-normal text-muted-foreground">
                    {date(p.date)} · {plural(p.rounds, "round")}
                  </span>
                </>
              )}
              reference={average === null ? undefined : { value: average, label: "Avg" }}
              height={260}
            />
          }
          table={
            <MiniTable
              head={["Series", "Rounds", "ADR", "K/D", "KAST", "FK/R"]}
              rows={d.trend.map((p) => [
                <div key={p.series_id}>
                  <ScopedLink href={`/matches/${p.series_id}`} className="font-medium hover:text-primary hover:underline">
                    {date(p.date)} vs {p.opponent ?? "unknown opponent"}
                  </ScopedLink>
                  <div className="text-[11px] text-muted-foreground">{p.event}</div>
                </div>,
                num(p.rounds),
                num(p.adr, 1),
                num(p.kd, 2),
                pct(p.kast),
                num(p.fkpr, 2),
              ])}
            />
          }
        />
      ) : (
        <EmptyState title="Only one series in the current filters">A trend needs at least two. Widen the filters at the top of the page.</EmptyState>
      )}
    </Panel>
  );
}

function Sides({ d }: { d: Profile }) {
  return (
    <Panel title="Attack vs defense">
      <div className="grid grid-cols-2 gap-3">
        {d.sides
          .filter((s) => s.side)
          .map((s) => (
            <div key={s.side} className="rounded-lg bg-muted/40 p-3 ring-1 ring-border">
              <div className="mb-2 flex flex-wrap items-center gap-x-1.5 text-xs font-semibold">
                <SideDot side={s.side} /> {side(s.side)}
                <span className="tabular ml-auto text-[11px] font-normal text-muted-foreground">{plural(s.rounds, "round")}</span>
              </div>
              <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 text-xs">
                <dt className="text-muted-foreground">ADR</dt>
                <dd className="tabular text-right">{num(s.adr, 1)}</dd>
                <dt className="text-muted-foreground">K/D</dt>
                <dd className="tabular text-right">{num(s.kd, 2)}</dd>
                <dt className="text-muted-foreground">KAST</dt>
                <dd className="tabular text-right">{pct(s.kast)}</dd>
                <dt className="text-muted-foreground">Rounds won</dt>
                <dd className="tabular text-right">{pct(s.round_win_rate)}</dd>
                <dt className="text-muted-foreground">With an Operator</dt>
                <dd className="tabular text-right">{pct(s.operator_round_share)}</dd>
              </dl>
            </div>
          ))}
      </div>
    </Panel>
  );
}

/* ───────────── clutches ───────────── */

function Clutches({ d }: { d: Profile }) {
  return (
    <Panel
      className="w-full"
      title="Clutches"
      description="Win rate when left as the last player on a team, by opponents alive at that moment"
      info="Counted once per round, when this player becomes the last one alive. 1vX uses the opponents alive at that moment. Won means the team won the round. Compare with the average in the table, not with 50%: it covers all players of the same circuit in the current filters. A verdict needs at least 20 situations."
    >
      {d.clutch.every((row) => row.player.n === 0) ? (
        <EmptyState title="No clutch situations in the current filters">This player was never the last one alive in these rounds. Widen the filters at the top of the page.</EmptyState>
      ) : (
        <DataTable
          dense
          rows={d.clutch}
          rowKey={(row) => String(row.opponents)}
          columns={[
            { key: "situation", header: "Situation", sort: (row) => row.opponents, cell: (row) => `1v${row.opponents}` },
            { key: "won", header: "Won", align: "right", sort: (row) => row.player.successes, cell: (row) => `${num(row.player.successes)} of ${num(row.player.n)}` },
            { key: "win-rate", header: "Win rate", align: "right", sort: (row) => row.player.rate, cell: (row) => pct(row.player.rate, 1) },
            {
              key: "average",
              header: averageName(d.baseline_circuit),
              align: "right",
              sort: (row) => row.league.rate,
              cell: (row) => (
                <>
                  {pct(row.league.rate, 1)} <span className="text-[11px] text-muted-foreground">of {num(row.league.n)}</span>
                </>
              ),
            },
            { key: "sample", header: "Sample", align: "right", sort: (row) => row.player.n, cell: (row) => <SampleSize n={row.player.n} unit="clutches" /> },
            { key: "verdict", header: "Compared with average", cell: (row) => <ClutchVerdict row={row} /> },
          ]}
        />
      )}
    </Panel>
  );
}

function ClutchVerdict({ row }: { row: S["ClutchRate"] }) {
  if (row.opponents >= 4)
    return (
      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
        Too rare to judge
        <InfoTip label={`Why 1v${row.opponents} is not judged`}>
          {row.league.rate ? `Only about 1 in ${num(Math.round(1 / row.league.rate))} of these situations is won.` : "These situations are almost never won."} A single win would already look like a big difference, so no player has a large enough sample.
        </InfoTip>
      </span>
    );
  if (row.verdict === "above" || row.verdict === "below")
    return (
      <Delta value={row.verdict === "above" ? 1 : -1} className="text-[13px]">
        {row.verdict === "above" ? "Above average" : "Below average"}
      </Delta>
    );
  return <span className="text-muted-foreground">{row.verdict === "insufficient" ? "Too few situations" : "No clear difference"}</span>;
}

/* ───────────── agents, weapons, abilities ───────────── */

/** What the agent table and the map table have in common. */
const SPLIT_COLUMNS: Column<S["AgentStats"] | S["MapPlayerStats"]>[] = [
  { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => num(r.rounds) },
  { key: "win", header: "Maps won", align: "right", sort: (r) => r.win_rate, cell: (r) => `${num(r.maps_won)} of ${num(r.maps)} (${pct(r.win_rate)})` },
  { key: "adr", header: "ADR", align: "right", sort: (r) => r.adr, cell: (r) => num(r.adr, 1) },
  { key: "kd", header: "K/D", align: "right", sort: (r) => r.kd, cell: (r) => num(r.kd, 2) },
  { key: "kast", header: "KAST", align: "right", sort: (r) => r.kast, cell: (r) => pct(r.kast) },
  { key: "fkpr", header: "FK/R", align: "right", sort: (r) => r.fkpr, cell: (r) => num(r.fkpr, 2) },
];

function AgentPool({ d }: { d: Profile }) {
  const agents = useAgents();
  const name = (r: S["AgentStats"]) => r.agent_name ?? (r.agent_id ? agents.name(r.agent_id) : "Unknown agent");
  return (
    <Panel title="Agent pool" bodyClassName="pt-2">
      <DataTable
        dense
        rows={d.agents}
        rowKey={(r) => r.agent_id ?? "none"}
        defaultSort="rounds"
        columns={[{ key: "agent", header: "Agent", sort: name, cell: (r) => <span className="font-medium">{name(r)}</span> }, ...SPLIT_COLUMNS]}
      />
    </Panel>
  );
}

/** Rows in the weapon and ability lists. */
const TOP = 8;

function Weapons({ d }: { d: Profile }) {
  const { kills } = d.totals;
  return (
    <Panel title="Weapons" description={`${d.weapons.length > TOP ? `The ${TOP} weapons with most kills` : "Kills by weapon"} (final blow), and their share of all ${plural(kills, "kill")}`}>
      {d.weapons.length ? (
        <BarList
          rows={d.weapons.slice(0, TOP).map((w) => ({
            key: w.weapon,
            label: prettyId(w.weapon),
            sub: `${pct(w.kills ? w.headshots / w.kills : null)} final-blow HS · ${w.first_kills} FK`,
            title: `${prettyId(w.weapon)}: ${plural(w.kills, "kill")}, ${num(w.headshots)} with a final blow to the head, ${plural(w.first_kills, "first kill")}`,
            value: w.kills,
            // One width for all rows, so that the bars have the same scale.
            display: (
              <span className="inline-block w-20">
                {num(w.kills)} <span className="inline-block w-9 text-[11px] font-normal text-muted-foreground">{pct(w.kills / kills, 1)}</span>
              </span>
            ),
          }))}
        />
      ) : (
        <EmptyState title="No kills in the current filters" />
      )}
    </Panel>
  );
}

function Abilities({ d }: { d: Profile }) {
  const agents = useAgents();
  const top = d.abilities.slice(0, TOP).sort((a, b) => (b.per_round ?? 0) - (a.per_round ?? 0));
  return (
    <Panel title="Abilities" description={`Casts per round played on that agent, from the buy phase until the round is decided.${d.abilities.length > TOP ? ` The ${TOP} abilities with most casts.` : ""}`}>
      {top.length ? (
        <BarList
          rows={top.map((a) => ({
            key: `${a.agent_id}-${a.ability}`,
            label: prettyId(a.ability),
            sub: `${agents.name(a.agent_id)} · ${plural(a.casts, "cast")}`,
            value: a.per_round,
            display: num(a.per_round, 2),
          }))}
        />
      ) : (
        <EmptyState title="No ability casts in the current filters" />
      )}
    </Panel>
  );
}
