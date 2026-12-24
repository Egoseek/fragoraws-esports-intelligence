"use client";

import { Search } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { PlayerLink, TeamLink } from "@/components/domain/links";
import { TeamPicker } from "@/components/domain/team-picker";
import { DataTable } from "@/components/kit/data-table";
import { Panel } from "@/components/kit/panel";
import { QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { S } from "@/lib/api";
import { ROLE_ORDER, useAgents } from "@/lib/agents";
import { num, pct } from "@/lib/format";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";

const ALL = "__all";

export function PlayersView() {
  const { params, searchParams, setParams, withScope } = useScope();
  const agents = useAgents();
  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const q = useDeferredValue(search);
  const team = searchParams.get("team") ?? undefined;
  const role = searchParams.get("role") ?? undefined;
  const agent = searchParams.get("agent") ?? undefined;
  const minRounds = Number(searchParams.get("min_rounds") ?? 100);
  const players = useApi<S["LeaderboardPlayer"][]>("/players", {
    ...params,
    search: q || undefined,
    team,
    role,
    agent,
    min_rounds: minRounds,
    sort: "rounds",
    limit: 500,
  });

  return (
    <Panel
      title="Player leaderboard"
      description="Filter, then sort any column. Click a player for the full profile."
      bodyClassName="pt-3"
      action={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search players" className="h-8 w-40 pl-7 text-xs" aria-label="Search players" />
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
            <Input
              type="number"
              min={0}
              step={50}
              value={minRounds}
              onChange={(e) => setParams({ min_rounds: Math.max(0, Number(e.target.value) || 0) })}
              className="h-8 w-20 text-xs"
            />
          </label>
          {(team || role || agent) && (
            <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setParams({ team: null, role: null, agent: null })}>
              Clear
            </Button>
          )}
        </div>
      }
    >
      <QueryView query={players} isEmpty={(d) => d.length === 0}>
        {(rows) => (
          <>
            <DataTable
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
                { key: "team", header: "Team", sort: (r) => r.team_name ?? "", cell: (r) => <TeamLink id={r.team_id} name={r.team_name} className="font-normal text-muted-foreground" /> },
                {
                  key: "agents",
                  header: "Main agents",
                  cell: (r) => <span className="text-xs text-muted-foreground">{r.top_agents.map((a) => agents.name(a)).join(", ")}</span>,
                },
                { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => num(r.rounds) },
                { key: "adr", header: "ADR", align: "right", sort: (r) => r.adr, cell: (r) => num(r.adr, 1), info: "Average damage per round (damage dealt ÷ rounds played)." },
                { key: "kd", header: "K/D", align: "right", sort: (r) => r.kd, cell: (r) => num(r.kd, 2) },
                { key: "kpr", header: "KPR", align: "right", sort: (r) => r.kpr, cell: (r) => num(r.kpr, 2) },
                { key: "kast", header: "KAST", align: "right", sort: (r) => r.kast, cell: (r) => pct(r.kast), info: "Share of rounds with a kill, assist, survival, or a death traded within 5 seconds." },
                { key: "fkpr", header: "FK/R", align: "right", sort: (r) => r.fkpr, cell: (r) => num(r.fkpr, 2), info: "First kills per round." },
                { key: "fdpr", header: "FD/R", align: "right", sort: (r) => r.fdpr, cell: (r) => num(r.fdpr, 2), info: "First deaths per round." },
                { key: "owr", header: "Opening win", align: "right", sort: (r) => r.opening_win_rate, cell: (r) => pct(r.opening_win_rate), info: "First kills ÷ (first kills + first deaths)." },
                {
                  key: "hs",
                  header: "HS (final)",
                  align: "right",
                  sort: (r) => r.hs_kill_pct,
                  cell: (r) => pct(r.hs_kill_pct),
                  info: "Share of kills whose final damage event hit the head. GRID reports damage events, not individual bullets, so this is not the per-bullet HS% shown in game clients.",
                },
                { key: "traded", header: "Traded deaths", align: "right", sort: (r) => r.traded_death_pct, cell: (r) => pct(r.traded_death_pct), info: "Share of deaths avenged by a teammate within 5 seconds." },
              ]}
            />
            <p className="mt-2 text-[11px] text-muted-foreground">
              {rows.length} players with at least {minRounds} rounds in scope{rows.length === 500 ? " (showing the 500 with most rounds)" : ""}.
            </p>
          </>
        )}
      </QueryView>
    </Panel>
  );
}
