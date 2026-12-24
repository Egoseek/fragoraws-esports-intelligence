"use client";

import { AlertTriangle, Bomb, Clock, Crosshair, ShieldCheck, Skull } from "lucide-react";
import { useMemo, useState } from "react";
import { LegendItem } from "@/components/charts/chart-frame";
import { MapPlot, type PlotPoint } from "@/components/charts/map-plot";
import { MapLink, PlayerLink, ScopedLink, TeamLink } from "@/components/domain/links";
import { Pill, SideDot } from "@/components/kit/badges";
import { DataTable } from "@/components/kit/data-table";
import { PageHeader } from "@/components/kit/page-header";
import { Panel } from "@/components/kit/panel";
import { LoadingBlock, QueryView } from "@/components/kit/states";
import type { S } from "@/lib/api";
import { useAgents } from "@/lib/agents";
import { siteShort, ZONE_NOTE } from "@/lib/sites";
import { buyType, date, duration, mapName, num, pct, prettyId, seconds, side, winType } from "@/lib/format";
import { SERIES } from "@/lib/palette";
import { useApi } from "@/lib/queries";
import { cn } from "@/lib/utils";

export function GameView({ id }: { id: string }) {
  const q = useApi<S["GameDetail"]>(`/games/${encodeURIComponent(id)}`);
  return (
    <QueryView query={q} loading={<LoadingBlock rows={12} />}>
      {(d) => <Game d={d} />}
    </QueryView>
  );
}

const WIN_ICON: Record<string, typeof Skull> = { opponentEliminated: Skull, bombDefused: ShieldCheck, bombExploded: Bomb, timeExpired: Clock };

