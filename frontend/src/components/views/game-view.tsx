"use client";

import { Bomb, Clock, Crosshair, ShieldCheck, Skull } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { LegendItem } from "@/components/charts/chart-frame";
import { MapPlot, type Floor, type PlotPoint } from "@/components/charts/map-plot";
import { MapLink, PlayerLink, ScopedLink, TeamLink } from "@/components/domain/links";
import { DataNote, REPLAY_NOTE } from "@/components/domain/match-row";
import { Pill } from "@/components/kit/badges";
import { DataTable } from "@/components/kit/data-table";
import { InfoTip } from "@/components/kit/info-tip";
import { PageHeader } from "@/components/kit/page-header";
import { Panel } from "@/components/kit/panel";
import { Segmented } from "@/components/kit/segmented";
import { LoadingBlock, QueryView } from "@/components/kit/states";
import { useAgents } from "@/lib/agents";
import type { S } from "@/lib/api";
import { buyType, DASH, date, duration, mapName, num, pct, plural, prettyId, seconds, side, winType } from "@/lib/format";
import { usePageTitle } from "@/lib/page-title";
import { slot } from "@/lib/palette";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { siteNote, ZONE_NOTE } from "@/lib/sites";
import { cn } from "@/lib/utils";

type Detail = S["GameDetail"];
type Team = S["GameTeamOut"];
type Round = S["RoundOut"];
type Kill = S["KillOut"];
type KillSide = "all" | "attacker" | "defender";

/** Everything both map plots share. */
type Plot = { d: Detail; names: Map<string, string>; floor: Floor };

const WIN_ICON: Record<string, typeof Skull> = { opponentEliminated: Skull, bombDefused: ShieldCheck, bombExploded: Bomb, timeExpired: Clock };
const BUY_CODE: Record<string, string> = { pistol: "P", eco: "E", "semi-eco": "S", "semi-buy": "B", "full-buy": "F" };
const BUY_NOTE =
  "Buys come from the team's loadout at the end of the buy phase: eco below 5,000 credits, semi-eco below 10,000, semi-buy below 20,000, full buy from 20,000. The first round of the map and the first one after the sides change are pistol rounds.";

/** Colors follow the order of the two teams on the page. */
const teamColor = (d: Detail, id: string | null) => slot(d.teams.findIndex((t) => t.team_id === id));
const teamName = (d: Detail, id: string | null) => d.teams.find((t) => t.team_id === id)?.name ?? "unknown team";

export function GameView({ id }: { id: string }) {
  const q = useApi<Detail>(`/games/${encodeURIComponent(id)}`);
  return (
    <QueryView query={q} loading={<LoadingBlock rows={12} />}>
      {(d) => <Game d={d} />}
    </QueryView>
  );
}

