"use client";

import { Info, X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { ChartFrame, LegendItem, MiniTable } from "@/components/charts/chart-frame";
import { LineTrend } from "@/components/charts/charts";
import { MapPlot, type PlotPoint } from "@/components/charts/map-plot";
import { PlayerPicker } from "@/components/domain/player-picker";
import { TeamPicker } from "@/components/domain/team-picker";
import { EvidenceBadge, SideDot } from "@/components/kit/badges";
import { DataTable, type Column } from "@/components/kit/data-table";
import { Panel } from "@/components/kit/panel";
import { Segmented } from "@/components/kit/segmented";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useAgents } from "@/lib/agents";
import type { S } from "@/lib/api";
import { DASH, date, mapName, num, pct, plural, prettyId, shortDate, side as sideName } from "@/lib/format";
import { INK, OTHER, SERIES, SIDE } from "@/lib/palette";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { ZONE_NOTE } from "@/lib/sites";
import { cn } from "@/lib/utils";

type Usage = S["UtilitySummary"];
type Ability = S["AbilityStats"];
type Side = "attacker" | "defender";
type Choice = { team?: string; player?: string; agent?: string; side?: Side };
type MapCount = { map: string; games: number };

const ALL = "all";

/** Default keys of the game. A passive ability has none. */
const SLOT: Record<string, { key: string; title: string }> = {
  GRENADE: { key: "C", title: "Default key C" },
  ABILITY_1: { key: "Q", title: "Default key Q" },
  ABILITY_2: { key: "E", title: "Default key E" },
  ULTIMATE: { key: "X", title: "Ultimate, default key X" },
};

/** In the order of a round. */
const PHASES = [
  { key: "buy", label: "Buy phase", color: SERIES[0], ink: INK.surface },
  { key: "live", label: "Before the plant", color: SERIES[1], ink: INK.surface },
  { key: "post_plant", label: "After the plant", color: SERIES[2], ink: INK.surface },
  { key: "between", label: "After the round", color: OTHER, ink: INK.primary },
] as const;

