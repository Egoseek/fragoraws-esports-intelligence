"use client";

import { ArrowRight, X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { ChartFrame, LegendItem, MiniTable } from "@/components/charts/chart-frame";
import { LineTrend } from "@/components/charts/charts";
import { HeatLegend, MapPlot, type PlotPoint } from "@/components/charts/map-plot";
import { PlayerPicker } from "@/components/domain/player-picker";
import { TeamPicker } from "@/components/domain/team-picker";
import { useZoneMark, ZoneTable } from "@/components/domain/zone-table";
import { EvidenceBadge, Flag, SideDot } from "@/components/kit/badges";
import { RateMeter } from "@/components/kit/bar-list";
import { TitleBoard } from "@/components/kit/board";
import { Control, Controls } from "@/components/kit/controls";
import { DataTable, type Column } from "@/components/kit/data-table";
import { RateOf } from "@/components/kit/figure";
import { Note } from "@/components/kit/panel";
import { Parts } from "@/components/kit/parts";
import { Section, Sections } from "@/components/kit/sections";
import { Segmented } from "@/components/kit/segmented";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Desk, PageBody } from "@/components/shell/desk";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useAgents } from "@/lib/agents";
import type { S } from "@/lib/api";
import { DASH, date, mapName, num, pct, plural, prettyId, shortDate, side as sideName } from "@/lib/format";
import { HEAT, INK, SERIES, SIDE } from "@/lib/palette";
import { useApi, useFilters, useOurs, useSettled } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { ZONE_NOTE } from "@/lib/sites";
import { useSoftRows } from "@/lib/soft-rows";
import { markTip, tip } from "@/lib/tip";
import { cn } from "@/lib/utils";

type Usage = S["UtilitySummary"];
type Ability = S["AbilityStats"];
type Side = "attacker" | "defender";
type Choice = { team?: string; player?: string; agent?: string; side?: Side };
type MapCount = { map: string; games: number };
/** Whose utility it is: ours, another team's, or everyone's. */
type Tone = "us" | "them" | "plain";

const ALL = "all";
const TONE_COLOR: Record<Tone, string> = { us: SERIES[0], them: SERIES[1], plain: HEAT };

/** Default keys of the game. A passive ability has none. */
const SLOT: Record<string, { key: string; title: string }> = {
  GRENADE: { key: "C", title: "Default key C" },
  ABILITY_1: { key: "Q", title: "Default key Q" },
  ABILITY_2: { key: "E", title: "Default key E" },
  ULTIMATE: { key: "X", title: "Ultimate, default key X" },
};

/** In the order of a round, from dark to light. What comes after the round is only an outline. */
const PHASES = [
  { key: "buy", label: "Buy phase", color: "#646c78", ink: INK.primary },
  { key: "live", label: "Before the plant", color: "#a6adb8", ink: INK.on },
  { key: "post_plant", label: "After the plant", color: INK.primary, ink: INK.on },
  { key: "between", label: "After the round", color: null, ink: INK.primary },
] as const;

/** Rows at first. */
const SHOWN = 16;