function Game({ d }: { d: Detail }) {
  const { searchParams, setParams } = useScope();
  const [A, B] = d.teams;
  usePageTitle(`${A?.name ?? "?"} vs ${B?.name ?? "?"}, ${mapName(d.map)}`);
  const names = useMemo(() => new Map(d.players.map((p) => [p.player_id, p.name])), [d.players]);
  const geometry = useApi<S["MapGeometryOut"]>(`/maps/${encodeURIComponent(d.map)}/geometry`);
  const floor = geometry.data?.map === d.map ? geometry.data.floor : null;

  // The round lives in the address, so that other pages can link to it. Any other number selects nothing.
  const asked = Number(searchParams.get("round"));
  const round = d.rounds.find((r) => r.round_number === asked);
  const number = round?.round_number;
  const active = useRef<HTMLButtonElement>(null);
  const picked = useRef(false);
  useEffect(() => {
    // A link should end at its round. After a click the reader is already there.
    if (number !== undefined && !picked.current) active.current?.scrollIntoView({ block: "start", inline: "center" });
    picked.current = false;
  }, [number]);
  const pick = (n: number) => {
    picked.current = true;
    setParams({ round: n === number ? null : n });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow={`${d.event}${d.stage ? ` · ${d.stage}` : ""} · Map ${d.game_number}`}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <TeamLink id={A?.team_id} name={A?.name} className={cn(!A?.won && "text-muted-foreground")} />
            <span className="tabular rounded-lg bg-muted px-3 py-0.5 text-xl">
              {A?.score} – {B?.score}
            </span>
            <TeamLink id={B?.team_id} name={B?.name} className={cn(!B?.won && "text-muted-foreground")} />
            <span className="text-base font-normal text-muted-foreground">on</span>
            <MapLink map={d.map} className="text-xl" />
          </span>
        }
        description={
          <>
            {[date(d.scheduled_start), d.patch && `patch ${d.patch}`, plural(d.rounds.length, "round"), d.duration_s && `${duration(d.duration_s)} min`].filter(Boolean).join(" · ")} ·{" "}
            <ScopedLink href={`/matches/${d.series_id}`} className="text-primary hover:underline">
              all maps of this match
            </ScopedLink>
          </>
        }
      />
      {!d.valid && <DataNote warn>GRID marks this map as invalid. The statistics on other pages leave it out, unless &quot;Invalid games&quot; is switched on in the filters there.</DataNote>}
      {d.replay_counted && <DataNote>{REPLAY_NOTE}</DataNote>}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
        {d.teams.map((t) => (
          <TeamCard key={t.team_id} d={d} t={t} />
        ))}
      </div>
      <Timeline d={d} selected={number} onPick={pick} activeRef={active} />
      {round && <RoundDetail d={d} names={names} floor={floor} r={round} />}
      {d.teams.map((t) => (
        <BoxScore key={t.team_id} d={d} t={t} />
      ))}
      <KillMap d={d} names={names} floor={floor} />
    </div>
  );
}

/** The team's color in front of its name. */
function WithSquare({ d, t, children }: { d: Detail; t: Team; children: ReactNode }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span className="inline-block size-2.5 shrink-0 rounded-[3px]" style={{ background: teamColor(d, t.team_id) }} aria-hidden />
      {children}
    </span>
  );
}

/* ───────────── the two teams ───────────── */

function TeamCard({ d, t }: { d: Detail; t: Team }) {
  const agents = useAgents();
  const withKill = d.rounds.filter((r) => r.first_kill_team_id);
  const firstKills = withKill.filter((r) => r.first_kill_team_id === t.team_id);
  const wonAfter = firstKills.filter((r) => r.winner_team_id === t.team_id);
  return (
    <section className="fade-in rounded-xl bg-card p-4 ring-1 ring-border" aria-label={t.name}>
      <div className="flex items-center gap-2">
        <WithSquare d={d} t={t}>
          <TeamLink id={t.team_id} name={t.name} className="truncate text-sm" />
        </WithSquare>
        {t.won && <Pill className="text-good">winner</Pill>}
        <span className="tabular ml-auto text-2xl font-semibold">{t.score}</span>
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2.5">
        <Fact label="Started on">{side(t.starting_side)}</Fact>
        <Fact label="Attack won">{`${t.atk_rounds_won} of ${t.atk_rounds_played}`}</Fact>
        <Fact label="Defense won">{`${t.def_rounds_won} of ${t.def_rounds_played}`}</Fact>
        <Fact label="Pistols won">{`${t.pistols_won} of ${t.pistols_played}`}</Fact>
        <Fact label="First kills">{`${firstKills.length} of ${withKill.length}`}</Fact>
        <Fact label="Won after first kill">{`${wonAfter.length} of ${firstKills.length}`}</Fact>
      </dl>
      <div className="mt-3 flex flex-wrap gap-1">
        {t.composition.map((a) => (
          <Pill key={a}>{agents.name(a)}</Pill>
        ))}
      </div>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="tabular text-[13px] font-medium">{children}</dd>
    </div>
  );
}