export function UtilityView() {
  const { scope, params, searchParams, setParams } = useScope();
  const agents = useAgents();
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-3 ring-1 ring-border">
        <TeamPicker value={team} onChange={(id) => choose({ team: id, player: null })} placeholder="All teams" className="w-[calc(50%-0.25rem)] sm:w-48" />
        <PlayerPicker value={player} teamId={team} onChange={(id) => choose({ player: id })} placeholder="All players" className="w-[calc(50%-0.25rem)] sm:w-48" />
        <Select value={agent ?? ALL} onValueChange={(v) => choose(v === ALL ? { agent: null } : { agent: v, ability: null })}>
          <SelectTrigger size="sm" className="h-8 w-[calc(50%-0.25rem)] text-xs sm:w-40" aria-label="Agent">
            <SelectValue placeholder="All agents" />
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
        <Segmented
          label="Side"
          value={side ?? ALL}
          onChange={(v) => setParams({ side: v === ALL ? null : v })}
          options={[
            [ALL, "Both sides"],
            ["attacker", <><SideDot side="attacker" /> Attack</>],
            ["defender", <><SideDot side="defender" /> Defense</>],
          ]}
        />
        {(team || player || agent || side) && (
          <Button variant="ghost" size="sm" onClick={() => setParams({ team: null, player: null, agent: null, side: null, ability: null, map_name: null })}>
            <X /> Clear
          </Button>
        )}
        <span className="basis-full text-[11px] text-muted-foreground min-[1400px]:ml-auto min-[1400px]:basis-auto">The filters at the top of the page also apply.</span>
      </div>

      <QueryView
        query={q}
        loading={<LoadingBlock rows={12} />}
        isEmpty={(d) => d.abilities.length === 0}
        empty={
          <EmptyState title="No ability uses for this selection">
            {team && player
              ? "The player may not have played for this team. Clear one of the two, or widen the filters at the top of the page."
              : "Clear a choice above, or widen the filters at the top of the page (circuit, event, map or dates)."}
          </EmptyState>
        }
      >
        {(d) => (
          <div className="flex flex-col gap-4">
            <Tiles d={d} />
            <AbilityTable rows={abilities} unlogged={d.ultimates.agents_not_logged} side={side} />
            <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-4", (team || player) && "xl:grid-cols-2")}>
              <Timing d={d} />
              {(team || player) && <VolumeBySeries rows={d.per_series} opponents={record.opponents} />}
            </div>
            {team && !player && !agent ? (
              <Openings rows={d.opening_patterns} side={side} />
            ) : (
              <p className="rounded-xl bg-card px-4 py-3 text-xs text-muted-foreground ring-1 ring-border">
                {team
                  ? "Recurring opening utility is about the whole team, so it is hidden while a player or an agent is chosen."
                  : "Choose a team, without a player or an agent, to see which opening utility it repeats."}
              </p>
            )}
            <Positions choice={choice} map={scope.map ?? ownMap ?? record.maps?.[0]?.map} maps={record.maps} ability={ability} abilities={abilities} />
          </div>
        )}
      </QueryView>
    </div>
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

function Tiles({ d }: { d: Usage }) {
  const agents = useAgents();
  const sum = (key: "casts" | "buy" | "live" | "post_plant") => d.abilities.reduce((n, a) => n + a[key], 0);
  const uses = sum("casts");
  // The rounds of an agent repeat on each of its abilities.
  const rounds = [...new Map(d.abilities.map((a) => [a.agent_id, a.agent_rounds])).values()].reduce((a, b) => a + b, 0);
  const perRound = (n: number) => num(rounds ? n / rounds : null, 2);
  const { casts, player_rounds, per_100_rounds, agents_not_logged: unlogged } = d.ultimates;
  return (
    <StatGrid>
      <StatTile label="Ability uses per round" value={perRound(sum("live") + sum("post_plant"))} sub={`per player, after the buy phase (${perRound(sum("buy") + sum("live") + sum("post_plant"))} with it)`} accent />
      <StatTile label="Rounds counted" value={num(rounds)} sub="for each player separately" />
      <StatTile label="Ability uses" value={num(uses)} sub={`${plural(d.abilities.length, "ability", "abilities")}, ${plural(new Set(d.abilities.map((a) => a.agent_id)).size, "agent")}`} />
      <StatTile label="In the buy phase" value={pct(uses ? sum("buy") / uses : null)} sub={`${num(sum("buy"))} of ${num(uses)} uses`} />
      <StatTile label="After the plant" value={pct(uses ? sum("post_plant") / uses : null)} sub={`${num(sum("post_plant"))} of ${num(uses)} uses`} />
      <StatTile
        label="Ultimates"
        value={per_100_rounds === null ? "not logged" : num(per_100_rounds, 1)}
        sub={per_100_rounds === null ? `GRID does not log ${unlogged.length === 1 ? "this ultimate" : "these ultimates"}` : `per 100 rounds (${num(casts)} in ${num(player_rounds)})`}
        info={
          <>
            How often a player uses the ultimate in 100 rounds.
            {unlogged.length > 0 && ` GRID does not log the ultimate of ${list(unlogged.map(agents.name))}, so rounds on ${unlogged.length === 1 ? "this agent" : "these agents"} are left out.`}
          </>
        }
      />
    </StatGrid>
  );
}

/* ───────────── abilities ───────────── */

function AbilityTable({ rows, unlogged, side }: { rows: Ability[]; unlogged: string[]; side?: Side }) {
  const agents = useAgents();
  const columns: Column<Ability>[] = [
    {
      key: "ability",
      header: "Ability",
      sort: (r) => prettyId(r.ability),
      cell: (r) => {
        const slot = SLOT[r.slot ?? ""];
        return (
          <span className="flex items-center gap-2">
            <kbd className="grid size-5 shrink-0 place-items-center rounded bg-muted text-[10.5px] font-semibold text-muted-foreground" title={slot?.title ?? "No key"}>
              {slot?.key ?? "·"}
            </kbd>
            {/* Two lines on phones, where this column stays in place while the others scroll. */}
            <span className="flex flex-col sm:flex-row sm:items-baseline sm:gap-2">
              <span className="font-medium">{prettyId(r.ability)}</span>
              <span className="text-[11px] text-muted-foreground">{r.agent_name ?? agents.name(r.agent_id)}</span>
            </span>
          </span>
        );
      },
    },
    { key: "casts", header: "Uses", align: "right", sort: (r) => r.casts, cell: (r) => num(r.casts) },
    { key: "rounds", header: "Rounds on the agent", align: "right", sort: (r) => r.agent_rounds, cell: (r) => num(r.agent_rounds) },
    { key: "pr", header: "Uses per round", align: "right", sort: (r) => r.per_round, cell: (r) => num(r.per_round, 2) },
    {
      key: "wl",
      header: "Per won / lost round",
      align: "right",
      sort: (r) => (r.per_round_won ?? 0) - (r.per_round_lost ?? 0),
      cell: (r) => `${num(r.per_round_won, 2)} / ${num(r.per_round_lost, 2)}`,
      info: "Uses per round in the rounds that the player's team won, then in those it lost. Sorting goes by the difference.",
    },
    { key: "phase", header: "When it is used, % of uses", sort: (r) => r.buy / r.casts, cell: (r) => <PhaseBar r={r} />, info: "From left to right in the order of the round. Rounds without a plant count as before the plant. Sorting goes by the buy phase." },
    {
      key: "t",
      header: "Typical time",
      align: "right",
      sort: (r) => r.median_t_s,
      cell: (r) => (r.median_t_s === null ? DASH : `${num(r.median_t_s)}s`),
      info: "Median time after the buy phase, for uses during the round: half of them come earlier, half later.",
    },
  ];
  if (!side) columns.push({ key: "atk", header: "On attack, % of uses", align: "right", sort: (r) => r.attack / r.casts, cell: (r) => pct(r.attack / r.casts) });

  return (
    <Panel
      title="Ability usage"
      description="How often each ability is used from the buy phase until the round is decided, when in the round, and how often in won and in lost rounds"
      info="Uses per round: uses divided by the rounds in which a player was on that agent. Uses after the round was decided are left out of the rates, because nearly all of them are by the team that had just won. Players on the winning side often live longer and have more time for their abilities, so a gap between won and lost rounds is an observation, not proof that the ability wins rounds."
      action={
        <span className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          {PHASES.map((p) => (
            <LegendItem key={p.key} color={p.color} label={p.label} />
          ))}
        </span>
      }
      footer={unlogged.length > 0 && `Not in the table: the ultimate of ${list(unlogged.map(agents.name))}. GRID does not log ${unlogged.length === 1 ? "it" : "them"}.`}
      bodyClassName="pt-2"
    >
      <DataTable dense maxHeight={520} caption="Ability usage" rows={rows} rowKey={(r) => `${r.agent_id}:${r.ability}`} defaultSort="casts" columns={columns} />
    </Panel>
  );
}

/** Uses by phase as one bar. A share is printed where its segment has room for the text. */
function PhaseBar({ r }: { r: Ability }) {
  const parts = PHASES.filter((p) => r[p.key] > 0).map((p) => ({ ...p, n: r[p.key], share: r[p.key] / r.casts }));
  const text = parts.map((p) => `${p.label}: ${pct(p.share)} (${num(p.n)})`);
  return (
    <div className="tabular flex h-4 w-36 gap-[2px] text-[11px] leading-none font-semibold sm:w-44" role="img" aria-label={text.join(", ")} title={text.join("\n")}>
      {parts.map((p) => (
        <div key={p.key} className="@container grid h-full place-items-center overflow-hidden first:rounded-l-[3px] last:rounded-r-[3px]" style={{ width: `${p.share * 100}%`, background: p.color, color: p.ink }}>
          <span className="hidden @min-[26px]:inline">{pct(p.share)}</span>
        </div>
      ))}
    </div>
  );
}

/* ───────────── timing ───────────── */

/** Start of each 5-second window, in seconds after the buy phase. */
const WINDOWS = Array.from({ length: 24 }, (_, i) => i * 5);
const TIMING_ROW = "grid grid-cols-[6.5rem_minmax(0,1fr)_2.5rem] gap-2 sm:grid-cols-[8.5rem_minmax(0,1fr)_2.5rem]";

function Timing({ d }: { d: Usage }) {
  const rows = useMemo(() => {
    const counts = new Map(d.timing.map((t) => [`${t.ability}:${t.bucket_s}`, t.casts]));
    return d.abilities.flatMap((a) => {
      const uses = WINDOWS.map((w) => counts.get(`${a.ability}:${w}`) ?? 0);
      const total = uses.reduce((x, y) => x + y, 0);
      return total ? [{ ability: a.ability, agent: a.agent_name, median: a.median_t_s, uses, total }] : [];
    });
  }, [d]);
  const [tip, setTip] = useState<{ row: (typeof rows)[number]; i: number; x: number; y: number } | null>(null);
  const peak = Math.max(...rows.flatMap((r) => r.uses.map((n) => n / r.total)));
  const span = (i: number) => `${WINDOWS[i]}–${WINDOWS[i] + 5}s`;

  if (!rows.length) {
    return (
      <Panel title="Timing in the round">
        <EmptyState title="No uses during a round">The selection used abilities only before or after the rounds.</EmptyState>
      </Panel>
    );
  }
  return (
    <Panel
      title="Timing in the round"
      description="When the most used abilities come, in windows of 5 seconds after the buy phase"
      info="Uses during the round, up to 2 minutes after the buy phase. Each row adds up to 100%, so rows compare the timing and not the amount. The number on the right is the median time: half of the uses come earlier, half later."
    >
      <ChartFrame
        legend={<LegendItem color={SERIES[0]} label="Brighter: a larger share of that ability's uses" />}
        chart={
          <div className="relative flex flex-col gap-1" onMouseLeave={() => setTip(null)}>
            {rows.map((r) => (
              <div key={r.ability} className={cn("items-center", TIMING_ROW)}>
                <span className="truncate text-[13px]" title={`${prettyId(r.ability)}, ${r.agent ?? ""}`}>
                  {prettyId(r.ability)}
                </span>
                <div className="flex h-6" role="img" aria-label={`${prettyId(r.ability)}: most often ${span(r.uses.indexOf(Math.max(...r.uses)))} after the buy phase, median ${num(r.median)} seconds`}>
                  {r.uses.map((n, i) => (
                    <div
                      key={i}
                      className="flex-1 border-r border-card"
                      onMouseEnter={(e) => {
                        const { offsetLeft, offsetTop, offsetWidth, offsetParent } = e.currentTarget;
                        const half = 96;
                        setTip({ row: r, i, x: Math.max(half, Math.min((offsetParent?.clientWidth ?? 0) - half, offsetLeft + offsetWidth / 2)), y: offsetTop });
                      }}
                    >
                      <div className={cn("h-full rounded-[2px]", !n && "bg-muted/50")} style={n ? { background: SERIES[0], opacity: 0.12 + 0.88 * Math.sqrt(n / r.total / peak) } : undefined} />
                    </div>
                  ))}
                </div>
                <span className="tabular text-right text-[11px] text-muted-foreground">{r.median === null ? DASH : `${num(r.median)}s`}</span>
              </div>
            ))}
            <div aria-hidden className={cn("text-[11px] text-muted-foreground", TIMING_ROW)}>
              <span />
              <div className="grid grid-cols-6">
                {WINDOWS.filter((w) => w % 20 === 0).map((w) => (
                  <span key={w}>{w}s</span>
                ))}
              </div>
              <span className="text-right">median</span>
            </div>
            {tip && (
              <div className="pointer-events-none absolute z-10 w-48 -translate-x-1/2 -translate-y-[calc(100%+6px)] rounded-lg bg-popover px-3 py-2 text-xs shadow-xl ring-1 ring-border" style={{ left: tip.x, top: tip.y }}>
                <div className="font-medium">
                  {prettyId(tip.row.ability)}, {span(tip.i)}
                </div>
                <div className="tabular text-muted-foreground">
                  {pct(tip.row.uses[tip.i] / tip.row.total, 1)}: {num(tip.row.uses[tip.i])} of {num(tip.row.total)} uses
                </div>
              </div>
            )}
          </div>
        }
        table={<MiniTable head={["After the buy phase", ...rows.map((r) => prettyId(r.ability))]} rows={WINDOWS.map((_, i) => [span(i), ...rows.map((r) => `${pct(r.uses[i] / r.total, 1)} (${num(r.uses[i])})`)])} />}
      />
    </Panel>
  );
}

/* ───────────── series by series ───────────── */

function VolumeBySeries({ rows, opponents }: { rows: S["SeriesUsage"][]; opponents: Map<string, string> }) {
  const data = rows.map((r, i) => ({ ...r, i, opponent: opponents.get(r.series_id) }));
  const uses = rows.reduce((n, r) => n + r.casts, 0);
  const rounds = rows.reduce((n, r) => n + r.player_rounds, 0);
  // A day and a month can mean two different years.
  const years = new Set(rows.map((r) => r.scheduled_start.slice(0, 4))).size;
  const tick = (v: unknown) => (years > 1 ? date : shortDate)(data[Number(v)]?.scheduled_start);
  return (
    <Panel
      title="Utility volume by series"
      description="Ability uses per player and round in each series, buy phase included, oldest to newest"
      info="How much is used depends on the agents and on how long the rounds last, so read it together with the table above."
    >
      {data.length ? (
        <ChartFrame
          chart={
            <LineTrend
              data={data}
              x="i"
              height={260}
              series={[{ key: "casts_per_player_round", label: "Uses per player and round", color: SERIES[0] }]}
              fmt={(v) => v.toFixed(2)}
              xFmt={tick}
              reference={rounds ? { value: uses / rounds, label: "Average" } : undefined}
              tipLabel={(r) => (
                <>
                  {r.opponent ? `vs ${r.opponent}` : r.event}
                  <div className="font-normal text-muted-foreground">
                    {r.opponent && `${r.event}, `}
                    {date(r.scheduled_start)}
                  </div>
                  <div className="font-normal text-muted-foreground">{plural(r.player_rounds, "round")} counted</div>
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
    </Panel>
  );
}

/* ───────────── opening sequences ───────────── */

/** The API sends at most this many sequences, each seen in at least MIN_SEEN rounds. */
const MAX_SEQUENCES = 20;
const MIN_SEEN = 5;
/** With fewer rounds than this, the share of rounds won is little more than chance. */
const FEW = 20;

function Openings({ rows, side }: { rows: S["OpeningPattern"][]; side?: Side }) {
  const agents = useAgents();
  const which = side ? ` on ${sideName(side).toLowerCase()}` : "";
  return (
    <Panel
      title="Recurring opening utility"
      description={`The first two abilities the whole team uses after the buy phase and before a plant. ${
        rows.length === MAX_SEQUENCES ? `The ${MAX_SEQUENCES} most frequent sequences${which}, each in ${MIN_SEEN} or more rounds.` : `Every sequence${which} that came up in ${MIN_SEEN} or more rounds.`
      }`}
      info="Observation: how often an opening comes up and how those rounds went. Whether the opening is the reason for the result is a hypothesis to check on video."
      action={<EvidenceBadge kind="observation" />}
      bodyClassName="pt-2"
    >
      {rows.length ? (
        <DataTable
          dense
          caption="Recurring opening utility"
          rows={rows}
          rowKey={(r) => `${r.side}:${r.sequence}`}
          defaultSort="rounds"
          columns={[
            {
              key: "side",
              header: "Side",
              sort: (r) => r.side,
              cell: (r) => (
                <span className="inline-flex items-center gap-1.5">
                  <SideDot side={r.side} />
                  {sideName(r.side)}
                </span>
              ),
            },
            {
              key: "seq",
              header: "First two abilities",
              cell: (r) => (
                <span className="inline-flex items-center gap-1.5">
                  {r.sequence.split(" > ").map((step, i) => {
                    const [agent, ability] = step.split(":");
                    return (
                      <span key={i} className="inline-flex items-center gap-1.5">
                        {i > 0 && <span className="text-muted-foreground">then</span>}
                        <span>
                          {prettyId(ability)} <span className="text-[11px] text-muted-foreground">{agents.name(agent)}</span>
                        </span>
                      </span>
                    );
                  })}
                </span>
              ),
            },
            { key: "rounds", header: "Rounds", align: "right", sort: (r) => r.rounds, cell: (r) => num(r.rounds) },
            { key: "share", header: "Share of rounds on that side", align: "right", sort: (r) => r.share_of_side_rounds, cell: (r) => pct(r.share_of_side_rounds, 1) },
            {
              key: "wr",
              header: "Rounds won",
              align: "right",
              sort: (r) => r.win_rate,
              cell: (r) => (
                <>
                  {r.rounds < FEW && <span className="mr-2 text-[11px] text-warn">few rounds</span>}
                  {pct(r.win_rate)} <span className="text-[11px] text-muted-foreground">of {num(r.rounds)}</span>
                </>
              ),
            },
            {
              key: "fk",
              header: "First kill at",
              align: "right",
              sort: (r) => r.median_first_kill_ms,
              cell: (r) => (r.median_first_kill_ms === null ? DASH : `${Math.round(r.median_first_kill_ms / 1000)}s`),
              info: "Median time after the buy phase of the first kill in these rounds, by either team.",
            },
          ]}
        />
      ) : (
        <EmptyState title="No opening came up often enough">
          No pair of first abilities was used in {MIN_SEEN} or more rounds{which}. Widen the filters at the top of the page.
        </EmptyState>
      )}
    </Panel>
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

  return (
    <Panel
      title="Where utility is used from"
      description="Where the player stood, with a short line in the direction of the view. GRID does not log where the smoke, flash or trap landed."
      info={`Positions come from GRID's extra ability file and are estimated between two logged positions of the player. In most VCT Americas 2025 matches GRID logged a position only about once per second, so those points are approximate. “Precise positions only” leaves them out. ${ZONE_NOTE}`}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {scope.map ? (
          // The map filter of the whole page decides here too, so that the two cannot disagree.
          <span className="inline-flex h-8 items-center rounded-lg px-2.5 text-xs text-muted-foreground ring-1 ring-border">
            <span className="mr-1 font-medium text-foreground">{mapName(scope.map)}</span> (chosen at the top)
          </span>
        ) : (
          <Select value={map ?? ""} onValueChange={(v) => setParams({ map_name: v })}>
            <SelectTrigger size="sm" className="h-8 w-32 text-xs" aria-label="Map of the position plot">
              <SelectValue placeholder="Map" />
            </SelectTrigger>
            <SelectContent>
              {(maps ?? []).map((m) => (
                <SelectItem key={m.map} value={m.map}>
                  {mapName(m.map)} <span className="text-muted-foreground">· {m.games}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Select value={ability ?? ALL} onValueChange={(v) => setParams({ ability: v === ALL ? null : v })}>
          <SelectTrigger size="sm" className="h-8 min-w-0 flex-1 text-xs sm:w-56 sm:flex-none" aria-label="Ability">
            <SelectValue placeholder="All abilities" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All abilities</SelectItem>
            {abilities.map((a) => (
              <SelectItem key={a.ability} value={a.ability}>
                {prettyId(a.ability)} <span className="text-muted-foreground">· {a.agent_name ?? agents.name(a.agent_id)}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Segmented
          label="Phase of the round"
          value={phase ?? ALL}
          onChange={(v) => setParams({ phase: v === ALL ? null : v })}
          options={[[ALL, "All phases"], ...phases.map((p): [string, string] => [p.key, p.label])]}
          className="max-w-full flex-wrap"
        />
        <Segmented
          label="Display"
          value={mode}
          onChange={setMode}
          options={[
            ["points", "Points"],
            ["density", "Density"],
          ]}
        />
        <div className="flex items-center gap-2 pl-1">
          <Switch id={switchId} checked={precise} onCheckedChange={(v) => setParams({ precise: v || null })} />
          <Label htmlFor={switchId} className="text-xs text-muted-foreground">
            Precise positions only
          </Label>
        </div>
      </div>

      {maps && !map ? (
        <EmptyState title="No maps with the current filters" />
      ) : (
        <QueryView
          query={q}
          loading={<LoadingBlock rows={10} />}
          isEmpty={(d) => d.count === 0}
          empty={
            <EmptyState title={map ? `No uses with a position on ${mapName(map)} for this selection` : "No uses with a position"}>
              Choose another map, all abilities or all phases{precise ? ", or switch off “Precise positions only”" : ""}.
            </EmptyState>
          }
        >
          {(d) => <PositionPlot d={d} mode={mode} side={choice.side} />}
        </QueryView>
      )}
    </Panel>
  );
}

function PositionPlot({ d, mode, side }: { d: S["UtilityPositions"]; mode: "points" | "density"; side?: Side }) {
  const agents = useAgents();
  const [hovered, setHovered] = useState<string | null>(null);
  const [marked, setMarked] = useState<string | null>(null);
  // A marked zone can leave the list when the filters change. Then the plot must not keep it.
  const zone = d.zones.find((z) => z.zone === (hovered ?? marked))?.zone ?? null;
  const geometry = useApi<S["MapGeometryOut"]>(`/maps/${encodeURIComponent(d.map)}/geometry`, undefined, { staleTime: 60 * 60_000 });
  const g = geometry.data?.map === d.map ? geometry.data : null;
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
            <div>
              <div className="font-medium">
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
            </div>
          ),
        };
      }),
    [d.points, agents],
  );
  const columns: Column<S["ZoneCasts"]>[] = [
    {
      key: "zone",
      header: "Zone",
      sort: (r) => r.zone,
      cell: (r) => (
        <button
          type="button"
          aria-pressed={r.zone === marked}
          onClick={() => setMarked(r.zone === marked ? null : r.zone)}
          onFocus={() => setHovered(r.zone)}
          onBlur={() => setHovered(null)}
          className={cn("font-medium underline-offset-2 hover:text-primary hover:underline", r.zone === marked && "text-primary underline")}
        >
          {r.zone}
        </button>
      ),
    },
    {
      key: "casts",
      header: "Uses",
      align: "right",
      sort: (r) => r.casts,
      cell: (r) => (
        <>
          {num(r.casts)} <span className="inline-block w-12 text-[11px] text-muted-foreground">({pct(r.share, 1)})</span>
        </>
      ),
      info: "Number of uses in the zone, and their share of all uses with a position.",
    },
  ];
  if (!side) columns.push({ key: "atk", header: "On attack, % of uses", align: "right", sort: (r) => r.attack / r.casts, cell: (r) => pct(r.attack / r.casts) });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div>
        {g || geometry.error ? (
          <MapPlot
            ariaLabel={`${mapName(d.map)} from above, with the positions of ${num(d.count)} ability uses`}
            points={points}
            mode={mode}
            showLines={mode === "points"}
            densityColor={side ? SIDE[side] : SERIES[0]}
            bounds={g?.bounds}
            floor={g?.floor}
            sites={(g?.sites ?? []).map((s) => ({ label: s.site, x: s.centroid_x, y: s.centroid_y }))}
            callouts={g?.callouts}
            highlightZone={zone}
          />
        ) : (
          <LoadingBlock rows={10} />
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          {mode === "points" ? (
            <>
              <LegendItem color={SIDE.attacker} label="Attack" />
              <LegendItem color={SIDE.defender} label="Defense" />
            </>
          ) : (
            <LegendItem color={side ? SIDE[side] : SERIES[0]} label="Brighter cell: more uses" />
          )}
          <span className="tabular">
            Shown: {num(d.count)} of {plural(d.total, "use")} with a position{d.count < d.total && " (random sample)"}
          </span>
          {(d.low_rate_share ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1 text-warn">
              <Info className="size-3 shrink-0" aria-hidden /> {pct(d.low_rate_share)} of them are approximate
            </span>
          )}
          {g?.floor && <span>Floor shape drawn from logged positions, not game art.</span>}
        </div>
      </div>
      <div>
        <h3 className="text-xs font-medium">Uses by zone</h3>
        <p className="mt-0.5 mb-2 text-[11px] text-muted-foreground">
          {d.zones.length === MAX_ZONES && `The ${MAX_ZONES} zones with the most uses. `}
          {d.zones.length > 0 && "Point at a zone to see it on the map, click its name to keep it marked."}
        </p>
        {d.zones.length ? (
          <DataTable
            dense
            maxHeight={560}
            caption={`Ability uses by zone on ${mapName(d.map)}`}
            rows={d.zones}
            rowKey={(r) => r.zone}
            defaultSort="casts"
            onRowHover={(r) => setHovered(r?.zone ?? null)}
            highlight={(r) => r.zone === zone}
            columns={columns}
          />
        ) : (
          <EmptyState title="No zone names for this map" />
        )}
      </div>
    </div>
  );
}
