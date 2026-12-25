"use client";

import { Search } from "lucide-react";
import { memo, useDeferredValue, useState } from "react";
import { PlayerLink, TeamLink } from "@/components/domain/links";
import { TeamPicker } from "@/components/domain/team-picker";
import { SampleSize } from "@/components/kit/badges";
import { DataTable } from "@/components/kit/data-table";
import { NumberField } from "@/components/kit/draft-field";
import { Panel } from "@/components/kit/panel";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { S } from "@/lib/api";
import { ROLE_ORDER, useAgents } from "@/lib/agents";
import { num, pct, plural } from "@/lib/format";
import { useApi, useFilters } from "@/lib/queries";
import { useScope } from "@/lib/scope";

type Player = S["LeaderboardPlayer"];

const ALL = "__all";
/** Fewer rounds than this are hidden at first and marked as a small sample wherever they are listed. */
const DEFAULT_MIN = 100;
const MAX_MIN = 5000;

function readMinimum(param: string | null): number {
  const n = Math.round(Number(param ?? DEFAULT_MIN));
  return Number.isFinite(n) ? Math.max(0, Math.min(MAX_MIN, n)) : DEFAULT_MIN;
}

export function PlayersView() {
  const { params, searchParams, setParams } = useScope();
  const agents = useAgents();
  const teams = useFilters().data?.teams;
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
    sort: "rounds",
    limit: 2000,
  });

  const teamName = team && (teams?.find((t) => t.id === team)?.name ?? "this team");
  const on = agent ? `on ${agents.name(agent)}` : role && `on ${role} agents`;
  const counted = on || teamName ? ` The numbers count only maps played ${[on, teamName && `for ${teamName}`].filter(Boolean).join(" ")}.` : "";

  return (
    <Panel
      title="Player leaderboard"
      description="Filter, then sort any column. Click a player for the full profile."
      info="ADR: average damage per round. K/D: kills per death. KPR: kills per round. KAST: share of rounds with a kill, an assist, survival, or a death that a teammate traded within 5 seconds. FK/R and FD/R: first kills and first deaths per round."
      bodyClassName="pt-3"
      action={
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} maxLength={60} placeholder="Search players" className="h-8 w-40 pl-7 text-xs" aria-label="Search players" />
          </div>
          <TeamPicker value={team} onChange={(v) => setParams({ team: v })} placeholder="Any team" className="w-40" />
          <Select value={role ?? ALL} onValueChange={(v) => setParams({ role: v === ALL ? null : v })}>
            <SelectTrigger size="sm" className="h-8 w-32 text-xs" aria-label="Role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any role</SelectItem>
              {ROLE_ORDER.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={agent ?? ALL} onValueChange={(v) => setParams({ agent: v === ALL ? null : v })}>
            <SelectTrigger size="sm" className="h-8 w-32 text-xs" aria-label="Agent">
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
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            Min rounds
            <NumberField label="Min rounds" value={minRounds} onCommit={setMinimum} max={MAX_MIN} />
          </label>
          {(search || team || role || agent || minRounds !== DEFAULT_MIN) && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                setSearch("");
                setParams({ q: null, team: null, role: null, agent: null, min_rounds: null });
              }}
            >
              Clear
            </Button>
          )}
        </div>
      }
    >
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
            <p className="mt-2 text-[11px] text-muted-foreground">
              {plural(rows.length, "player")}
              {!q && minRounds > 0 && ` with at least ${plural(minRounds, "round")}`} in the current filters.
              {q && minRounds > 0 && ` A search also lists players with fewer than ${plural(minRounds, "round")}.`}
              {counted}
              {rows.some((r) => r.rounds < DEFAULT_MIN) && ` “Small” marks fewer than ${DEFAULT_MIN} rounds: a few good or bad maps can still move these numbers a lot.`}
            </p>
          </>
        )}
      </QueryView>
    </Panel>
  );
}

function NoPlayers({ search, minRounds, onShowAll }: { search: string; minRounds: number; onShowAll: () => void }) {
  if (search) return <EmptyState title={`No player named “${search}” in the current filters`}>Check the spelling, or choose another team, role or agent. The filters at the top of the page also apply to a search.</EmptyState>;
  if (!minRounds) return <EmptyState title="No player matches">Choose another team, role or agent, or widen the filters at the top of the page.</EmptyState>;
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
function RateOf({ rate, n }: { rate: number | null; n: number }) {
  return (
    <>
      {pct(rate)} <span className="inline-block min-w-11 text-left text-[11px] text-muted-foreground">of {num(n)}</span>
    </>
  );
}

/** Memoized, so that typing in the search field does not draw 800 rows again with every letter. */
const Leaderboard = memo(function Leaderboard({ rows, oneTeam }: { rows: Player[]; oneTeam: boolean }) {
  const { withScope } = useScope();
  const agents = useAgents();
  return (
    <DataTable
      caption="Player leaderboard"
      rows={rows}
      rowKey={(r) => r.player_id}
      rowHref={(r) => withScope(`/players/${r.player_id}`)}
      defaultSort="adr"
      maxHeight={680}
      dense
      columns={[
        {
          key: "name",
          header: "Player",
          sort: (r) => r.name.toLowerCase(),
          cell: (r) => <PlayerLink id={r.player_id} name={r.name} />,
        },
        {
          key: "team",
          header: oneTeam ? "Team" : "Latest team",
          sort: (r) => r.team_name ?? "",
          cell: (r) => (
            <span className="block max-w-32 truncate" title={r.team_name ?? undefined}>
              <TeamLink id={r.team_id} name={r.team_name} className="font-normal text-muted-foreground" />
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
              <span className="block max-w-32 truncate text-xs text-muted-foreground" title={names}>
                {names}
              </span>
            );
          },
        },
        { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => (r.rounds < DEFAULT_MIN ? <SampleSize n={r.rounds} min={DEFAULT_MIN} /> : num(r.rounds)) },
        { key: "adr", header: "ADR", align: "right", sort: (r) => r.adr, cell: (r) => num(r.adr, 1) },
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
          cell: (r) => <RateOf rate={r.opening_win_rate} n={r.first_kills + r.first_deaths} />,
          info: "Share of opening duels won: first kills ÷ (first kills + first deaths). The small number counts the duels.",
        },
        {
          key: "hs",
          header: "HS (final)",
          align: "right",
          sort: (r) => r.hs_kill_pct,
          cell: (r) => <RateOf rate={r.hs_kill_pct} n={r.kills} />,
          info: "Share of kills whose final damage event hit the head. The small number counts the kills. GRID reports damage events, not individual bullets, so this is not the per-bullet HS% shown in game clients.",
        },
        {
          key: "traded",
          header: "Traded deaths",
          align: "right",
          sort: (r) => r.traded_death_pct,
          cell: (r) => <RateOf rate={r.traded_death_pct} n={r.deaths} />,
          info: "Share of deaths avenged by a teammate within 5 seconds. The small number counts the deaths.",
        },
      ]}
    />
  );
});