/* ───────────── round by round ───────────── */

/** What a team bought in a round, and on which side. */
function buyOf(r: Round, teamId: string) {
  const attacks = r.attacker_team_id === teamId;
  return { attacks, buy: attacks ? r.atk_buy : r.def_buy, loadout: attacks ? r.atk_loadout : r.def_loadout };
}

function describeRound(d: Detail, r: Round): string {
  const buys = d.teams.map((t) => {
    const { attacks, buy } = buyOf(r, t.team_id);
    return `${t.name}: ${buyType(buy).toLowerCase()} on ${attacks ? "attack" : "defense"}`;
  });
  const parts = [
    `Round ${r.round_number} won by ${teamName(d, r.winner_team_id)}: ${winType(r.win_type).toLowerCase()}`,
    r.first_kill_team_id && `First kill: ${teamName(d, r.first_kill_team_id)}`,
    r.planted && (r.site ? `Planted on ${r.site}` : "Planted"),
    ...buys,
  ];
  return parts.filter(Boolean).join(". ");
}

function Timeline({ d, selected, onPick, activeRef }: { d: Detail; selected: number | undefined; onPick: (round: number) => void; activeRef: RefObject<HTMLButtonElement | null> }) {
  const { rounds } = d;
  // Only the first change is half-time. In overtime the sides change after every round.
  const half = rounds.findIndex((r) => r.attacker_team_id !== rounds[0].attacker_team_id);
  const siteless = rounds.some((r) => r.planted && !r.site);
  const siteSource = d.sites.length && d.sites.every((s) => s.label_source === "callout") ? "callout" : "positional";
  return (
    <Panel
      title="Round timeline"
      description="Who won each round and how, what both teams bought, who got the first kill and where the spike was planted. Pick a round to see its kills."
      info={BUY_NOTE}
      action={
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          {d.teams.map((t) => (
            <LegendItem key={t.team_id} color={teamColor(d, t.team_id)} label={t.name} />
          ))}
        </div>
      }
    >
      <div className="relative scrollbar-thin overflow-x-auto pb-1 [--label:5.5rem] sm:[--label:9rem]">
        <div role="group" aria-label="Rounds" className="relative grid min-w-max items-center gap-y-1" style={{ gridTemplateColumns: `var(--label) repeat(${rounds.length}, minmax(2rem, 1fr))` }}>
          <RowLabel>Round</RowLabel>
          {rounds.map((r) => (
            <div key={r.round_number} aria-hidden className="tabular text-center text-[11px] text-muted-foreground">
              {r.round_number}
            </div>
          ))}
          <RowLabel>Winner</RowLabel>
          {rounds.map((r) => {
            const Icon = WIN_ICON[r.win_type ?? ""] ?? Skull;
            const active = selected === r.round_number;
            const text = describeRound(d, r);
            return (
              <button
                key={r.round_number}
                ref={active ? activeRef : undefined}
                type="button"
                onClick={() => onPick(r.round_number)}
                aria-pressed={active}
                aria-label={text}
                title={text}
                className={cn(
                  "mx-0.5 grid h-8 scroll-mt-44 place-items-center rounded-[4px] text-white/90 ring-offset-2 ring-offset-card transition hover:brightness-125",
                  active && "ring-2 ring-foreground",
                )}
                style={{ background: teamColor(d, r.winner_team_id) }}
              >
                <Icon className="size-3.5" aria-hidden />
              </button>
            );
          })}
          {d.teams.map((t) => (
            <BuyRow key={t.team_id} rounds={rounds} t={t} color={teamColor(d, t.team_id)} />
          ))}
          <RowLabel>First kill</RowLabel>
          {rounds.map((r) => (
            <div key={r.round_number} aria-hidden className="grid h-5 place-items-center">
              {r.first_kill_team_id && <span className="size-2 rounded-full" style={{ background: teamColor(d, r.first_kill_team_id) }} title={`${teamName(d, r.first_kill_team_id)} after ${seconds(r.first_kill_ms)}`} />}
            </div>
          ))}
          <RowLabel>Planted on</RowLabel>
          {rounds.map((r) => (
            <div key={r.round_number} aria-hidden className="text-center text-[11px] text-muted-foreground">
              {r.planted && (r.site ?? "•")}
            </div>
          ))}
          {half > 0 && <div aria-hidden className="absolute inset-y-0 left-0 w-0.5 -translate-x-1/2 rounded-full bg-foreground/50" style={{ gridColumnStart: half + 2 }} />}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground">
        {Object.entries(WIN_ICON).map(([k, Icon]) => (
          <span key={k} className="inline-flex items-center gap-1">
            <Icon className="size-3" aria-hidden /> {winType(k)}
          </span>
        ))}
        <span>P pistol · E eco · S semi-eco · B semi-buy · F full buy</span>
        {half > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-0.5 rounded-full bg-foreground/50" aria-hidden /> Sides change
          </span>
        )}
        {siteless && <span>• planted, site not logged</span>}
        <span className="inline-flex items-center gap-1">
          Site names <InfoTip label="How the sites are named">{siteNote(siteSource)}</InfoTip>
        </span>
      </div>
    </Panel>
  );
}