export function UtilityView() {
  const { scope, params, searchParams, setParams } = useScope();
  const agents = useAgents();
  const filters = useFilters().data;
  const ours = useOurs();
  const team = searchParams.get("team") ?? undefined;
  const player = searchParams.get("player") ?? undefined;
  const agent = searchParams.get("agent") ?? undefined;
  const sideParam = searchParams.get("side");
  const side: Side | undefined = sideParam === "attacker" || sideParam === "defender" ? sideParam : undefined;
  const choice: Choice = { team, player, agent, side };

  const q = useApi<Usage>("/utility", { ...params, ...choice });
  const abilities = q.data ? logged(q.data) : [];
  const record = useRecord(team, player);

  // The ability and the map of the position plot count only while they fit the selection.
  // What does not fit any more is not used, and leaves the address with the next change.
  const wantedAbility = searchParams.get("ability");
  const ability = abilities.find((a) => a.ability === wantedAbility)?.ability;
  const wantedMap = searchParams.get("map_name");
  const ownMap = record.maps?.find((m) => m.map === wantedMap)?.map;
  const choose = (patch: Record<string, string | null>) => setParams({ ability, map_name: ownMap, ...patch }, { push: true });

  const person = filters?.players.find((p) => p.id === player);
  const teamName = filters?.teams.find((t) => t.id === team)?.name;
  const owner = team ?? person?.team_id;
  const tone: Tone = !team && !player ? "plain" : owner && ours.has(owner) ? "us" : "them";
  const chosen = [person?.name, teamName, agent && agents.name(agent), side && `on ${sideName(side).toLowerCase()}`].filter(Boolean).join(", ");

  return (
    <Sections>
      <TitleBoard title="Utility" tone={tone} slim={<span className="truncate">{chosen}</span>}>
        <p>How often each ability is used, when in the round, and from where. Choose a team, a player, an agent or a side.</p>
        <div className="no-print flex flex-wrap items-center gap-2">
          <TeamPicker value={team} onChange={(id) => choose({ team: id, player: null })} placeholder="All teams" className="min-w-36 flex-1" />
          <PlayerPicker value={player} teamId={team} onChange={(id) => choose({ player: id })} placeholder="All players" className="min-w-36 flex-1" />
          <Select value={agent ?? ALL} onValueChange={(v) => choose(v === ALL ? { agent: null } : { agent: v, ability: null })}>
            <SelectTrigger className="min-w-36 flex-1" aria-label="Agent">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All agents</SelectItem>
              {agents.list.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="flex basis-full flex-wrap items-center gap-2 [&_[role=radio]]:h-9">
            <Segmented
              label="Side"
              value={side ?? ALL}
              onChange={(v) => setParams({ side: v === ALL ? null : v })}
              options={[
                [ALL, "Both sides"],
                ["attacker", "Attack", "attack"],
                ["defender", "Defense", "defense"],
              ]}
            />
            {(team || player || agent || side) && (
              <Button variant="ghost" onClick={() => setParams({ team: null, player: null, agent: null, side: null, ability: null, map_name: null })}>
                <X /> Clear
              </Button>
            )}
          </span>
        </div>
      </TitleBoard>
      <Desk />
      <PageBody>
        <QueryView
          query={q}
          loading={<LoadingBlock rows={14} className="mt-10" />}
          className={q.data ? undefined : "mt-10"}
          isEmpty={(d) => d.abilities.length === 0}
          empty={
            <EmptyState title="No ability uses for this selection" className="mt-10">
              {team && player ? "The player may not have played for this team. Clear one of the two, or widen the filters in the strip above." : "Clear a choice above, or widen the filters in the strip (circuit, event, map or dates)."}
            </EmptyState>
          }
        >
          {(d) => (
            <div>
              <Numbers d={d} of={chosen} />
              <AbilityTable rows={abilities} unlogged={d.ultimates.agents_not_logged} side={side} />
              <Timing d={d} color={TONE_COLOR[tone]} />
              {(team || player) && <VolumeBySeries rows={d.per_series} opponents={record.opponents} color={TONE_COLOR[tone]} />}
              <Openings rows={team && !player && !agent ? d.opening_patterns : null} team={teamName} narrowed={Boolean(team)} side={side} />
              <Positions choice={choice} map={scope.map ?? ownMap ?? record.maps?.[0]?.map} maps={record.maps} ability={ability} abilities={abilities} />
            </div>
          )}
        </QueryView>
      </PageBody>
    </Sections>
  );
}

/**
 * What the utility answer does not carry: the opponent of each series, and the maps that the chosen
 * team or player (or everyone) played, most played first. `maps` is undefined while loading.
 */
function useRecord(team?: string, player?: string): { opponents: Map<string, string>; maps: MapCount[] | undefined } {
  const { params } = useScope();
  const filters = { ...params, map: undefined };
  const matches = useApi<S["MatchPage"]>(team ? "/matches" : null, { ...filters, team, limit: 100 });
  const profile = useApi<S["PlayerProfile"]>(player && !team ? `/players/${encodeURIComponent(player)}` : null, filters);
  const everyone = useApi<S["MapSummary"][]>(team || player ? null : "/maps", filters);
  const source = team ? matches : player ? profile : everyone;
  const ready = !source.isPending && !source.isPlaceholderData;
  const invalidToo = params.include_invalid;

  return useMemo(() => {
    const opponents = new Map<string, string>();
    if (!ready) return { opponents, maps: undefined };
    const games = new Map<string, number>();
    const add = (map: string, n: number) => games.set(map, (games.get(map) ?? 0) + n);
    if (team) {
      for (const s of matches.data?.items ?? []) {
        opponents.set(s.id, (s.team1_id === team ? s.team2_name : s.team1_name) ?? "unknown opponent");
        for (const m of s.maps) if (m.valid || invalidToo) add(m.map, 1);
      }
    } else if (player) {
      for (const t of profile.data?.trend ?? []) if (t.opponent) opponents.set(t.series_id, t.opponent);
      for (const m of profile.data?.maps ?? []) add(m.map, m.maps);
    } else {
      for (const m of everyone.data ?? []) add(m.map, m.games);
    }
    const maps = [...games].map(([map, n]) => ({ map, games: n })).sort((a, b) => b.games - a.games);
    return { opponents, maps };
  }, [team, player, matches.data, profile.data, everyone.data, ready, invalidToo]);
}

/** Without the ultimates that GRID does not log: a stray record of one would read as "almost never used". */
function logged(d: Usage): Ability[] {
  const missing = new Set(d.ultimates.agents_not_logged);
  return d.abilities.filter((a) => a.slot !== "ULTIMATE" || !missing.has(a.agent_id));
}

const list = (names: string[]) => new Intl.ListFormat("en-US").format(names);

/* ───────────── in numbers ───────────── */

function Numbers({ d, of }: { d: Usage; of: string }) {
  const agents = useAgents();
  const sum = (key: "casts" | "buy" | "live" | "post_plant" | "between") => d.abilities.reduce((n, a) => n + a[key], 0);
  const uses = sum("casts");
  // The rounds of an agent repeat on each of its abilities.
  const rounds = [...new Map(d.abilities.map((a) => [a.agent_id, a.agent_rounds])).values()].reduce((a, b) => a + b, 0);
  const perRound = (n: number) => num(rounds ? n / rounds : null, 2);
  const { casts, player_rounds, per_100_rounds, agents_not_logged: unlogged } = d.ultimates;
  return (
    <Section
      id="numbers"
      label="Numbers"
      title="How much, and when"
      aside={
        <p>
          Every number counts the ability uses that GRID logged in its match feed{of ? <>, here for <b className="font-semibold text-foreground">{of}</b></> : ""}. The strip shows in which part of the round they came.
        </p>
      }
    >
      <StatGrid big>
        <StatTile label="Uses per round" value={perRound(sum("live") + sum("post_plant"))} sub={`per player, after the buy phase (${perRound(sum("buy") + sum("live") + sum("post_plant"))} with it)`} />
        <StatTile
          label="Ultimates"
          value={per_100_rounds === null ? DASH : num(per_100_rounds, 1)}
          sub={per_100_rounds === null ? `GRID does not log ${unlogged.length === 1 ? "this ultimate" : "these ultimates"}` : `per 100 rounds (${num(casts)} in ${num(player_rounds)})`}
          info={
            <>
              How often a player uses the ultimate in 100 rounds.
              {unlogged.length > 0 && ` GRID does not log the ultimate of ${list(unlogged.map(agents.name))}, so rounds on ${unlogged.length === 1 ? "this agent" : "these agents"} are left out.`}
            </>
          }
        />
        <StatTile label="Ability uses" value={num(uses)} sub={`${plural(d.abilities.length, "ability", "abilities")}, ${plural(new Set(d.abilities.map((a) => a.agent_id)).size, "agent")}`} />
        <StatTile label="Rounds counted" value={num(rounds)} sub="for each player separately" />
      </StatGrid>
      <Parts className="mt-10" parts={PHASES.map((p) => ({ key: p.key, label: p.label, n: sum(p.key), color: p.color, sub: plural(sum(p.key), "use") }))} />
    </Section>
  );
}

/* ───────────── abilities ───────────── */

function PhaseLegend() {
  return (
    <span className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {PHASES.map((p) => (
        <span key={p.key} className="inline-flex items-center gap-2">
          <i className={cn("size-3", !p.color && "border-[1.5px] border-hollow")} style={p.color ? { background: p.color } : undefined} aria-hidden />
          {p.label}
        </span>
      ))}
    </span>
  );
}

function AbilityTable({ rows, unlogged, side }: { rows: Ability[]; unlogged: string[]; side?: Side }) {
  const agents = useAgents();
  const figure = "type-figure text-[1.375rem]";
  const columns: Column<Ability>[] = [
    {
      key: "ability",
      header: "Ability",
      className: "h-13",
      sort: (r) => prettyId(r.ability),
      cell: (r) => {
        const slot = SLOT[r.slot ?? ""];
        return (
          <span className="flex items-center gap-3">
            <kbd className="grid size-7 shrink-0 place-items-center bg-muted font-sans text-sm font-semibold text-muted-foreground" {...tip(slot?.title ?? "No key")}>
              {slot?.key ?? "·"}
            </kbd>
            <span className="flex flex-col leading-tight">
              <span className="text-[0.9375rem] font-semibold">{prettyId(r.ability)}</span>
              <span className="text-xs text-muted-foreground">{r.agent_name ?? agents.name(r.agent_id)}</span>
            </span>
          </span>
        );
      },
    },
    { key: "pr", header: "Uses per round", align: "right", sort: (r) => r.per_round, cell: (r) => <span className={figure}>{num(r.per_round, 2)}</span> },
    {
      key: "wl",
      header: "Per won / lost round",
      align: "right",
      sort: (r) => (r.per_round_won ?? 0) - (r.per_round_lost ?? 0),
      cell: (r) => (
        <>
          {num(r.per_round_won, 2)} <span className="text-faint">/</span> {num(r.per_round_lost, 2)}
        </>
      ),
      info: "Uses per round in the rounds that the player's team won, then in those it lost. Sorting goes by the difference.",
    },
    { key: "phase", header: "When it is used, % of uses", className: "wide:w-[30%] wide:pl-6", headerClassName: "wide:pl-6", sort: (r) => r.buy / r.casts, cell: (r) => <PhaseBar r={r} />, info: "From left to right in the order of the round. Rounds without a plant count as before the plant. Sorting goes by the buy phase." },
    {
      key: "t",
      header: "Typical time",
      align: "right",
      sort: (r) => r.median_t_s,
      cell: (r) => (r.median_t_s === null ? DASH : <span className={figure}>{num(r.median_t_s)} s</span>),
      info: "Median time after the buy phase, for uses during the round: half of them come earlier, half later.",
    },
  ];
  if (!side)
    columns.push({
      key: "atk",
      header: "On attack",
      align: "right",
      sort: (r) => r.attack / r.casts,
      cell: (r) => (
        <span className="inline-flex items-center gap-2.5">
          <RateMeter value={r.attack / r.casts} baseline={0.5} color={SIDE.attacker} className="w-12" />
          <span className="w-9">{pct(r.attack / r.casts)}</span>
        </span>
      ),
      info: "Share of the uses that came on attack. The white line is 50%.",
    });
  columns.push(
    { key: "casts", header: "Uses", align: "right", sort: (r) => r.casts, cell: (r) => num(r.casts) },
    { key: "rounds", header: "Rounds on the agent", align: "right", className: "text-muted-foreground", sort: (r) => r.agent_rounds, cell: (r) => num(r.agent_rounds) },
  );

  return (
    <Section
      id="abilities"
      label="Abilities"
      title="Ability usage"
      info="Uses per round: uses divided by the rounds in which a player was on that agent. Uses after the round was decided are left out of the rates, because nearly all of them are by the team that had just won. Players on the winning side often live longer and have more time for their abilities, so a gap between won and lost rounds is an observation, not proof that the ability wins rounds."
      aside={
        <>
          <p>How often each ability is used from the buy phase until the round is decided, when in the round, and how often in won and in lost rounds.</p>
          <PhaseLegend />
        </>
      }
    >
      <DataTable caption="Ability usage" rows={rows} rowKey={(r) => `${r.agent_id}:${r.ability}`} defaultSort="casts" limit={SHOWN} unit="abilities" columns={columns} />
      {unlogged.length > 0 && (
        <Note>
          Not in the table: the ultimate of {list(unlogged.map(agents.name))}. GRID does not log {unlogged.length === 1 ? "it" : "them"}.
        </Note>
      )}
    </Section>
  );
}

/** Uses by phase as one bar. A share is printed where its segment has room for the text. */
function PhaseBar({ r }: { r: Ability }) {
  const parts = PHASES.filter((p) => r[p.key] > 0).map((p) => ({ ...p, n: r[p.key], share: r[p.key] / r.casts }));
  return (
    <div data-grow="seam" className="tabular flex h-6 w-44 gap-0.5 text-xs leading-none font-semibold wide:w-full" {...markTip(parts.map((p) => `${p.label}: ${pct(p.share)} (${num(p.n)})`).join(", "))}>
      {parts.map((p) => (
        <span key={p.key} className={cn("@container grid h-full min-w-0.5 place-items-center overflow-hidden", !p.color && "border-[1.5px] border-hollow")} style={{ width: `${(p.share * 100).toFixed(2)}%`, ...(p.color ? { background: p.color } : {}), color: p.ink }}>
          <span className="hidden @min-[32px]:inline">{pct(p.share)}</span>
        </span>
      ))}
    </div>
  );
}

/* ───────────── timing ───────────── */

/** Start of each 5-second window, in seconds after the buy phase. */
const WINDOWS = Array.from({ length: 24 }, (_, i) => i * 5);
const span = (i: number) => `${WINDOWS[i]}–${WINDOWS[i] + 5} s`;
const TIMING_ROW = "grid grid-cols-[minmax(0,14rem)_minmax(0,1fr)_3.5rem] gap-4 phone:grid-cols-[minmax(0,7rem)_minmax(0,1fr)_2.75rem] phone:gap-2";

function Timing({ d, color }: { d: Usage; color: string }) {
  const rows = useMemo(() => {
    const counts = new Map(d.timing.map((t) => [`${t.ability}:${t.bucket_s}`, t.casts]));
    return d.abilities.flatMap((a) => {
      const uses = WINDOWS.map((w) => counts.get(`${a.ability}:${w}`) ?? 0);
      const total = uses.reduce((x, y) => x + y, 0);
      return total ? [{ ability: a.ability, agent: a.agent_name, median: a.median_t_s, uses, total }] : [];
    });
  }, [d]);
  // The full color starts a little below the highest share, so that one extreme ability does not make all others dark.
  const shares = rows.flatMap((r) => r.uses.map((n) => n / r.total)).sort((a, b) => b - a);
  const peak = shares[Math.floor(shares.length * 0.03)] || 1;
  return (
    <Section
      id="timing"
      label="Timing"
      title="Timing in the round"
      info="Uses during the round, up to 2 minutes after the buy phase. Each row adds up to 100%, so rows compare the timing and not the amount. The number on the right is the median time: half of the uses come earlier, half later."
      aside={<p>When the most used abilities come, in windows of 5 seconds after the buy phase. A brighter field holds a larger share of the uses of that ability.</p>}
    >
      {rows.length ? (
        <ChartFrame
          legend={
            <span className="inline-flex items-center gap-2">
              Few
              <span className="flex" aria-hidden>
                {[0.1, 0.32, 0.55, 0.78, 1].map((x) => (
                  <i key={x} className="h-3 w-5" style={{ background: heat(color, x) }} />
                ))}
              </span>
              Many of its uses
            </span>
          }
          chart={
            <div className="flex flex-col gap-[3px]">
              {rows.map((r) => (
                <div key={r.ability} className={cn("items-center", TIMING_ROW)}>
                  <span className="min-w-0 leading-tight">
                    <span className="block truncate text-[0.9375rem] font-semibold phone:text-sm">{prettyId(r.ability)}</span>
                    <span className="block truncate text-xs text-muted-foreground">{r.agent}</span>
                  </span>
                  <span className="flex h-9 gap-px" role="img" aria-label={`${prettyId(r.ability)}: most often ${span(r.uses.indexOf(Math.max(...r.uses)))} after the buy phase, median ${num(r.median)} seconds`}>
                    {r.uses.map((n, i) => (
                      <i key={i} className="h-full flex-1 bg-card" style={n ? { background: heat(color, Math.min(1, Math.sqrt(n / r.total / peak))) } : undefined} {...tip(`${prettyId(r.ability)}, ${span(i)}: ${pct(n / r.total, 1)}, ${num(n)} of ${num(r.total)} uses`)} />
                    ))}
                  </span>
                  <span className="type-figure text-right text-xl">{r.median === null ? DASH : `${num(r.median)} s`}</span>
                </div>
              ))}
              <div aria-hidden className={cn("tabular pt-1 text-xs text-muted-foreground", TIMING_ROW)}>
                <span />
                <span className="grid grid-cols-6">
                  {WINDOWS.filter((w) => w % 20 === 0).map((w) => (
                    <span key={w}>
                      {w}
                      <span className="phone:hidden"> s</span>
                    </span>
                  ))}
                </span>
                <span className="text-right">median</span>
              </div>
            </div>
          }
          table={<MiniTable head={["After the buy phase", ...rows.map((r) => prettyId(r.ability))]} rows={WINDOWS.map((_, i) => [span(i), ...rows.map((r) => `${pct(r.uses[i] / r.total, 1)} (${num(r.uses[i])})`)])} />}
        />
      ) : (
        <EmptyState title="No uses during a round">The selection used abilities only before or after the rounds.</EmptyState>
      )}
    </Section>
  );
}

/** From the dark ground to the full color. */
const heat = (color: string, share: number) => `color-mix(in oklab, ${color} ${Math.round(10 + 90 * share)}%, #15171b)`;

/* ───────────── series by series ───────────── */

function VolumeBySeries({ rows, opponents, color }: { rows: S["SeriesUsage"][]; opponents: Map<string, string>; color: string }) {
  const data = rows.map((r, i) => ({ ...r, i, opponent: opponents.get(r.series_id) }));
  const uses = rows.reduce((n, r) => n + r.casts, 0);
  const rounds = rows.reduce((n, r) => n + r.player_rounds, 0);
  // A day and a month can mean two different years.
  const years = new Set(rows.map((r) => r.scheduled_start.slice(0, 4))).size;
  const tick = (v: unknown) => (years > 1 ? date : shortDate)(data[Number(v)]?.scheduled_start);
  return (
    <Section
      id="volume"
      label="Series"
      title="Utility volume by series"
      info="How much is used depends on the agents and on how long the rounds last, so read it together with the table above."
      aside={<p>Ability uses per player and round in each series, buy phase included, oldest to newest.</p>}
    >
      {data.length ? (
        <ChartFrame
          legend={<LegendItem line color={INK.primary} label="Average of all these rounds" />}
          chart={
            <LineTrend
              data={data}
              x="i"
              height={300}
              series={[{ key: "casts_per_player_round", label: "Uses per player and round", color }]}
              fmt={(v) => v.toFixed(2)}
              xFmt={tick}
              reference={rounds ? { value: uses / rounds, label: "Avg" } : undefined}
              tipLabel={(r) => (
                <>
                  {r.opponent ? `vs ${r.opponent}` : r.event}
                  <span className="block font-normal">
                    {r.opponent && `${r.event}, `}
                    {date(r.scheduled_start)}
                  </span>
                  <span className="block font-normal">{plural(r.player_rounds, "round")} counted</span>
                </>
              )}
            />
          }
          table={
            <MiniTable
              head={["Date", "Opponent", "Event", "Uses", "Rounds counted", "Uses per player and round"]}
              rows={data.map((r) => [date(r.scheduled_start), r.opponent ?? DASH, r.event, num(r.casts), num(r.player_rounds), num(r.casts_per_player_round, 2)])}
            />
          }
        />
      ) : (
        <EmptyState title="No series with the current filters" />
      )}
    </Section>
  );
}

/* ───────────── opening sequences ───────────── */

/** The API sends at most this many sequences, each seen in at least MIN_SEEN rounds. */
const MAX_SEQUENCES = 20;
const MIN_SEEN = 5;
/** With fewer rounds than this, the share of rounds won is little more than chance. */
const FEW = 20;

/** `rows` is null while the selection is not one whole team. */
function Openings({ rows, team, narrowed, side }: { rows: S["OpeningPattern"][] | null; team?: string; narrowed: boolean; side?: Side }) {
  const agents = useAgents();
  const which = side ? ` on ${sideName(side).toLowerCase()}` : "";
  const count = rows?.length === MAX_SEQUENCES ? `The ${MAX_SEQUENCES} most frequent sequences${which}, each in ${MIN_SEEN} or more rounds.` : `Every sequence${which} that came up in ${MIN_SEEN} or more rounds.`;
  return (
    <Section
      id="openings"
      label="Openings"
      title="Recurring opening utility"
      info="Observation: how often an opening comes up and how those rounds went. Whether the opening is the reason for the result is a hypothesis to check on video."
      aside={
        <>
          <p>The first two abilities that the whole team uses after the buy phase and before a plant.{rows && ` ${count}`}</p>
          {rows && <EvidenceBadge kind="observation" />}
        </>
      }
    >
      {!rows ? (
        <EmptyState title={narrowed ? "Only for a whole team" : "Choose a team"}>
          {narrowed ? "Recurring opening utility is about the whole team, so it is hidden while a player or an agent is chosen." : "Choose a team at the top of the page, without a player or an agent, to see which opening utility it repeats."}
        </EmptyState>
      ) : rows.length ? (
        <DataTable
          caption={`Recurring opening utility${team ? ` of ${team}` : ""}`}
          rows={rows}
          rowKey={(r) => `${r.side}:${r.sequence}`}
          defaultSort="rounds"
          limit={10}
          unit="openings"
          columns={[
            {
              key: "seq",
              header: "First two abilities",
              className: "h-14",
              cell: (r) => (
                <span className="inline-flex items-center gap-3">
                  {r.sequence.split(" > ").map((step, i) => {
                    const [agent, ability] = step.split(":");
                    return (
                      <span key={i} className="inline-flex items-center gap-3">
                        {i > 0 && (
                          <>
                            <ArrowRight className="size-4 text-faint" strokeWidth={2.4} aria-hidden />
                            <span className="sr-only">then</span>
                          </>
                        )}
                        <span className={cn("flex flex-col leading-tight", i === 0 && "min-w-34 phone:min-w-0")}>
                          <span className="text-[0.9375rem] font-semibold">{prettyId(ability)}</span>
                          <span className="text-xs text-muted-foreground">{agents.name(agent)}</span>
                        </span>
                      </span>
                    );
                  })}
                </span>
              ),
            },
            {
              key: "side",
              header: "Side",
              sort: (r) => r.side,
              cell: (r) => (
                <span className="inline-flex items-center gap-2">
                  <SideDot side={r.side} />
                  {sideName(r.side)}
                </span>
              ),
            },
            { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => <span className="type-figure text-[1.375rem]">{num(r.rounds)}</span> },
            { key: "share", header: "Share of rounds on that side", align: "right", sort: (r) => r.share_of_side_rounds, cell: (r) => pct(r.share_of_side_rounds, 1) },
            {
              key: "wr",
              header: "Rounds won",
              align: "right",
              sort: (r) => r.win_rate,
              info: `A gray rate comes from fewer than ${FEW} rounds: little more than chance.`,
              cell: (r) => <RateOf rate={r.win_rate} n={r.rounds} min={FEW} digits={0} />,
            },
            {
              key: "fk",
              header: "First kill at",
              align: "right",
              sort: (r) => r.median_first_kill_ms,
              cell: (r) => (r.median_first_kill_ms === null ? DASH : `${Math.round(r.median_first_kill_ms / 1000)} s`),
              info: "Median time after the buy phase of the first kill in these rounds, by either team.",
            },
          ]}
        />
      ) : (
        <EmptyState title="No opening came up often enough">
          No pair of first abilities was used in {MIN_SEEN} or more rounds{which}. Widen the filters in the strip above.
        </EmptyState>
      )}
    </Section>
  );
}

/* ───────────── positions ───────────── */

const AIM = 450; // length of the view line, in map units
/** The API sends at most this many zones. */
const MAX_ZONES = 25;

function Positions({ choice, map, maps, ability, abilities }: { choice: Choice; map: string | undefined; maps: MapCount[] | undefined; ability: string | undefined; abilities: Ability[] }) {
  const { scope, params, searchParams, setParams } = useScope();
  const agents = useAgents();
  const switchId = useId();
  const phases = PHASES.filter((p) => p.key !== "between");
  const phase = phases.find((p) => p.key === searchParams.get("phase"))?.key;
  const precise = searchParams.get("precise") === "true";
  const [mode, setMode] = useState<"points" | "density">("points");
  const q = useApi<S["UtilityPositions"]>(map ? "/utility/positions" : null, {
    ...params,
    ...choice,
    map: undefined,
    map_name: map,
    ability,
    phase,
    precise_only: precise || undefined,
  });
  const side = useSettled(choice.side, q);

  return (
    <Section
      id="positions"
      label="Positions"
      title="Where utility is used from"
      info={`Positions come from GRID's extra ability file and are estimated between two logged positions of the player. In most VCT Americas 2025 matches GRID logged a position only about once per second, so those points are approximate. “Precise positions only” leaves them out. ${ZONE_NOTE}`}
      aside={<p>Where the player stood, with a short line in the direction of the view. GRID does not log where the smoke, flash or trap landed.</p>}
    >
      <Controls className="mb-6">
        <Control label="Map">
          {scope.map ? (
            // The map filter of the whole page decides here too, so that the two cannot disagree.
            <span className="inline-flex h-9 items-center gap-2 bg-card px-3 text-sm">
              <b className="font-semibold">{mapName(scope.map)}</b> <span className="text-muted-foreground">chosen in the strip above</span>
            </span>
          ) : (
            <Select value={map ?? ""} onValueChange={(v) => setParams({ map_name: v })}>
              <SelectTrigger className="w-36" aria-label="Map of the drawing">
                <SelectValue placeholder="Map" />
              </SelectTrigger>
              <SelectContent>
                {(maps ?? []).map((m) => (
                  <SelectItem key={m.map} value={m.map} note={num(m.games)}>
                    {mapName(m.map)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Control>
        <Control label="Ability">
          <Select value={ability ?? ALL} onValueChange={(v) => setParams({ ability: v === ALL ? null : v })}>
            <SelectTrigger className="w-52" aria-label="Ability">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All abilities</SelectItem>
              {abilities.map((a) => (
                <SelectItem key={a.ability} value={a.ability} note={a.agent_name ?? agents.name(a.agent_id)}>
                  {prettyId(a.ability)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Control>
        <Control label="Part of the round">
          <Segmented label="Part of the round" value={phase ?? ALL} onChange={(v) => setParams({ phase: v === ALL ? null : v })} options={[[ALL, "All"], ...phases.map((p) => [p.key, p.label] as const)]} />
        </Control>
        <Control label="Show">
          <Segmented
            label="Show"
            value={mode}
            onChange={setMode}
            options={[
              ["points", "Points"],
              ["density", "Density"],
            ]}
          />
        </Control>
        <div className="flex h-9 items-center gap-2.5">
          <Switch id={switchId} checked={precise} onCheckedChange={(v) => setParams({ precise: v || null })} />
          <Label htmlFor={switchId} className="text-sm">
            Precise positions only
          </Label>
        </div>
      </Controls>

      {maps && !map ? (
        <EmptyState title="No maps with the current filters" />
      ) : (
        <QueryView
          query={q}
          loading={<LoadingBlock rows={12} />}
          isEmpty={(d) => d.count === 0}
          empty={
            <EmptyState title={map ? `No uses with a position on ${mapName(map)} for this selection` : "No uses with a position"}>
              Choose another map, all abilities or all parts of the round{precise ? ", or switch off “Precise positions only”" : ""}.
            </EmptyState>
          }
        >
          {(d) => <PositionPlot d={d} mode={mode} side={side} />}
        </QueryView>
      )}
    </Section>
  );
}

function PositionPlot({ d, mode, side }: { d: S["UtilityPositions"]; mode: "points" | "density"; side?: Side }) {
  const agents = useAgents();
  const mark = useZoneMark(d.zones);
  const rows = useSoftRows<HTMLDivElement>(d.zones);
  const geometry = useApi<S["MapGeometryOut"]>(`/maps/${encodeURIComponent(d.map)}/geometry`, undefined, { staleTime: 60 * 60_000 });
  const g = geometry.data?.map === d.map ? geometry.data : null;
  const heatColor = side ? SIDE[side] : HEAT;
  const points = useMemo<PlotPoint[]>(
    () =>
      d.points.map((c) => {
        const looks = c.view_x !== null && c.view_y !== null;
        const length = looks ? Math.hypot(c.view_x as number, c.view_y as number) || 1 : 1;
        return {
          x: c.x,
          y: c.y,
          x2: looks ? c.x + ((c.view_x as number) / length) * AIM : null,
          y2: looks ? c.y + ((c.view_y as number) / length) * AIM : null,
          color: c.side === "attacker" ? SIDE.attacker : SIDE.defender,
          r: 3,
          tip: (
            <>
              <div className="font-semibold">
                {prettyId(c.ability)}, {agents.name(c.agent_id)}
              </div>
              <div className="text-muted-foreground">
                {[
                  sideName(c.side),
                  PHASES.find((p) => p.key === c.phase)?.label.toLowerCase(),
                  c.t_ms !== null && c.t_ms >= 0 && `${Math.round(c.t_ms / 1000)}s after the buy phase`,
                  c.zone,
                  c.low_rate && "approximate position",
                ]
                  .filter(Boolean)
                  .join(", ")}
              </div>
            </>
          ),
        };
      }),
    [d.points, agents],
  );
  const columns: Column<S["ZoneCasts"]>[] = [
    {
      key: "casts",
      header: "Uses",
      align: "right",
      sort: (r) => r.casts,
      cell: (r) => (
        <>
          {num(r.casts)} <span className="inline-block w-12 text-xs text-muted-foreground">{pct(r.share, 1)}</span>
        </>
      ),
      info: "Number of uses in the zone, and their share of all uses with a position.",
    },
  ];
  if (!side)
    columns.push({
      key: "atk",
      header: "On attack",
      align: "right",
      sort: (r) => r.attack / r.casts,
      cell: (r) => (
        <span className="inline-flex items-center gap-2.5">
          <RateMeter value={r.attack / r.casts} baseline={0.5} color={SIDE.attacker} className="w-24 phone:w-14" />
          <span className="w-9">{pct(r.attack / r.casts)}</span>
        </span>
      ),
      info: "Share of the uses in the zone that came on attack. The white line is 50%.",
    });

  return (
    <div className="halves items-start gap-y-9">
      <div className="min-w-0">
        {g || geometry.error ? (
          <MapPlot
            bare
            className="[--map-height:clamp(22rem,43vw,40rem)] phone:[--map-height:min(96vw,40rem)]"
            ariaLabel={`${mapName(d.map)} from above, with the positions of ${num(d.count)} ability uses. The zones next to it have the same uses in numbers.`}
            points={points}
            side={side ?? "all"}
            mode={mode}
            showLines={mode === "points"}
            densityColor={heatColor}
            bounds={g?.bounds}
            outline={g?.outline}
            sites={(g?.sites ?? []).map((s) => ({ label: s.site, x: s.centroid_x, y: s.centroid_y }))}
            callouts={g?.callouts}
            highlightZone={mark.zone}
          />
        ) : (
          <LoadingBlock rows={12} />
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
          {mode === "points" ? (
            <>
              <LegendItem color={SIDE.attacker} label="Attack" />
              <LegendItem color={SIDE.defender} label="Defense" />
            </>
          ) : (
            <HeatLegend color={heatColor} what="uses" />
          )}
          <span className="tabular">
            {num(d.count)} of {plural(d.total, "use")} with a position{d.count < d.total && " (random sample)"}
          </span>
        </div>
        {(d.low_rate_share ?? 0) > 0 && (
          <Flag tone="warn" sign="caution" className="mt-2">
            {pct(d.low_rate_share)} of these positions are approximate
          </Flag>
        )}
      </div>
      <div ref={rows} className="min-w-0">
        <h3 className="text-lg leading-tight font-bold">Uses by zone</h3>
        <p className="mt-1 mb-3 text-sm text-muted-foreground">
          {d.zones.length === MAX_ZONES && `The ${MAX_ZONES} zones with the most uses. `}
          {d.zones.length > 0 && "Point at a zone to see it on the map, click its name to keep it marked."}
        </p>
        {d.zones.length ? <ZoneTable caption={`Ability uses by zone on ${mapName(d.map)}`} rows={d.zones} mark={mark} defaultSort="casts" columns={columns} /> : <EmptyState title="No zone names for this map" />}
      </div>
    </div>
  );
}
