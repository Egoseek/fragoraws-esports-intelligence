"use client";

import { X } from "lucide-react";
import { memo, useDeferredValue, useState } from "react";
import { NameCell, TeamLink } from "@/components/domain/links";
import { TeamPicker } from "@/components/domain/team-picker";
import { SampleSize } from "@/components/kit/badges";
import { TitleBoard } from "@/components/kit/board";
import { BoardSearch } from "@/components/kit/board-search";
import { Control, Controls } from "@/components/kit/controls";
import { DataTable } from "@/components/kit/data-table";
import { NumberField } from "@/components/kit/draft-field";
import { Note } from "@/components/kit/panel";
import { Section, Sections } from "@/components/kit/sections";
import { Segmented } from "@/components/kit/segmented";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Desk, PageBody } from "@/components/shell/desk";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ROLE_ORDER, useAgents } from "@/lib/agents";
import { FIRST } from "@/lib/ahead";
import type { S } from "@/lib/api";
import { num, pct, plural } from "@/lib/format";
import { useApi, useFilters, useOurs } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { homeTeams } from "@/lib/teams";
import { tip } from "@/lib/tip";

type Player = S["LeaderboardPlayer"];

const ALL = "__all";
/** Fewer rounds than this are hidden at first and marked as a small sample wherever they are listed. */
const DEFAULT_MIN = FIRST.players.min_rounds;
const MAX_MIN = 5000;
/** Rows at first. */
const SHOWN = 50;

function readMinimum(param: string | null): number {
  const n = Math.round(Number(param ?? DEFAULT_MIN));
  return Number.isFinite(n) ? Math.max(0, Math.min(MAX_MIN, n)) : DEFAULT_MIN;
}

export function PlayersView() {
  const { params, searchParams, setParams } = useScope();
  const agents = useAgents();
  const filters = useFilters().data;
  const teams = filters?.teams;
  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const q = useDeferredValue(search.trim());
  const team = searchParams.get("team") ?? undefined;
  const role = searchParams.get("role") ?? undefined;
  const agent = searchParams.get("agent") ?? undefined;
  const minRounds = readMinimum(searchParams.get("min_rounds"));
  const setMinimum = (v: number) => setParams({ min_rounds: v === DEFAULT_MIN ? null : v });

  const players = useApi<Player[]>("/players", {
    ...params,
    search: q || undefined,
    team,
    role,
    agent,
    // A search is for one person, so it also finds players below the minimum.
    min_rounds: q ? 0 : minRounds,
    sort: FIRST.players.sort,
    limit: FIRST.players.limit,
  });

  const teamName = team && (teams?.find((t) => t.id === team)?.name ?? "this team");
  const on = agent ? `on ${agents.name(agent)}` : role && `on ${role} agents`;
  const counted = on || teamName ? ` The numbers count only maps played ${[on, teamName && `for ${teamName}`].filter(Boolean).join(" ")}.` : "";
  const homes = homeTeams(teams ?? []);

  return (
    <Sections>
      <TitleBoard title="Players">
        <p>Damage, opening duels and trades of every player. Those with fewer than {DEFAULT_MIN} rounds stay hidden until you search for them or lower the minimum.</p>
        <BoardSearch value={search} onChange={setSearch} label="Search players" note={filters && `${num(filters.players.length)} players`} />
      </TitleBoard>
      <Desk />
      <PageBody>
        <Section
          id="players"
          title="Leaderboard"
          info="ADR: average damage per round. K/D: kills per death. KPR: kills per round. KAST: share of rounds with a kill, an assist, survival, or a death that a teammate traded within 5 seconds. FK/R and FD/R: first kills and first deaths per round."
          aside={<p>Click a column title to sort by it. Open a player for the full profile: style, form, clutches, agents, maps, weapons and abilities.</p>}
        >
          <Controls className="mb-4">
            <Control label="Team">
              <div className="flex flex-wrap gap-0.5">
                {homes.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={team === t.id}
                    onClick={() => setParams({ team: team === t.id ? null : t.id })}
                    className="h-9 bg-muted px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:bg-accent hover:text-foreground aria-pressed:bg-us aria-pressed:text-ink"
                  >
                    {t.name}
                  </button>
                ))}
                <TeamPicker value={team} onChange={(v) => setParams({ team: v })} placeholder="Any team" className="w-44" />
              </div>
            </Control>
            <Control label="Role">
              <Segmented
                label="Role"
                value={role ?? ALL}
                onChange={(v) => setParams({ role: v === ALL ? null : v })}
                options={[[ALL, "Any role"], ...ROLE_ORDER.map((r) => [r, r] as const)]}
              />
            </Control>
            <Control label="Agent">
              <Select value={agent ?? ALL} onValueChange={(v) => setParams({ agent: v === ALL ? null : v })}>
                <SelectTrigger className="w-36" aria-label="Agent">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Any agent</SelectItem>
                  {agents.list.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Control>
            <Control label="At least this many rounds">
              <NumberField label="At least this many rounds" value={minRounds} onCommit={setMinimum} max={MAX_MIN} />
            </Control>
            {(search || team || role || agent || minRounds !== DEFAULT_MIN) && (
              <Button
                variant="ghost"
                onClick={() => {
                  setSearch("");
                  setParams({ q: null, team: null, role: null, agent: null, min_rounds: null });
                }}
              >
                <X /> Clear
              </Button>
            )}
          </Controls>
          <QueryView
            query={players}
            loading={<LoadingBlock rows={12} />}
            isEmpty={(d) => d.length === 0}
            // While the next answer loads, an empty list says nothing about the new search.
            empty={players.isPlaceholderData ? <LoadingBlock rows={12} /> : <NoPlayers search={q} minRounds={minRounds} onShowAll={() => setMinimum(0)} />}
          >
            {(rows) => (
              <>
                <Leaderboard rows={rows} oneTeam={team !== undefined} />
                <Note>
                  {plural(rows.length, "player")}
                  {!q && minRounds > 0 && ` with at least ${plural(minRounds, "round")}`} in the current filters.
                  {q && minRounds > 0 && ` A search also lists players with fewer than ${plural(minRounds, "round")}.`}
                  {counted}
                  {rows.some((r) => r.rounds < DEFAULT_MIN) && ` “Few” marks fewer than ${DEFAULT_MIN} rounds: a few good or bad maps can still move these numbers a lot.`}
                </Note>
              </>
            )}
          </QueryView>
        </Section>
      </PageBody>
    </Sections>
  );
}