/** Covers the rounds that scroll underneath. Every round button names all of its values, so the rows are hidden from screen readers. */
function RowLabel({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden className="sticky left-0 z-10 content-center self-stretch truncate bg-card pr-2 text-[11px] leading-7 text-muted-foreground">
      {children}
    </div>
  );
}

function BuyRow({ rounds, t, color }: { rounds: Round[]; t: Team; color: string }) {
  return (
    <>
      <RowLabel>
        <span title={`What ${t.name} bought`}>{t.name} buy</span>
      </RowLabel>
      {rounds.map((r) => {
        const { attacks, buy, loadout } = buyOf(r, t.team_id);
        return (
          <div
            key={r.round_number}
            aria-hidden
            title={`${buyType(buy)}, ${num(loadout)} credits, on ${attacks ? "attack" : "defense"}`}
            className="mx-0.5 grid h-6 place-items-center rounded-[4px] text-[11px] font-semibold text-foreground/85"
            style={{ background: buy === "full-buy" ? `${color}33` : undefined, boxShadow: `inset 0 0 0 1px ${color}55` }}
          >
            {BUY_CODE[buy ?? ""] ?? "?"}
          </div>
        );
      })}
    </>
  );
}

function RoundDetail({ r, ...plot }: Plot & { r: Round }) {
  const { d, names } = plot;
  const kills = d.kills.filter((k) => k.round_number === r.round_number).sort((a, b) => (a.t_ms ?? 0) - (b.t_ms ?? 0));
  const planted = `Planted${r.site ? ` on ${r.site}` : ""}${r.plant_ms === null ? "" : ` after ${seconds(r.plant_ms)}`}${r.site ? "" : " (player and place not logged)"}`;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-5">
      <Panel className="xl:col-span-2" title={`Round ${r.round_number}: ${teamName(d, r.winner_team_id)} won`} description={winType(r.win_type)}>
        <dl className="mb-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs [&>dd]:text-right [&>dt]:text-muted-foreground">
          <dt>Attack: {teamName(d, r.attacker_team_id)}</dt>
          <dd className="tabular">
            {buyType(r.atk_buy)}, {num(r.atk_loadout)} credits
          </dd>
          <dt>Defense: {teamName(d, r.defender_team_id)}</dt>
          <dd className="tabular">
            {buyType(r.def_buy)}, {num(r.def_loadout)} credits
          </dd>
          <dt>First kill</dt>
          <dd className="tabular">{r.first_kill_team_id ? `${teamName(d, r.first_kill_team_id)} after ${seconds(r.first_kill_ms)}` : "None logged"}</dd>
          <dt>Spike</dt>
          <dd className="tabular">{r.planted ? planted : "Not planted"}</dd>
        </dl>
        {kills.length ? (
          <ol className="flex flex-col gap-1">
            {kills.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md bg-muted/40 px-2 py-1.5 text-xs">
                <span className="tabular w-10 text-muted-foreground">{seconds(k.t_ms)}</span>
                <span className="size-2 shrink-0 rounded-full" style={{ background: teamColor(d, k.killer_team_id) }} aria-hidden />
                <span className="font-medium">
                  <span className="sr-only">{teamName(d, k.killer_team_id)}: </span>
                  {names.get(k.killer_id) ?? k.killer_id}
                </span>
                <Crosshair className="size-3 shrink-0 text-muted-foreground" role="img" aria-label="killed" />
                <span className="text-muted-foreground">{names.get(k.victim_id) ?? k.victim_id}</span>
                <span className="ml-auto text-[11px] text-muted-foreground">{killNotes(k).join(" · ")}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-xs text-muted-foreground">No kill is logged for this round.</p>
        )}
      </Panel>
      <Panel className="xl:col-span-3" title="Kills of this round" description="Each dot is where the killer stood, with a line to the victim. Dashed circles are bomb sites." info={ZONE_NOTE}>
        <KillPlot {...plot} kills={kills} lines ariaLabel={`Map of the kills in round ${r.round_number}`} />
      </Panel>
    </div>
  );
}

