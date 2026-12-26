"use client";

import { Fragment, useState, type ReactNode } from "react";
import { ChartFrame, LegendItem, MiniTable } from "@/components/charts/chart-frame";
import { LineTrend } from "@/components/charts/charts";
import { MapSilhouette } from "@/components/charts/map-shape";
import { MapLink, ScopedLink, TeamLink } from "@/components/domain/links";
import { PlayerBoard, peersName, playerActions } from "@/components/domain/player-board";
import { PhoneActions } from "@/components/domain/team-board";
import { EvidenceBadge, Flag } from "@/components/kit/badges";
import { BarList } from "@/components/kit/bar-list";
import { TitleBoard } from "@/components/kit/board";
import { DataTable, type Column } from "@/components/kit/data-table";
import { Duel, Duels } from "@/components/kit/duel";
import { Rate } from "@/components/kit/figure";
import { InfoTip } from "@/components/kit/info-tip";
import { intervalText } from "@/components/kit/interval";
import { Note, Panel } from "@/components/kit/panel";
import { Section, Sections } from "@/components/kit/sections";
import { Segmented } from "@/components/kit/segmented";
import { Spread } from "@/components/kit/spread";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, ErrorState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Tally } from "@/components/kit/tally";
import { Desk, PageBody } from "@/components/shell/desk";
import { Button } from "@/components/ui/button";
import { useAddress } from "@/lib/address";
import { useAgents } from "@/lib/agents";
import type { S } from "@/lib/api";
import { date, num, pct, plural, prettyId, shortDate, title } from "@/lib/format";
import { usePageTitle } from "@/lib/page-title";
import { INK, SERIES } from "@/lib/palette";
import { useApi, useFilters, useOurs } from "@/lib/queries";
import { SCOPE_KEYS, useScope } from "@/lib/scope";
import { averageName } from "@/lib/teams";
import { tip } from "@/lib/tip";

type Profile = S["PlayerProfile"];
type Tendency = S["Tendency"];
type Tone = "us" | "them";

export function PlayerProfileView() {
  const id = useAddress("playerId");
  const { params } = useScope();
  const filters = useFilters();
  const query = useApi<Profile>(`/players/${encodeURIComponent(id)}`, params);
  // After a change of the player, the query still holds the last one for a moment.
  const d = query.data?.player.id === id ? query.data : undefined;
  const listed = filters.data?.players.find((p) => p.id === id);
  const teamId = d?.player.latest_team_id ?? listed?.team_id;
  const tone: Tone = useOurs().has(teamId ?? "") ? "us" : "them";
  const name = d?.player.name ?? listed?.name;
  usePageTitle(name);

  if (query.error && !d)
    return (
      <Sections>
        <TitleBoard title="Player profile" />
        <Desk />
        <PageBody className="pt-10">
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        </PageBody>
      </Sections>
    );
  return (
    <Sections>
      <PlayerBoard player={{ id, name: name ?? "", teamId, teamName: d?.player.latest_team_name ?? listed?.team_name }} d={d} />
      <Desk />
      <PageBody>
        <PhoneActions actions={playerActions(id, d?.totals.operator_rounds)} />
        <QueryView query={query} loading={<LoadingBlock rows={14} className="mt-10" />} className={query.data ? undefined : "mt-10"}>
          {(p) => <PlayerProfile d={p} tone={tone} />}
        </QueryView>
      </PageBody>
    </Sections>
  );
}

function PlayerProfile({ d, tone }: { d: Profile; tone: Tone }) {
  const { setParams } = useScope();
  if (d.totals.rounds === 0)
    return (
      <EmptyState title={`No rounds of ${d.player.name} with the current filters`} className="mt-10">
        <p>
          The data has matches of this player from {date(d.player.first_seen)} to {date(d.player.last_seen)}. Widen the filters in the strip above.
        </p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setParams(Object.fromEntries(SCOPE_KEYS.map((k) => [k, null])))}>
          Remove all filters
        </Button>
      </EmptyState>
    );
  return (
    <>
      <Numbers d={d} />
      <Style d={d} tone={tone} />
      <Form d={d} tone={tone} />
      <Sides d={d} />
      <Clutches d={d} tone={tone} />
      <AgentsAndMaps d={d} />
      <Tools d={d} />
    </>
  );
}