function NoPlayers({ search, minRounds, onShowAll }: { search: string; minRounds: number; onShowAll: () => void }) {
  if (search) return <EmptyState title={`No player named “${search}” in the current filters`}>Check the spelling, or choose another team, role or agent. The filters in the strip above also apply to a search.</EmptyState>;
  if (!minRounds) return <EmptyState title="No player matches">Choose another team, role or agent, or widen the filters in the strip above.</EmptyState>;
  return (
    <EmptyState title={`No player with at least ${plural(minRounds, "round")}`}>
      One event, one map or a few days often hold fewer rounds per player.
      <div className="mt-3">
        <Button size="sm" variant="outline" onClick={onShowAll}>
          Show players with fewer rounds
        </Button>
      </div>
    </EmptyState>
  );
}

/** A rate with its own sample, "49% of 211". The count has a fixed width, so the rates line up. */
function RateBeside({ rate, n }: { rate: number | null; n: number }) {
  return (
    <>
      {pct(rate)} <span className="inline-block min-w-12 text-left text-xs text-muted-foreground">of {num(n)}</span>
    </>
  );
}

/** Memoized, so that typing in the search field does not draw all rows again with every letter. */
const Leaderboard = memo(function Leaderboard({ rows, oneTeam }: { rows: Player[]; oneTeam: boolean }) {
  const { withScope } = useScope();
  const agents = useAgents();
  const ours = useOurs();
  const href = (r: Player) => `/players/${encodeURIComponent(r.player_id)}`;
  return (
    <DataTable
      caption="Player leaderboard"
      rows={rows}
      rowKey={(r) => r.player_id}
      rowHref={(r) => withScope(href(r))}
      highlight={(r) => !oneTeam && !!r.team_id && ours.has(r.team_id)}
      defaultSort="adr"
      limit={SHOWN}
      unit="players"
      dense
      columns={[
        {
          key: "name",
          header: "Player",
          sort: (r) => r.name.toLowerCase(),
          className: "h-12.5 max-w-56 phone:max-w-44",
          cell: (r, i) => <NameCell href={href(r)} name={r.name} rank={i + 1} />,
        },
        {
          key: "team",
          header: oneTeam ? "Team" : "Latest team",
          sort: (r) => r.team_name ?? "",
          cell: (r) => (
            <span className="block max-w-40 truncate" {...(r.team_name ? tip(r.team_name) : {})}>
              <TeamLink id={r.team_id} name={r.team_name} className="font-medium" />
            </span>
          ),
          info: oneTeam ? "Only maps played for this team are counted." : "The team of the player's latest map in the current filters. The numbers cover all teams the player played for in these filters.",
        },
        {
          key: "agents",
          header: "Main agents",
          cell: (r) => {
            const names = r.top_agents.map((a) => agents.name(a)).join(", ");
            return (
              <span className="block max-w-44 truncate text-muted-foreground" {...tip(names)}>
                {names}
              </span>
            );
          },
        },
        { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => (r.rounds < DEFAULT_MIN ? <SampleSize n={r.rounds} min={DEFAULT_MIN} /> : num(r.rounds)) },
        { key: "adr", header: "ADR", align: "right", sort: (r) => r.adr, cell: (r) => <span className="type-figure text-[1.625rem]">{num(r.adr, 1)}</span> },
        { key: "kd", header: "K/D", align: "right", sort: (r) => r.kd, cell: (r) => num(r.kd, 2) },
        { key: "kpr", header: "KPR", align: "right", sort: (r) => r.kpr, cell: (r) => num(r.kpr, 2) },
        { key: "kast", header: "KAST", align: "right", sort: (r) => r.kast, cell: (r) => pct(r.kast) },
        { key: "fkpr", header: "FK/R", align: "right", sort: (r) => r.fkpr, cell: (r) => num(r.fkpr, 2) },
        { key: "fdpr", header: "FD/R", align: "right", sort: (r) => r.fdpr, cell: (r) => num(r.fdpr, 2) },
        {
          key: "owr",
          header: "Opening win",
          align: "right",
          sort: (r) => r.opening_win_rate,
          cell: (r) => <RateBeside rate={r.opening_win_rate} n={r.first_kills + r.first_deaths} />,
          info: "Share of opening duels won: first kills ÷ (first kills + first deaths). The small number counts the duels.",
        },
        {
          key: "hs",
          header: "HS (final)",
          align: "right",
          sort: (r) => r.hs_kill_pct,
          cell: (r) => <RateBeside rate={r.hs_kill_pct} n={r.kills} />,
          info: "Share of kills whose final damage event hit the head. The small number counts the kills. GRID reports damage events, not individual bullets, so this is not the per-bullet HS% shown in game clients.",
        },
        {
          key: "traded",
          header: "Traded deaths",
          align: "right",
          sort: (r) => r.traded_death_pct,
          cell: (r) => <RateBeside rate={r.traded_death_pct} n={r.deaths} />,
          info: "Share of deaths avenged by a teammate within 5 seconds. The small number counts the deaths.",
        },
      ]}
    />
  );
});