function killNotes(k: Kill): string[] {
  return [k.weapon && prettyId(k.weapon), k.is_first_kill && "first kill", k.is_trade && "trade", k.after_plant && "after the plant", k.victim_zone && `at ${k.victim_zone}`].filter((x): x is string => !!x);
}

/* ───────────── players ───────────── */

function Share({ rate, n }: { rate: number | null; n: number }) {
  return (
    <>
      {pct(rate)} <span className="inline-block min-w-8 text-left text-[11px] text-muted-foreground">of {n}</span>
    </>
  );
}

function BoxScore({ d, t }: { d: Detail; t: Team }) {
  return (
    <Panel
      title={
        <WithSquare d={d} t={t}>
          {t.name}: players
        </WithSquare>
      }
      bodyClassName="pt-2"
    >
      <DataTable
        dense
        caption={`Players of ${t.name} on this map`}
        rows={d.players.filter((p) => p.team_id === t.team_id)}
        rowKey={(r) => r.player_id}
        defaultSort="adr"
        columns={[
          { key: "name", header: "Player", sort: (r) => r.name.toLowerCase(), cell: (r) => <PlayerLink id={r.player_id} name={r.name} /> },
          { key: "agent", header: "Agent", sort: (r) => r.agent_name, cell: (r) => <span className="text-muted-foreground">{r.agent_name ?? DASH}</span> },
          { key: "k", header: "K", align: "right", sort: (r) => r.kills, cell: (r) => r.kills },
          { key: "d", header: "D", align: "right", sort: (r) => r.deaths, cell: (r) => r.deaths },
          { key: "a", header: "A", align: "right", sort: (r) => r.assists, cell: (r) => r.assists },
          { key: "adr", header: "ADR", align: "right", sort: (r) => r.adr, cell: (r) => num(r.adr, 1), info: "Average damage per round." },
          {
            key: "kast",
            header: "KAST",
            align: "right",
            sort: (r) => r.kast,
            cell: (r) => <Share rate={r.kast} n={r.rounds} />,
            info: "Share of rounds with a kill, an assist, a survival, or a death that a teammate traded within 5 seconds. The small number counts the rounds.",
          },
          { key: "fk", header: "FK–FD", align: "right", sort: (r) => r.first_kills - r.first_deaths, cell: (r) => `${r.first_kills}–${r.first_deaths}`, info: "First kills and first deaths of a round." },
          {
            key: "hs",
            header: "HS (final)",
            align: "right",
            sort: (r) => r.hs_kill_pct,
            cell: (r) => <Share rate={r.hs_kill_pct} n={r.kills} />,
            info: "Share of kills whose final hit was a headshot. The small number counts the kills. The HS% of the game client is another figure: it counts every bullet that hits.",
          },
          { key: "mk", header: "3+ kills", align: "right", sort: (r) => r.multikill_rounds, cell: (r) => r.multikill_rounds, info: "Rounds in which the player got three or more kills." },
          { key: "op", header: "Operator rounds", align: "right", sort: (r) => r.operator_rounds, cell: (r) => r.operator_rounds, info: "Rounds in which the player had an Operator at the end of the buy phase." },
        ]}
      />
    </Panel>
  );
}