/* ───────────── the numbers ───────────── */

function Numbers({ d }: { d: Profile }) {
  const t = d.totals;
  const names = new Intl.ListFormat("en");
  const lines = (...parts: ReactNode[]) => parts.map((p, i) => <span key={i} className="block">{p}</span>);
  return (
    <Section id="numbers" label="Numbers">
      <StatGrid big>
        <StatTile label="Rounds" value={num(t.rounds)} sub={lines(`${num(t.maps_won)} of ${plural(t.maps, "map")} won`)} />
        <StatTile label="ADR" value={num(t.adr, 1)} sub={lines("average damage per round", `${num(t.assists)} assists`)} />
        <StatTile label="K/D" value={num(t.kd, 2)} sub={lines(`${num(t.kills)} kills, ${num(t.deaths)} deaths`, `${num(t.kpr, 2)} kills per round`)} />
        <StatTile
          label="KAST"
          value={<Rate value={t.kast} digits={0} />}
          sub={lines(`of ${plural(t.rounds, "round")}`, `${pct(t.traded_death_pct)} of ${plural(t.deaths, "death")} traded`)}
          info="Share of rounds with a kill, an assist, survival, or a death that a teammate traded within 5 seconds."
        />
        <StatTile label="Opening duels won" value={<Rate value={t.opening_win_rate} digits={0} />} sub={lines(`${num(t.first_kills)} of ${plural(t.first_kills + t.first_deaths, "duel")}`)} info="First kills ÷ (first kills + first deaths)." />
        <StatTile
          label="Final-blow headshots"
          value={<Rate value={t.hs_kill_pct} digits={0} />}
          sub={lines(`of ${plural(t.kills, "kill")}`, `${pct(t.head_hit_pct)} of all hits were to the head`)}
          info="Share of kills whose final damage event hit the head. GRID reports damage events rather than bullets, so both numbers differ from the in-game HS%."
        />
      </StatGrid>
      {(d.teams.length > 1 || d.player.other_names.length > 0) && (
        <p className="mt-6 max-w-[92ch] text-sm text-pretty text-muted-foreground">
          {d.teams.length > 1 && (
            <>
              These figures cover {plural(d.teams.length, "team")}:{" "}
              {d.teams.map((x, i) => (
                <Fragment key={x.team_id}>
                  {i > 0 && ", "}
                  <TeamLink id={x.team_id} name={x.name} /> ({plural(x.rounds, "round")})
                </Fragment>
              ))}
              .{" "}
            </>
          )}
          {d.player.other_names.length > 0 && <>Also played as {names.format(d.player.other_names)}.</>}
        </p>
      )}
    </Section>
  );
}

/* ───────────── style ───────────── */

/** A gap must reach this part of the role average before the API calls it higher or lower. */
const MIN_GAP = 0.15;
/** Decimals of the figures that are not shares, as in the tables. Every other figure is a share in percent. */
const DECIMALS: Record<string, number | undefined> = { adr: 1, fkpr: 2, fdpr: 2, casts_per_round: 2 };
/** Shorter than the label of the API, which stands behind the "i". */
const SHORT: Record<string, string | undefined> = { casts_per_round: "Ability casts per round", traded_death_pct: "Deaths that were traded", hs_kill_pct: "Final-blow headshots", opening_win_rate: "Opening duels won", adr: "Damage per round" };

const DIRECTION: Record<Tendency["direction"], ReactNode> = {
  higher: <Flag sign="up">Higher</Flag>,
  lower: <Flag sign="down">Lower</Flag>,
  unclear: (
    <span tabIndex={0} {...tip("A large gap, but the sample does not confirm it. It may be chance.")}>
      <Flag tone="open" sign="caution">
        Unclear
      </Flag>
    </span>
  ),
  similar: <span className="text-faint">Similar</span>,
};

