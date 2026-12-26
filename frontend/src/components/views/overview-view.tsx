"use client";

import type { CSSProperties } from "react";
import { MapSilhouette } from "@/components/charts/map-shape";
import { AgentColumns } from "@/components/domain/agent-columns";
import { AnalysisTeaser } from "@/components/domain/analysis-door";
import { HomeBoard, NextOpponentLoading, SecondTeam } from "@/components/domain/home-board";
import { LatestMatch } from "@/components/domain/latest-match";
import { MoreLink, NameCell, ScopedLink, TeamLink } from "@/components/domain/links";
import { MatchList, MatchRow } from "@/components/domain/match-row";
import { StrengthFlag } from "@/components/kit/badges";
import { TitleBoard } from "@/components/kit/board";
import { DataTable } from "@/components/kit/data-table";
import { Duel, Duels } from "@/components/kit/duel";
import { Count, Rate } from "@/components/kit/figure";
import { InfoTip } from "@/components/kit/info-tip";
import { InsightHeads } from "@/components/kit/insight";
import { intervalText, RateBar } from "@/components/kit/interval";
import { Panel } from "@/components/kit/panel";
import { Section, Sections } from "@/components/kit/sections";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, QueryView } from "@/components/kit/states";
import { SeamHead } from "@/components/kit/tally";
import { Desk, PageBody, PageLoading } from "@/components/shell/desk";
import type { S } from "@/lib/api";
import { mapName, num, pct, plural } from "@/lib/format";
import { STRENGTH_METHOD } from "@/lib/metrics";
import { useOutlines } from "@/lib/outlines";
import { roundsHref } from "@/lib/prep";
import { useApi, useFilters } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { averageName, circuitName, homeTeams, resultsOf } from "@/lib/teams";
import { tip } from "@/lib/tip";
import { cn } from "@/lib/utils";

type Overview = S["OverviewOut"];
type Profile = S["TeamProfile"];

const TITLE = "Prepare the next match";

/** The question stands there before the data does. */
export function OverviewLoading() {
  return <PageLoading title={TITLE} size="profile" left="us" right={{ tone: "plain", children: <NextOpponentLoading /> }} />;
}

export function OverviewView() {
  const { scope, params, searchParams, setParams } = useScope();
  const filters = useFilters();
  const homes = homeTeams(filters.data?.teams ?? []);
  // The team on the board: the one in the address, or the first one that plays in the chosen circuit.
  const team = homes.find((t) => t.id === searchParams.get("us")) ?? homes.find((t) => scope.circuit === "all" || t.circuit === scope.circuit) ?? homes[0];
  const other = homes.find((t) => t.id !== team?.id);
  const profile = useApi<Profile>(team ? `/teams/${encodeURIComponent(team.id)}` : null, params);
  const second = useApi<Profile>(other ? `/teams/${encodeURIComponent(other.id)}` : null, params);
  const overview = useApi<Overview>("/overview", params);
  // After a swap, the query still holds the other team for a moment.
  const d = profile.data?.team.id === team?.id ? profile.data : undefined;

  if (filters.data && !filters.data.teams.length)
    return (
      <Sections>
        <TitleBoard title="No match data yet">
          <p>The database is empty. The README explains how to load the match data or the fictional sample.</p>
        </TitleBoard>
        <Desk />
      </Sections>
    );
  return (
    <Sections>
      <HomeBoard team={team} d={d} />
      {other && <SecondTeam team={other} d={second.data?.team.id === other.id ? second.data : undefined} onSwap={() => setParams({ us: other.id })} />}
      <Desk />
      <PageBody>
        {profile.error && !d ? null : d && d.summary.maps > 0 && <OurTeam d={d} />}
        <QueryView
          query={overview}
          className="mt-[clamp(3rem,5vw,5.25rem)]"
          isEmpty={(o) => o.kpis.games === 0}
          empty={
            <EmptyState title="No games in the current filters" className="mt-9">
              Widen the dates or reset the filters.{!scope.include_invalid && " Some events only have games that are marked invalid: choose “Invalid games too” in the filters to see them."}
            </EmptyState>
          }
        >
          {(o) => <AllTeams d={o} withInvalid={!!scope.include_invalid} />}
        </QueryView>
      </PageBody>
    </Sections>
  );
}