/* ───────────── kill maps ───────────── */

function KillMap(plot: Plot) {
  const { d, floor } = plot;
  const [killSide, setKillSide] = useState<KillSide>("all");
  const kills = d.kills.filter((k) => killSide === "all" || k.killer_side === killSide);
  const notes = [
    floor && "Floor shape drawn from logged positions, not game art.",
    d.low_rate_positions && "Positions in this match were logged only about once per second, so the dots are approximate.",
  ].filter(Boolean);
  return (
    <Panel
      title="All kills on this map"
      description="Each dot is where the killer stood, in the color of the killer's team."
      info={ZONE_NOTE}
      action={
        <Segmented
          label="Kills by side"
          value={killSide}
          onChange={setKillSide}
          options={[
            ["all", "Both sides"],
            ["attacker", "On attack"],
            ["defender", "On defense"],
          ]}
        />
      }
    >
      <div className="mx-auto max-w-3xl">
        <KillPlot {...plot} kills={kills} ariaLabel={`Map of the kills on ${mapName(d.map)}`} />
        {notes.length > 0 && <p className="mt-1 text-[11px] text-pretty text-muted-foreground">{notes.join(" ")}</p>}
      </div>
    </Panel>
  );
}

function KillPlot({ d, names, floor, kills, lines, ariaLabel }: Plot & { kills: Kill[]; lines?: boolean; ariaLabel: string }) {
  return (
    <>
      <MapPlot
        ariaLabel={ariaLabel}
        points={kills.flatMap((k) => killPoint(d, names, k))}
        bounds={{ min_x: d.map_min_x, min_y: d.map_min_y, max_x: d.map_max_x, max_y: d.map_max_y }}
        floor={floor}
        sites={d.sites.map((s) => ({ label: s.site, x: s.centroid_x, y: s.centroid_y }))}
        callouts={d.callouts}
        showLines={lines}
      />
      <div className="tabular mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        {d.teams.map((t) => (
          <LegendItem key={t.team_id} color={teamColor(d, t.team_id)} label={`${plural(kills.filter((k) => k.killer_team_id === t.team_id).length, "kill")} by ${t.name}`} />
        ))}
        <span>Larger dot: first kill of the round</span>
      </div>
    </>
  );
}

function killPoint(d: Detail, names: Map<string, string>, k: Kill): PlotPoint[] {
  if (k.killer_x === null || k.killer_y === null) return [];
  const tip = (
    <>
      <div className="font-medium">
        {names.get(k.killer_id) ?? k.killer_id} → {names.get(k.victim_id) ?? k.victim_id}
      </div>
      <div className="tabular text-muted-foreground">
        {[`Round ${k.round_number}`, seconds(k.t_ms), k.killer_zone && `from ${k.killer_zone}`, ...killNotes(k)].filter(Boolean).join(" · ")}
      </div>
    </>
  );
  return [{ x: k.killer_x, y: k.killer_y, x2: k.victim_x, y2: k.victim_y, color: teamColor(d, k.killer_team_id), r: k.is_first_kill ? 5.5 : 4, tip }];
}