function Style({ d, tone }: { d: Profile; tone: Tone }) {
  const role = d.main_role;
  const roleRounds = d.agents.filter((a) => a.role === role).reduce((sum, a) => sum + a.rounds, 0);
  const lit = (t: Tendency) => t.direction === "higher" || t.direction === "lower";
  const peers = peersName(d);
  return (
    <Section
      id="style"
      label="Style"
      title={role ? `Against other ${role}s` : "Style"}
      info={`${role ?? "The main role"} is the role with most of this player's rounds. The average covers every round that anyone played on this role in the same circuit and filters. “Higher” and “Lower” need two things: a gap of at least 15% of the average, and a 90% interval that does not reach the average. “Unclear” is a gap of 15% or more that the interval cannot confirm. The interval treats each map as one unit.`}
      aside={
        d.tendencies.length > 0 && (
          <>
            <p>
              Only maps on {role} agents count. The white line is the average of {peers}, the quiet band around it a gap under 15%. Each box is a 90% interval, filled when the gap is clear. Gaps are relative: 10% above an average of 50% is 55%.
            </p>
            <p>
              <EvidenceBadge kind="observation">differences in style, not in quality</EvidenceBadge>
            </p>
          </>
        )
      }
    >
      {d.tendencies.length ? (
        <Spread
          name={d.player.name}
          average={peers}
          tone={tone}
          verb="higher"
          gap="Gap"
          counts="Sample"
          band={MIN_GAP}
          rows={[...d.tendencies]
            .sort((a, b) => Number(lit(b)) - Number(lit(a)))
            .map((t) => {
              const digits = DECIMALS[t.metric];
              const show = (v: number) => (digits === undefined ? pct(v) : num(v, digits));
              // The interval is symmetric, so near the edge it can pass 0 or 100%.
              const range = t.low === null || t.high === null ? null : digits === undefined ? intervalText(Math.max(0, t.low), Math.min(1, t.high), 0) : `${show(Math.max(0, t.low))}–${show(t.high)}`;
              const gap = Math.round(Math.abs(t.relative_diff) * 100);
              return {
                key: t.metric,
                label: SHORT[t.metric] ?? t.label,
                info: `${t.label}. ${range ? `90% interval ${range}.` : "Too few maps for an interval."}`,
                rate: t.value / t.peer_value,
                low: t.low === null ? null : t.low / t.peer_value,
                high: t.high === null ? null : t.high / t.peer_value,
                average: 1,
                display: digits === undefined ? <Rate value={t.value} digits={0} /> : num(t.value, digits),
                averageDisplay: show(t.peer_value),
                gapDisplay: gap ? `${t.relative_diff > 0 ? "+" : "−"}${gap}%` : "0%",
                count: `${num(t.n)} ${t.unit.replace("opening duels", "duels")}`,
                lit: lit(t),
                verdict: DIRECTION[t.direction],
                tip: `${t.label}: ${show(t.value)}${range ? `, 90% interval ${range}` : ", too few maps for an interval"}. Average of ${peers}: ${show(t.peer_value)}.`,
              };
            })}
        />
      ) : (
        <EmptyState title="Not enough rounds to compare">
          {role ? `This needs at least 100 rounds on the main role. The current filters hold ${num(roleRounds)} on ${role} agents.` : "The role of this player's agents is not known."} Widen the filters in the strip above.
        </EmptyState>
      )}
    </Section>
  );
}

/* ───────────── form and sides ───────────── */

const TREND_METRICS = [
  { key: "adr", label: "ADR", fmt: (v: number) => num(v, 0) },
  { key: "kd", label: "K/D", fmt: (v: number) => num(v, 2) },
  { key: "kast", label: "KAST", fmt: (v: number) => pct(v) },
  { key: "fkpr", label: "First kills per round", fmt: (v: number) => num(v, 2) },
] as const;
type TrendKey = (typeof TREND_METRICS)[number]["key"];