/* ───────────── our team ───────────── */

function OurTeam({ d }: { d: Profile }) {
  const latest = d.recent_matches[0];
  const [opponent] = resultsOf(d.team.id, d.recent_matches);
  return (
    <>
      {opponent && <AnalysisTeaser us={d.team} them={opponent} />}
      <Standouts d={d} />
      {latest && (latest.maps ?? []).length > 0 && <LatestMatch key={latest.id} team={d.team} match={latest} />}
    </>
  );
}

const MAX_FLAGS = 4;

/** What is clearly better or worse than the circuit, as big as it is important. */
function Standouts({ d }: { d: Profile }) {
  const flags = d.strengths_weaknesses;
  const average = averageName(d.baseline_circuit);
  const rest = Object.keys(d.round_metrics).length - flags.length;
  return (
    <Section id="strengths" label="Strengths">
      <h2 className="mb-4 flex items-center gap-1.5 text-[0.9375rem] font-semibold">
        Clear strengths and weaknesses of {d.team.name}
        <InfoTip label="How strengths and weaknesses are found">{STRENGTH_METHOD}</InfoTip>
      </h2>
      {flags.length > 0 && (
        <div className="halves gap-y-8">
          {flags.slice(0, MAX_FLAGS).map((f) => {
            const m = d.round_metrics[f.metric];
            return (
              <article key={f.metric} className="grid grid-cols-[calc(var(--big)*1.97)_minmax(0,1fr)] items-center gap-[clamp(1rem,1.9vw,2.25rem)] [--big:clamp(4rem,7.2vw,8.25rem)]">
                <Rate value={f.rate} className="type-figure text-(length:--big) leading-[0.72]" />
                <div className="min-w-0">
                  <div className="mb-3 flex flex-wrap items-center gap-x-3.5 gap-y-1">
                    <StrengthFlag good={f.verdict === "strength"} />
                    <h3 className="text-lg leading-tight font-semibold">{f.label}</h3>
                  </div>
                  <RateBar
                    rate={f.rate}
                    low={m?.low}
                    high={m?.high}
                    average={f.baseline}
                    tone="us"
                    lit
                    label={`${f.label}: ${pct(f.rate, 1)}. 90% interval ${intervalText(m?.low, m?.high)}. ${average}: ${pct(f.baseline, 1)}.`}
                    className="h-6.5"
                  />
                  <p className="mt-3 text-sm text-muted-foreground">
                    <Count hits={m?.successes} n={f.n} unit="rounds" href={roundsHref(d.team.id, f.metric)} />, {average} {pct(f.baseline, 1)}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <div className={cn("flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 text-sm text-muted-foreground", flags.length > 0 && "mt-7")}>
        <p className="max-w-[80ch] text-pretty">
          {flags.length > MAX_FLAGS
            ? `${num(flags.length - MAX_FLAGS)} more stand on the team page.`
            : flags.length
              ? `The other ${num(rest)} round metrics are not clearly different from the ${average}. That is not a weakness.`
              : `No number is clearly above or below the ${average} in ${plural(d.summary.maps, "map")}. That is not a weakness. With more maps, smaller gaps would show.`}
        </p>
        <MoreLink href={`/teams/${encodeURIComponent(d.team.id)}`} className="text-foreground">
          All numbers of {d.team.name}
        </MoreLink>
      </div>
    </Section>
  );
}

/* ───────────── all teams ───────────── */

const CIRCUIT_NOTE = {
  all: "VCT and Game Changers together. Choose a circuit in the filters to see one of them.",
  vct: "VCT teams only.",
  gc: "Game Changers teams only.",
};
const RECENT = 8;

/** "Jan to Aug 2025", or with both years: "Feb 2025 to Sep 2026". */
function monthSpan(first: string, last: string): string {
  const month = (v: string) => new Date(v).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  const [from, to] = [first.slice(0, 4), last.slice(0, 4)];
  if (from !== to) return `${month(first)} ${from} to ${month(last)} ${to}`;
  return month(first) === month(last) ? `${month(last)} ${to}` : `${month(first)} to ${month(last)} ${to}`;
}

/** The period of the data per circuit: "VCT Jan to Aug 2025, Game Changers Feb 2025 to Sep 2026". */
function dataPeriod(events: S["EventOption"][]): string {
  return (["vct", "gc"] as const)
    .map((c) => events.filter((e) => e.circuit === c))
    .filter((list) => list.length > 0)
    .map((list) => `${circuitName(list[0].circuit)} ${monthSpan(list.map((e) => e.first).sort()[0], list.map((e) => e.last).sort().at(-1)!)}`)
    .join(", ");
}

/** Every insight of the API becomes the headline of the graphic that shows it. */
function placeInsights(list: S["Insight"][]) {
  const about = (...words: string[]) => list.filter((i) => words.some((w) => i.title.includes(w)));
  const maps = about("played map", "-sided map");
  const agents = about("picked agent", "map win rate among common picks");
  const sides = about("pistol rounds");
  return { maps, agents, sides, rest: list.filter((i) => ![...maps, ...agents, ...sides].includes(i)) };
}

function AllTeams({ d, withInvalid }: { d: Overview; withInvalid: boolean }) {
  const { scope } = useScope();
  const filters = useFilters();
  const k = d.kpis;
  const insights = placeInsights(d.insights);
  return (
    <>
      <Section
        id="totals"
        label="Totals"
        title="All teams in the current filters"
        className="first:mt-0"
        aside={
          <>
            <p>{CIRCUIT_NOTE[scope.circuit]}</p>
            {filters.data && filters.data.events.length > 0 && <p className="text-sm">Matches in the data: {dataPeriod(filters.data.events)}.</p>}
          </>
        }
      >
        <div className="halves pt-3 phone:grid-cols-2 phone:gap-x-4 phone:gap-y-8">
          <StatGrid big className="phone:contents">
            <StatTile label="Series" value={num(k.series)} sub={k.first && k.last && monthSpan(k.first, k.last)} />
            <StatTile label="Maps played" value={num(k.games)} sub={withInvalid ? "including invalid games" : "valid games only"} />
            <StatTile label="Rounds" value={num(k.rounds)} sub={`${num(k.rounds / k.games, 1)} per map`} />
          </StatGrid>
          <StatGrid big className="phone:contents">
            <StatTile label="Teams" value={num(k.teams)} sub="with at least one map" />
            <StatTile label="Players" value={num(k.players)} sub="with at least one map" />
            <StatTile label="Kills" value={num(k.kills)} sub={`${num(k.rounds ? k.kills / k.rounds : null, 1)} per round`} />
          </StatGrid>
        </div>
        <InsightHeads insights={insights.rest} className="mt-9 mb-0" />
      </Section>

      <Section id="players" label="Players, matches">
        <div className="halves items-start">
          <TopPlayers d={d} />
          <Panel major title="Recent matches" description="The latest series in the current filters. A filled score is the winner, blue is ours." action={<MoreLink href="/matches">All matches</MoreLink>}>
            <MatchList>
              {d.recent_matches.slice(0, RECENT).map((m) => (
                <MatchRow key={m.id} m={m} />
              ))}
            </MatchList>
          </Panel>
        </div>
      </Section>

      <MapPool maps={d.map_frequency} insights={insights.maps} withInvalid={withInvalid} />
      <AgentPicks d={d} insights={insights.agents} />
      <SidesPerTeam teams={d.team_comparison} insights={insights.sides} />
    </>
  );
}

function TopPlayers({ d }: { d: Overview }) {
  return (
    <Panel
      major
      title="Top players by ADR"
      description={`The highest average damage per round, among players with at least ${num(d.top_players_min_rounds)} rounds.`}
      action={<MoreLink href="/players">All players</MoreLink>}
    >
      {d.top_players.length ? (
        <DataTable
          dense
          caption="Top players by ADR"
          rows={d.top_players}
          rowKey={(r) => r.player_id}
          rowHref={(r) => `/players/${encodeURIComponent(r.player_id)}`}
          columns={[
            {
              key: "name",
              header: "Player and latest team",
              info: "The team of the player's latest map in the current filters. The numbers cover all teams the player played for in these filters.",
              className: "w-full max-w-0 h-13",
              cell: (r, i) => <NameCell rank={i + 1} href={`/players/${encodeURIComponent(r.player_id)}`} name={r.name} sub={<TeamLink id={r.team_id} name={r.team_name} className="font-normal text-muted-foreground" />} />,
            },
            { key: "adr", header: "ADR", align: "right", info: "Average damage per round.", cell: (r) => <span className="type-figure text-[1.75rem]">{num(r.adr, 1)}</span> },
            { key: "kd", header: "K/D", align: "right", cell: (r) => num(r.kd, 2) },
            { key: "kast", header: "KAST", align: "right", info: "Share of rounds with a kill, an assist, survival, or a death that a teammate traded within 5 seconds.", cell: (r) => pct(r.kast) },
            { key: "fkpr", header: "FK/R", align: "right", info: "First kills per round.", className: "max-[420px]:hidden", headerClassName: "max-[420px]:hidden", cell: (r) => num(r.fkpr, 2) },
            { key: "rounds", header: "Rounds", align: "right", className: "phone:hidden", headerClassName: "phone:hidden", cell: (r) => num(r.rounds) },
          ]}
        />
      ) : (
        <EmptyState title="No players to rank">
          Nobody has {num(d.top_players_min_rounds)} rounds in the current filters.{" "}
          <ScopedLink href="/players?min_rounds=0" className="quiet-link text-foreground">
            See everyone who played
          </ScopedLink>
        </EmptyState>
      )}
    </Panel>
  );
}

/** Below this number of rounds a map's attack rate is only an outline, like every number that is not sure. */
const FEW_ROUNDS = 200;

function MapPool({ maps, insights, withInvalid }: { maps: Overview["map_frequency"]; insights: S["Insight"][]; withInvalid: boolean }) {
  const outlines = useOutlines();
  const top = Math.max(1, ...maps.map((m) => m.games));
  return (
    <Section
      id="maps"
      label="Map pool"
      title="Map pool"
      info={withInvalid ? "All games in the current filters, including those marked invalid." : "Valid games in the current filters."}
      aside={<p>How often each map was played, and how many of its rounds the attacking side won.</p>}
    >
      <InsightHeads insights={insights} />
      <ul className="map-pool" style={{ "--maps": maps.length } as CSSProperties}>
        {maps.map((m, i) => {
          const rate = m.atk_round_win_rate;
          const lean = rate === null ? 0 : (rate - 0.5) * 100;
          const few = m.rounds < FEW_ROUNDS && !m.favors;
          const verdict = m.favors ? `The ${m.favors} clearly wins more of them.` : few ? "That is too few to name a side." : "Too close to 50% to name a side.";
          const text = `Attack wins ${pct(rate, 1)} of ${num(m.rounds)} rounds, 90% interval ${intervalText(m.atk_low, m.atk_high)}. ${verdict}`;
          return (
            <li key={m.map} data-top={i === 0 && maps.length > 1 ? "" : undefined}>
              <ScopedLink
                href={`/maps/${encodeURIComponent(m.map)}`}
                aria-label={`${mapName(m.map)}: played ${num(m.games)} times. ${text}`}
                {...tip(text)}
              >
                <span className="pool-count" style={{ "--v": (m.games / top).toFixed(4) } as CSSProperties}>
                  <b className="type-figure">{num(m.games)}</b>
                  <i />
                </span>
                {outlines.has(m.map) || !outlines.size ? <MapSilhouette map={m.map} className="pool-shape" /> : <span className="pool-shape grid place-items-center text-xs text-faint">no outline</span>}
                <span data-fly className="pool-name type-wide">
                  {mapName(m.map)}
                </span>
                <span className="pool-lean">
                  <i
                    className={cn(few && "sketched")}
                    style={{ "--d": Math.min(10, Math.abs(lean)).toFixed(2), "--sketch": lean >= 0 ? "var(--attack)" : "var(--defense)", ...(few ? {} : { background: `var(--${lean >= 0 ? "attack" : "defense"}${m.favors ? "" : "-dim"})` }) } as CSSProperties}
                    data-down={lean < 0 ? "" : undefined}
                  />
                </span>
                <span className="pool-rate">
                  <Rate value={rate} className="type-figure" />
                  <span>
                    of {num(m.rounds)}
                    {few && ", few"}
                  </span>
                </span>
              </ScopedLink>
            </li>
          );
        })}
      </ul>
      <div className="mt-4.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-faint">
        <span className="inline-flex items-center gap-2">
          <i className="size-3 bg-attack" aria-hidden /> Attack clearly wins more rounds
        </span>
        <span className="inline-flex items-center gap-2">
          <i className="size-3 bg-defense" aria-hidden /> Defense clearly wins more
        </span>
        <span className="inline-flex items-center gap-2">
          <i className="inline-flex" aria-hidden>
            <i className="size-3 bg-attack-dim" />
            <i className="size-3 bg-defense-dim" />
          </i>
          Too close to 50% to say
        </span>
        <span>The line is 50%. The floors of the maps are drawn from logged positions.</span>
      </div>
    </Section>
  );
}

function AgentPicks({ d, insights }: { d: Overview; insights: S["Insight"][] }) {
  return (
    <Section
      id="agents"
      label="Agents"
      title="Agent picks"
      info="The big number is the share of line-ups with the agent, the small line how many picks that is and how many of them won the map. Both teams can pick the same agent, so an agent can have more picks than there are maps."
      aside={<p>How often agents were picked, in {num(d.kpis.games * 2)} line-ups. A line-up is the five agents of one team on one map.</p>}
    >
      <InsightHeads insights={insights} />
      <AgentColumns
        agents={d.agent_meta.map((a) => ({
          key: a.agent,
          name: a.name,
          role: a.role,
          value: a.pick_rate ?? 0,
          figure: <Rate value={a.pick_rate} digits={0} />,
          sub: `${plural(a.picks, "pick")}, ${pct(a.win_rate)} won`,
        }))}
      />
    </Section>
  );
}

function SidesPerTeam({ teams, insights }: { teams: Overview["team_comparison"]; insights: S["Insight"][] }) {
  const best = Math.max(...teams.map((t) => t.pistol_win_rate ?? 0));
  return (
    <Section
      id="sides"
      label="Sides"
      title="Attack and defense per team"
      info="Attack: rounds won ÷ rounds played on attack. Defense: the same on defense."
      aside={<p>Rounds won on attack and on defense, for the {plural(teams.length, "team")} with the most maps. The white line is 50%.</p>}
    >
      <InsightHeads insights={insights} />
      <SeamHead left="Attack" right="Defense" tones={["attack", "defense"]} className="wide:mx-[8.625rem]" />
      <Duels>
        {teams.map((t) => (
          <Duel
            key={t.team_id}
            averageName={null}
            title={<TeamLink id={t.team_id} name={t.name} className="type-wide" />}
            left={{
              tone: "attack",
              lit: true,
              few: t.atk_rounds < 20,
              rate: t.atk_round_win_rate,
              average: 0.5,
              label: (
                <span className="font-[450] text-muted-foreground">
                  Maps won {num(t.maps_won)} of {num(t.maps)}
                  <span className="phone:block">
                    <span className="phone:hidden">, </span>rounds {pct(t.round_win_rate, 1)} of {num(t.rounds_played)}
                  </span>
                </span>
              ),
              count: <Count n={t.atk_rounds} />,
              tip: `${t.name} won ${pct(t.atk_round_win_rate, 1)} of ${num(t.atk_rounds)} attack rounds`,
            }}
            right={{
              tone: "defense",
              lit: true,
              few: t.def_rounds < 20,
              rate: t.def_round_win_rate,
              average: 0.5,
              label: (
                <span className={cn("font-[450] text-muted-foreground", teams.length > 1 && t.pistol_win_rate === best && "font-semibold text-foreground")}>
                  Pistol rounds {pct(t.pistol_win_rate, 1)} of {num(t.pistols_played)}
                </span>
              ),
              count: <Count n={t.def_rounds} />,
              tip: `${t.name} won ${pct(t.def_round_win_rate, 1)} of ${num(t.def_rounds)} defense rounds`,
            }}
          />
        ))}
      </Duels>
    </Section>
  );
}