function Game({ d }: { d: S["GameDetail"] }) {
  const agents = useAgents();
  const [A, B] = d.teams;
  const color = (teamId: string | null | undefined) => (teamId === A?.team_id ? SERIES[0] : teamId === B?.team_id ? SERIES[1] : "#5b6878");
  const names = useMemo(() => new Map(d.players.map((p) => [p.player_id, p.name])), [d.players]);
  const [round, setRound] = useState<number | null>(null);
  const [killSide, setKillSide] = useState<"all" | "attacker" | "defender">("all");
  const sel = d.rounds.find((r) => r.round_number === round) ?? null;
  const roundKills = d.kills.filter((k) => k.round_number === round).sort((a, b) => (a.t_ms ?? 0) - (b.t_ms ?? 0));

  const killPoints = (ks: S["KillOut"][]): PlotPoint[] =>
    ks
      .filter((k) => k.killer_x !== null && k.killer_y !== null)
      .map((k) => ({
        x: k.killer_x as number,
        y: k.killer_y as number,
        x2: k.victim_x,
        y2: k.victim_y,
        color: color(k.killer_team_id),
        r: k.is_first_kill ? 5.5 : 4,
        tip: (
          <div>
            <div className="font-medium">
              {names.get(k.killer_id) ?? k.killer_id} → {names.get(k.victim_id) ?? k.victim_id}
            </div>
            <div className="text-muted-foreground">
              Round {k.round_number} · {seconds(k.t_ms)} · {prettyId(k.weapon)}
              {k.killer_zone && <> · from {k.killer_zone}</>}
              {k.victim_zone && k.victim_zone !== k.killer_zone && <> → {k.victim_zone}</>}
              {k.is_first_kill && " · first kill"}
              {k.is_trade && " · trade"}
            </div>
          </div>
        ),
      }));

  const sites = d.sites.map((s) => ({ label: s.site, x: s.centroid_x, y: s.centroid_y }));
  const siteSource = d.sites.every((s) => s.label_source === "callout") && d.sites.length ? "callout" : "positional";
  const callouts = d.callouts;
  const half = 12;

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
            {date(d.scheduled_start)} · patch {d.patch ?? "?"} · {d.rounds_played} rounds · {duration(d.duration_s)} ·{" "}
            <ScopedLink href={`/matches/${d.series_id}`} className="text-primary hover:underline">
              series overview
            </ScopedLink>
          </>
        }
      />
      {!d.valid && (
        <div className="flex items-center gap-2 rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn ring-1 ring-warn/30">
          <AlertTriangle className="size-4" /> GRID marked this game invalid; it is excluded from aggregate statistics.
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {d.teams.map((t, i) => (
          <div key={t.team_id} className="fade-in rounded-xl bg-card p-4 ring-1 ring-border">
            <div className="flex items-center gap-2">
              <span className="inline-block size-2.5 rounded-[3px]" style={{ background: SERIES[i] }} aria-hidden />
              <TeamLink id={t.team_id} name={t.name} className="text-sm" />
              {t.won && <Pill className="text-good">winner</Pill>}
              <span className="tabular ml-auto text-2xl font-semibold">{t.score}</span>
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-6">
              <Stat label="Start" value={side(t.starting_side)} />
              <Stat label="Attack" value={`${t.atk_rounds_won}/${t.atk_rounds_played}`} />
              <Stat label="Defense" value={`${t.def_rounds_won}/${t.def_rounds_played}`} />
              <Stat label="Pistols" value={`${t.pistols_won}/${t.pistols_played}`} />
              <Stat label="First kills" value={String(t.first_kills)} />
              <Stat label="FB → win" value={pct(d.summary.first_blood_conversion[t.team_id] ?? null)} />
            </dl>
            <div className="mt-3 flex flex-wrap gap-1">
              {t.composition.map((a) => (
                <Pill key={a}>{agents.name(a)}</Pill>
              ))}
            </div>
          </div>
        ))}
      </div>

      <Panel
        title="Round timeline"
        description="Winner, win condition, buys and first blood per round. Click a round for its kill feed."
        action={
          <div className="flex gap-3 text-[11px] text-muted-foreground">
            {d.teams.map((t, i) => (
              <LegendItem key={t.team_id} color={SERIES[i]} label={t.name} />
            ))}
          </div>
        }
      >
        <div className="scrollbar-thin overflow-x-auto pb-1">
          <div className="inline-grid gap-y-1" style={{ gridTemplateColumns: `5.5rem repeat(${d.rounds.length}, minmax(2rem, 1fr))` }}>
            <RowLabel>Round</RowLabel>
            {d.rounds.map((r) => (
              <div key={r.round_number} className={cn("tabular text-center text-[10px] text-muted-foreground", r.round_number === half + 1 && "border-l border-border")}>
                {r.round_number}
              </div>
            ))}
            <RowLabel>Winner</RowLabel>
            {d.rounds.map((r) => {
              const Icon = WIN_ICON[r.win_type ?? ""] ?? Skull;
              const active = round === r.round_number;
              return (
                <button
                  key={r.round_number}
                  type="button"
                  onClick={() => setRound(active ? null : r.round_number)}
                  aria-pressed={active}
                  aria-label={`Round ${r.round_number}: ${winType(r.win_type)} by ${r.winner_team_id === A?.team_id ? A?.name : B?.name}`}
                  title={`Round ${r.round_number} · ${winType(r.win_type)}${r.site ? ` · site ${r.site}` : ""}`}
                  className={cn(
                    "mx-px grid h-8 place-items-center rounded-[4px] text-white/90 ring-offset-2 ring-offset-card transition hover:brightness-125",
                    active && "ring-2 ring-foreground",
                    r.round_number === half + 1 && "ml-1",
                  )}
                  style={{ background: color(r.winner_team_id) }}
                >
                  <Icon className="size-3.5" aria-hidden />
                </button>
              );
            })}
            {d.teams.map((t, i) => (
              <BuyRow key={t.team_id} label={`${t.name} buy`} rounds={d.rounds} teamId={t.team_id} color={SERIES[i]} half={half} />
            ))}
            <RowLabel>First blood</RowLabel>
            {d.rounds.map((r) => (
              <div key={r.round_number} className={cn("grid place-items-center", r.round_number === half + 1 && "border-l border-border")}>
                {r.first_kill_team_id && <span className="size-2 rounded-full" style={{ background: color(r.first_kill_team_id) }} title={`First kill at ${seconds(r.first_kill_ms)}`} />}
              </div>
            ))}
            <RowLabel>Plant</RowLabel>
            {d.rounds.map((r) => (
              <div key={r.round_number} className={cn("text-center text-[10px] text-muted-foreground", r.round_number === half + 1 && "border-l border-border")}>
                {r.planted ? (r.site ?? "•") : ""}
              </div>
            ))}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-muted-foreground">
          {Object.entries(WIN_ICON).map(([k, Icon]) => (
            <span key={k} className="inline-flex items-center gap-1">
              <Icon className="size-3" /> {winType(k)}
            </span>
          ))}
          <span>Buy: P pistol · E eco · S semi-eco · B semi-buy · F full buy (loadout at end of buy phase)</span>
          <span>Plant row: {siteShort(siteSource)}</span>
        </div>
      </Panel>

      {sel && (
        <div className="grid gap-4 xl:grid-cols-5">
          <Panel
            className="xl:col-span-2"
            title={`Round ${sel.round_number}`}
            description={`${winType(sel.win_type)} · won by ${sel.winner_team_id === A?.team_id ? A?.name : B?.name}`}
          >
            <dl className="mb-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Attack buy</dt>
              <dd className="text-right">
                {buyType(sel.atk_buy)} ({num(sel.atk_loadout)})
              </dd>
              <dt className="text-muted-foreground">Defense buy</dt>
              <dd className="text-right">
                {buyType(sel.def_buy)} ({num(sel.def_loadout)})
              </dd>
              <dt className="text-muted-foreground">First kill</dt>
              <dd className="text-right">{seconds(sel.first_kill_ms)} after round start</dd>
              <dt className="text-muted-foreground">Spike</dt>
              <dd className="text-right">{sel.planted ? `planted at ${seconds(sel.plant_ms)}${sel.site ? `, site ${sel.site}` : ""}` : "not planted"}</dd>
            </dl>
            <ol className="flex flex-col gap-1">
              {roundKills.map((k) => (
                <li key={k.id} className="flex items-center gap-2 rounded-md bg-muted/40 px-2 py-1.5 text-xs">
                  <span className="tabular w-10 text-muted-foreground">{seconds(k.t_ms)}</span>
                  <span className="size-2 shrink-0 rounded-full" style={{ background: color(k.killer_team_id) }} aria-hidden />
                  <span className="truncate font-medium">{names.get(k.killer_id) ?? k.killer_id}</span>
                  <Crosshair className="size-3 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate text-muted-foreground">{names.get(k.victim_id) ?? k.victim_id}</span>
                  <span className="ml-auto shrink-0 text-[10.5px] text-muted-foreground">
                    {prettyId(k.weapon)}
                    {k.is_first_kill && " · FK"}
                    {k.is_trade && " · trade"}
                    {k.after_plant && " · post-plant"}
                    {k.victim_zone && ` · ${k.victim_zone}`}
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
          <Panel className="xl:col-span-3" title="Kill positions this round" description="Dot = killer position, line = to victim. Dashed circles = site centres." info={ZONE_NOTE}>
            <MapPlot ariaLabel={`Kill positions in round ${sel.round_number}`} points={killPoints(roundKills)} bounds={boundsOf(d)} sites={sites} callouts={callouts} showLines />
          </Panel>
        </div>
      )}

      {d.teams.map((t, i) => (
        <Panel
          key={t.team_id}
          title={
            <span className="inline-flex items-center gap-2">
              <span className="inline-block size-2.5 rounded-[3px]" style={{ background: SERIES[i] }} aria-hidden />
              {t.name} box score
            </span>
          }
          bodyClassName="pt-2"
        >
          <DataTable
            dense
            rows={d.players.filter((p) => p.team_id === t.team_id)}
            rowKey={(r) => r.player_id}
            defaultSort="adr"
            columns={[
              { key: "name", header: "Player", sort: (r) => r.name.toLowerCase(), cell: (r) => <PlayerLink id={r.player_id} name={r.name} /> },
              { key: "agent", header: "Agent", sort: (r) => r.agent_name, cell: (r) => <span className="text-muted-foreground">{r.agent_name ?? "–"}</span> },
              { key: "k", header: "K", align: "right", sort: (r) => r.kills, cell: (r) => r.kills },
              { key: "d", header: "D", align: "right", sort: (r) => r.deaths, cell: (r) => r.deaths },
              { key: "a", header: "A", align: "right", sort: (r) => r.assists, cell: (r) => r.assists },
              { key: "adr", header: "ADR", align: "right", sort: (r) => r.adr, cell: (r) => num(r.adr, 1) },
              { key: "kast", header: "KAST", align: "right", sort: (r) => r.kast, cell: (r) => pct(r.kast) },
              { key: "fk", header: "FK–FD", align: "right", sort: (r) => r.first_kills - r.first_deaths, cell: (r) => `${r.first_kills}–${r.first_deaths}` },
              { key: "hs", header: "HS (final)", align: "right", sort: (r) => r.hs_kill_pct, cell: (r) => pct(r.hs_kill_pct) },
              { key: "mk", header: "Multi-kill rds", align: "right", sort: (r) => r.multikill_rounds, cell: (r) => r.multikill_rounds },
              { key: "op", header: "Op rds", align: "right", sort: (r) => r.operator_rounds, cell: (r) => r.operator_rounds },
            ]}
          />
        </Panel>
      ))}

      <Panel
        title="All kills on this map"
        description={`${d.kills.length} kills · killer positions coloured by team${d.low_rate_positions ? " · positions sampled ~1 Hz (approximate)" : ""}`}
        action={
          <div className="flex rounded-md p-0.5 ring-1 ring-border" role="radiogroup" aria-label="Killer side">
            {(["all", "attacker", "defender"] as const).map((s) => (
              <button
                key={s}
                role="radio"
                aria-checked={killSide === s}
                onClick={() => setKillSide(s)}
                className={cn("inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground", killSide === s && "bg-muted text-foreground")}
              >
                {s !== "all" && <SideDot side={s} />}
                {s === "all" ? "Both sides" : `${side(s)} kills`}
              </button>
            ))}
          </div>
        }
      >
        <div className="mx-auto max-w-3xl">
          <MapPlot
            ariaLabel={`All kill positions on ${mapName(d.map)}`}
            points={killPoints(d.kills.filter((k) => killSide === "all" || k.killer_side === killSide))}
            bounds={boundsOf(d)}
            sites={sites}
            callouts={callouts}
          />
          <p className="mt-2 text-[11px] text-muted-foreground">Top-down plot of GRID world coordinates; not aligned to the in-game minimap art. Larger dots = first kills.</p>
        </div>
      </Panel>
    </div>
  );
}

function boundsOf(d: S["GameDetail"]) {
  return { min_x: d.map_min_x, min_y: d.map_min_y, max_x: d.map_max_x, max_y: d.map_max_y };
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10.5px] text-muted-foreground uppercase">{label}</dt>
      <dd className="tabular font-medium">{value}</dd>
    </div>
  );
}

function RowLabel({ children }: { children: string }) {
  return <div className="sticky left-0 z-10 truncate bg-card pr-2 text-[10.5px] leading-8 text-muted-foreground">{children}</div>;
}

const BUY_CODE: Record<string, string> = { pistol: "P", eco: "E", "semi-eco": "S", "semi-buy": "B", "full-buy": "F" };

function BuyRow({ label, rounds, teamId, color, half }: { label: string; rounds: S["RoundOut"][]; teamId: string; color: string; half: number }) {
  return (
    <>
      <RowLabel>{label}</RowLabel>
      {rounds.map((r) => {
        const isAtk = r.attacker_team_id === teamId;
        const buy = isAtk ? r.atk_buy : r.def_buy;
        const loadout = isAtk ? r.atk_loadout : r.def_loadout;
        const strong = buy === "full-buy";
        return (
          <div
            key={r.round_number}
            title={`${buyType(buy)} · ${num(loadout)} credits · ${isAtk ? "attack" : "defense"}`}
            className={cn("mx-px grid h-6 place-items-center rounded-[4px] text-[10px] font-semibold", r.round_number === half + 1 && "ml-1")}
            style={{ background: strong ? `${color}33` : "transparent", boxShadow: `inset 0 0 0 1px ${color}55`, color: "#cbd5e1" }}
          >
            {BUY_CODE[buy ?? ""] ?? "?"}
          </div>
        );
      })}
    </>
  );
}