function Form({ d, tone }: { d: Profile; tone: Tone }) {
  const [metric, setMetric] = useState<TrendKey>("adr");
  const m = TREND_METRICS.find((x) => x.key === metric)!;
  const average = d.totals[metric];
  // "Mar 3" is not a full date when the series cover more than one year.
  const manyYears = new Set(d.trend.map((p) => p.date.slice(0, 4))).size > 1;
  return (
    <Section
      id="form"
      label="Form"
      title="Form by series"
      aside={
        <>
          <p>One point per series in the current filters. Hover or tap a point for the opponent and the event.</p>
          <Segmented label="Figure in the chart" value={metric} onChange={setMetric} options={TREND_METRICS.map((x): [TrendKey, string] => [x.key, x.label])} className="no-print mt-1" />
        </>
      }
    >
      {d.trend.length >= 2 ? (
        <ChartFrame
          legend={<LegendItem line color={INK.primary} label="Average of all these rounds" />}
          chart={
            <LineTrend
              data={d.trend}
              x="date"
              series={[{ key: metric, label: m.label, color: SERIES[tone === "us" ? 0 : 1] }]}
              fmt={m.fmt}
              xFmt={(v) => (manyYears ? date(String(v)) : shortDate(String(v)))}
              tipLabel={(p) => (
                <>
                  vs {p.opponent ?? "unknown opponent"}
                  <span className="block font-normal">{p.event}</span>
                  <span className="block font-normal">
                    {date(p.date)}, {plural(p.rounds, "round")}
                  </span>
                </>
              )}
              reference={average === null ? undefined : { value: average, label: "Avg" }}
              height={300}
            />
          }
          table={
            <MiniTable
              head={["Series", "Rounds", "ADR", "K/D", "KAST", "FK/R"]}
              rows={d.trend.map((p) => [
                <div key={p.series_id}>
                  <ScopedLink href={`/matches/${p.series_id}`} className="font-semibold underline-offset-3 hover:underline">
                    {date(p.date)} vs {p.opponent ?? "unknown opponent"}
                  </ScopedLink>
                  <div className="text-xs text-muted-foreground">{p.event}</div>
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
        <EmptyState title="Only one series in the current filters">A trend needs at least two. Widen the filters in the strip above.</EmptyState>
      )}
    </Section>
  );
}

const SIDE_ROWS: { key: "adr" | "kd" | "kast" | "round_win_rate" | "operator_round_share"; label: string; note: string; show: (v: number | null) => string }[] = [
  { key: "adr", label: "ADR", note: "average damage per round", show: (v) => num(v, 1) },
  { key: "kd", label: "K/D", note: "kills per death", show: (v) => num(v, 2) },
  { key: "kast", label: "KAST", note: "of the rounds", show: (v) => pct(v) },
  { key: "round_win_rate", label: "Rounds won", note: "by the team", show: (v) => pct(v) },
  { key: "operator_round_share", label: "With an Operator", note: "of the rounds", show: (v) => pct(v) },
];

function Sides({ d }: { d: Profile }) {
  const attack = d.sides.find((s) => s.side === "attacker");
  const defense = d.sides.find((s) => s.side === "defender");
  if (!attack && !defense) return null;
  return (
    <Section id="sides" label="Sides" title="Attack and defense" aside={<p>The same numbers for the rounds on attack and on defense. In each row, the longer bar is the higher number.</p>}>
      <Tally
        left={`Attack, ${plural(attack?.rounds ?? 0, "round")}`}
        right={`Defense, ${plural(defense?.rounds ?? 0, "round")}`}
        tones={["attack", "defense"]}
        rows={SIDE_ROWS.map((r) => {
          const [a, b] = [attack?.[r.key] ?? null, defense?.[r.key] ?? null];
          const most = Math.max(a ?? 0, b ?? 0) || 1;
          return { key: r.key, label: r.label, left: (a ?? 0) / most, right: (b ?? 0) / most, leftText: r.show(a), rightText: r.show(b), note: r.note };
        })}
      />
    </Section>
  );
}

/* ───────────── clutches ───────────── */

/** The API judges a rate from this many situations on. */
const MIN_CLUTCHES = 20;

function Clutches({ d, tone }: { d: Profile; tone: Tone }) {
  const average = averageName(d.baseline_circuit);
  return (
    <Section
      id="clutches"
      title="Clutches"
      info="Counted once per round, when this player becomes the last one alive. 1vX uses the opponents alive at that moment. Won means the team won the round. Compare with the average on the right, not with 50%: it covers all players of the same circuit in the current filters. A verdict needs at least 20 situations."
      aside={
        <p>
          Win rate when left as the last player on a team, by opponents alive at that moment. {d.player.name} to the left, the {average} to the right.
        </p>
      }
    >
      {d.clutch.every((row) => row.player.n === 0) ? (
        <EmptyState title="No clutch situations in the current filters">This player was never the last one alive in these rounds. Widen the filters in the strip above.</EmptyState>
      ) : (
        <>
          <Duels>
            {d.clutch.map((row) => {
              const clear = row.verdict === "above" || row.verdict === "below";
              return (
                <Duel
                  key={row.opponents}
                  lit={clear}
                  averageName={null}
                  title={`1v${row.opponents}`}
                  left={{
                    tone,
                    rate: row.player.n ? row.player.rate : null,
                    lit: clear,
                    few: row.player.n < MIN_CLUTCHES,
                    count: row.player.n ? `${num(row.player.successes)} of ${plural(row.player.n, "clutch", "clutches")}` : "never",
                    tip: row.player.n ? `${d.player.name}, 1v${row.opponents}: won ${num(row.player.successes)} of ${num(row.player.n)} (${pct(row.player.rate, 1)}).` : undefined,
                  }}
                  right={{
                    tone: "average",
                    rate: row.league.rate,
                    count: `${num(row.league.successes)} of ${num(row.league.n)}`,
                    tip: `${title(average)}, 1v${row.opponents}: won ${num(row.league.successes)} of ${num(row.league.n)} (${pct(row.league.rate, 1)}).`,
                  }}
                  verdict={<ClutchVerdict row={row} />}
                />
              );
            })}
          </Duels>
          <Note>Dashed bars come from fewer than {MIN_CLUTCHES} clutches: too few to trust the rate.</Note>
        </>
      )}
    </Section>
  );
}

function ClutchVerdict({ row }: { row: S["ClutchRate"] }) {
  if (row.opponents >= 4)
    return (
      <span className="inline-flex items-center gap-1 text-faint">
        Too rare to judge
        <InfoTip label={`Why 1v${row.opponents} is not judged`}>
          {row.league.rate ? `Only about 1 in ${num(Math.round(1 / row.league.rate))} of these situations is won.` : "These situations are almost never won."} A single win would already look like a big difference, so no player has a large enough sample.
        </InfoTip>
      </span>
    );
  if (row.verdict === "above" || row.verdict === "below") {
    const above = row.verdict === "above";
    return (
      <Flag tone={above ? "good" : "bad"} sign={above ? "up" : "down"}>
        {above ? "Above average" : "Below average"}
      </Flag>
    );
  }
  return <span className="text-faint">{row.verdict === "insufficient" ? "Too few situations" : "No clear difference"}</span>;
}

/* ───────────── agents, maps, weapons, abilities ───────────── */

/** What the agent table and the map table have in common. */
const SPLIT_COLUMNS: Column<S["AgentStats"] | S["MapPlayerStats"]>[] = [
  { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => num(r.rounds) },
  {
    key: "win",
    header: "Maps won",
    align: "right",
    sort: (r) => r.win_rate,
    cell: (r) => (
      <>
        {num(r.maps_won)} of {num(r.maps)} <span className="inline-block min-w-10 text-xs text-muted-foreground">{pct(r.win_rate)}</span>
      </>
    ),
  },
  { key: "adr", header: "ADR", align: "right", sort: (r) => r.adr, cell: (r) => <span className="type-figure text-[1.625rem]">{num(r.adr, 1)}</span> },
  { key: "kd", header: "K/D", align: "right", sort: (r) => r.kd, cell: (r) => num(r.kd, 2) },
  { key: "kast", header: "KAST", align: "right", sort: (r) => r.kast, cell: (r) => pct(r.kast) },
  { key: "fkpr", header: "FK/R", align: "right", sort: (r) => r.fkpr, cell: (r) => num(r.fkpr, 2) },
];

function AgentsAndMaps({ d }: { d: Profile }) {
  const agents = useAgents();
  const name = (r: S["AgentStats"]) => r.agent_name ?? (r.agent_id ? agents.name(r.agent_id) : "Unknown agent");
  return (
    <Section id="agents" label="Agents and maps" title="Agents and maps" aside={<p>What this player plays, where, and with which result. The most rounds stand first.</p>}>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-[calc(var(--g)*2)] gap-y-11 xl:grid-cols-2">
        <Panel title="Agent pool">
          <DataTable
            dense
            caption={`Agents of ${d.player.name}`}
            rows={d.agents}
            rowKey={(r) => r.agent_id ?? "none"}
            defaultSort="rounds"
            columns={[
              {
                key: "agent",
                header: "Agent",
                sort: name,
                className: "h-13",
                cell: (r) => (
                  <>
                    <b className="type-wide block text-[0.9375rem] leading-tight">{name(r)}</b>
                    {r.role && <span className="block text-xs leading-tight text-muted-foreground">{r.role}</span>}
                  </>
                ),
              },
              ...SPLIT_COLUMNS,
            ]}
          />
        </Panel>
        <Panel title="Map performance">
          <DataTable
            dense
            caption={`Maps of ${d.player.name}`}
            rows={d.maps}
            rowKey={(r) => r.map}
            defaultSort="rounds"
            columns={[
              {
                key: "map",
                header: "Map",
                sort: (r) => r.map,
                className: "h-13",
                cell: (r) => (
                  <span className="flex items-center gap-3">
                    <MapSilhouette map={r.map} className="h-8 w-10" />
                    <MapLink map={r.map} className="type-wide text-[0.9375rem]" />
                  </span>
                ),
              },
              ...SPLIT_COLUMNS,
            ]}
          />
        </Panel>
      </div>
    </Section>
  );
}

/** Rows in the weapon and ability lists. */
const TOP = 8;

function Tools({ d }: { d: Profile }) {
  const agents = useAgents();
  const { kills } = d.totals;
  const casts = d.abilities.slice(0, TOP).sort((a, b) => (b.per_round ?? 0) - (a.per_round ?? 0));
  return (
    <Section id="tools" label="Weapons" title="Weapons and abilities">
      <div className="halves items-start gap-y-11">
        <Panel title="Weapons" description={`${d.weapons.length > TOP ? `The ${TOP} weapons with most kills` : "Kills by weapon"} (final blow), and their share of all ${plural(kills, "kill")}`}>
          {d.weapons.length ? (
            <BarList
              wide
              rows={d.weapons.slice(0, TOP).map((w) => ({
                key: w.weapon,
                label: prettyId(w.weapon),
                sub: `${pct(w.kills ? w.headshots / w.kills : null)} to the head, ${plural(w.first_kills, "first kill")}`,
                title: `${prettyId(w.weapon)}: ${plural(w.kills, "kill")}, ${num(w.headshots)} with a final blow to the head, ${plural(w.first_kills, "first kill")}`,
                value: w.kills,
                // One width for all rows, so that the bars have the same scale.
                display: (
                  <span className="inline-block w-24">
                    {num(w.kills)} <span className="inline-block w-12 text-xs font-normal text-muted-foreground [font-stretch:100%]">{pct(w.kills / kills, 1)}</span>
                  </span>
                ),
              }))}
            />
          ) : (
            <EmptyState title="No kills in the current filters" />
          )}
        </Panel>
        <Panel title="Abilities" description={`Casts per round played on that agent, from the buy phase until the round is decided.${d.abilities.length > TOP ? ` The ${TOP} abilities with most casts.` : ""}`}>
          {casts.length ? (
            <BarList
              rows={casts.map((a) => ({
                key: `${a.agent_id}-${a.ability}`,
                label: prettyId(a.ability),
                sub: `${agents.name(a.agent_id)}, ${plural(a.casts, "cast")}`,
                value: a.per_round,
                display: num(a.per_round, 2),
              }))}
            />
          ) : (
            <EmptyState title="No ability casts in the current filters" />
          )}
        </Panel>
      </div>
    </Section>
  );
}
