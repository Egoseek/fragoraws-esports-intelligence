"use client";

import { Bomb, Clock, Flag, ShieldCheck, Skull, type LucideIcon } from "lucide-react";
import { useRef, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { ChartFrame, LegendItem, MiniTable } from "@/components/charts/chart-frame";
import { InfoTip } from "@/components/kit/info-tip";
import type { S } from "@/lib/api";
import { buyType, DASH, num, seconds, winType } from "@/lib/format";
import { buyOf, describeRound, leadsOf, partsOf, wins, type Pair } from "@/lib/rounds";
import { siteNote } from "@/lib/sites";
import { tip } from "@/lib/tip";
import { cn } from "@/lib/utils";

type Game = S["GameDetail"];
type Round = S["RoundOut"];

const WIN_ICON: Record<string, LucideIcon> = { opponentEliminated: Skull, bombDefused: ShieldCheck, bombExploded: Bomb, timeExpired: Clock };
const winIcon = (type: string | null) => WIN_ICON[type ?? ""] ?? Flag;

/** From this loadout on, a team has a full buy. */
const FULL_BUY = 20_000;
export const BUY_NOTE =
  "Buys come from the team's loadout at the end of the buy phase: eco below 5,000 credits, semi-eco below 10,000, semi-buy below 20,000, full buy from 20,000. The first round of the map and the first one after the sides change are pistol rounds.";

const css = (vars: Record<string, string | number>) => vars as CSSProperties;

/** How far the bars go up and down. Both sides always get a little room, so that the zero line is never the edge. */
export const reachOf = (leads: number[]): [number, number] => [Math.max(1, ...leads), Math.max(1, ...leads.map((x) => -x))];

/** One round of the lead: up while the left team is in front, down while the other one is. */
function LeadBar({ lead, reach, label }: { lead: number; reach: [number, number]; label?: boolean }) {
  const all = reach[0] + reach[1];
  return (
    <span className="lead-bar" style={css({ "--zero": `${(reach[0] / all) * 100}%`, "--size": `${(Math.abs(lead) / all) * 100}%` })}>
      {lead !== 0 && (
        <i className={lead > 0 ? "bg-us" : "bg-them"} data-down={lead < 0 || undefined}>
          {label && <b className="type-figure">+{Math.abs(lead)}</b>}
        </i>
      )}
    </span>
  );
}

/** The course of one map as a small picture. Several of them with the same `reach` can be compared. */
export function LeadBars({ rounds, left, reach, label, longest }: { rounds: Round[]; left: string; reach: [number, number]; /** The whole course in words. */ label: string; /** The number of rounds of the longest map next to it. */ longest: number }) {
  const leads = leadsOf(rounds, left);
  let i = 0;
  return (
    <span className="lead-bars" role="img" aria-label={label} style={css({ "--longest": longest })}>
      {partsOf(rounds).map((part) => (
        <span key={part[0].round_number} style={css({ "--n": part.length })}>
          {part.map((r) => (
            <LeadBar key={r.round_number} lead={leads[i++]} reach={reach} />
          ))}
        </span>
      ))}
    </span>
  );
}

/** The arrow keys go from round to round, like in every group of which one is chosen. */
function moveOn(e: KeyboardEvent, box: RefObject<HTMLElement | null>, rounds: Round[], selected: number | undefined, onPick: (round: number) => void) {
  const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
  const next = step && rounds[rounds.findIndex((r) => r.round_number === selected) + step];
  if (!next) return;
  e.preventDefault();
  onPick(next.round_number);
  box.current?.querySelector<HTMLElement>(`[data-round="${next.round_number}"]`)?.focus();
}

/** All rounds in one line, in the color of the winner: the way from round to round while one of them is open. */
export function RoundStrip({ game, teams, selected, onPick, className }: { game: Game; teams: Pair; selected: number; onPick: (round: number) => void; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <div ref={box} role="radiogroup" aria-label="Open round" onKeyDown={(e) => moveOn(e, box, game.rounds, selected, onPick)} className={cn("flex flex-wrap gap-x-3 gap-y-1", className)}>
      {partsOf(game.rounds).map((part) => (
        <div key={part[0].round_number} className="grid grid-cols-[repeat(var(--n),minmax(0,1fr))] gap-[3px] wide:max-w-[calc(var(--n)*4.5rem)] wide:basis-0 phone:basis-full phone:grid-cols-12" style={css({ "--n": part.length, flexGrow: part.length })}>
          {part.map((r) => {
            const on = r.round_number === selected;
            const side = teams.findIndex((t) => t.team_id === r.winner_team_id);
            return (
              <button
                key={r.round_number}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`Round ${r.round_number}, ${side < 0 ? "no winner logged" : `won by ${teams[side].name}`}`}
                tabIndex={on ? 0 : -1}
                data-round={r.round_number}
                onClick={() => onPick(r.round_number)}
                className={cn("type-figure relative grid h-8.5 place-items-center text-base", on ? "bg-foreground text-ink" : ["bg-us-dim hover:bg-us hover:text-ink", "bg-them-dim hover:bg-them hover:text-ink"][side] ?? "bg-accent")}
              >
                {r.round_number}
                {on && <i className={cn("absolute inset-x-0 bottom-0 h-1.5", ["bg-us", "bg-them"][side] ?? "bg-faint")} aria-hidden />}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/**
 * A whole map as one chart, every round a column: the lead, what both teams bought, who won and how, the first kill
 * and the plant. A column is a button that opens its round. Phones put the halves on top of each other.
 */
export function RoundSheet({ game, teams, selected, onPick }: { game: Game; teams: Pair; selected: number | undefined; onPick: (round: number) => void }) {
  const [left, right] = teams;
  const { rounds } = game;
  const leads = leadsOf(rounds, left.team_id);
  const reach = reachOf(leads);
  // The first round with the largest lead of each team carries its number.
  const peaks = [leads.indexOf(Math.max(1, ...leads)), leads.indexOf(Math.min(-1, ...leads))];
  const most = Math.max(FULL_BUY, ...rounds.flatMap((r) => [r.atk_loadout ?? 0, r.def_loadout ?? 0]));
  const parts = partsOf(rounds);
  const index = new Map(rounds.map((r, i) => [r.round_number, i]));
  const score = (i: number): [number, number] => {
    const [a, b] = [left, right].map((t) => wins(rounds.slice(0, i + 1), t.team_id));
    return [a, b];
  };

  const box = useRef<HTMLDivElement>(null);

  const siteless = rounds.some((r) => r.planted && !r.site);
  const siteSource = game.sites.length && game.sites.every((s) => s.label_source === "callout") ? "callout" : "positional";
  const endings = Object.keys(WIN_ICON).filter((type) => rounds.some((r) => r.win_type === type));
  const names: [string, ReactNode][] = [
    ["lead", "Lead in rounds"],
    ["up", `${left.name}: loadout`],
    ["block", "Round and winner"],
    ["down", `${right.name}: loadout`],
    ["end", "How it ended"],
    ["first", "First kill"],
    ["plant", "Planted on"],
  ];

  const chart = (
    <>
      <div ref={box} className="sheet" role="radiogroup" aria-label="Round" onKeyDown={(e) => moveOn(e, box, rounds, selected, onPick)} style={css({ "--columns": parts.map((p) => `minmax(9rem, ${p.length}fr)`).join(" "), "--full": `${(FULL_BUY / most) * 100}%` })}>
        <div className="sheet-names" aria-hidden>
          {names.map(([row, text]) => (
            <span key={row} data-row={row}>
              {text}
            </span>
          ))}
        </div>
        {parts.map((part, p) => (
          <div key={part[0].round_number} className="sheet-part">
            <p className="sheet-head">
              <span>{p < 2 ? `${left.name} on ${part[0].attacker_team_id === left.team_id ? "attack" : "defense"}` : "Overtime"}</span>
              <b className="type-figure">
                {wins(part, left.team_id)}–{wins(part, right.team_id)}
              </b>
            </p>
            <div className="sheet-rounds" style={css({ "--n": part.length, "--n-phone": Math.max(part.length, 12) })}>
              <div className="sheet-caps" aria-hidden>
                <span data-row="lead">Lead in rounds</span>
                <span data-row="up" className="flex min-w-0 gap-x-1 whitespace-nowrap">
                  Loadout: <span className="min-w-0 truncate">{left.name}</span> up, <span className="min-w-0 truncate">{right.name}</span> down
                </span>
                <span data-row="end">How it ended</span>
                <span data-row="first">First kill</span>
                <span data-row="plant">Planted on</span>
              </div>
              {part.map((r) => {
                const i = index.get(r.round_number)!;
                const words = describeRound(r, teams, score(i));
                const [a, b] = teams.map((t) => ({ won: r.winner_team_id === t.team_id, size: `${((buyOf(r, t.team_id).loadout ?? 0) / most) * 100}%` }));
                const Icon = winIcon(r.win_type);
                const on = r.round_number === selected;
                return (
                  <button
                    key={r.round_number}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={words}
                    tabIndex={on ? 0 : -1}
                    data-round={r.round_number}
                    onClick={() => onPick(r.round_number)}
                    className="sheet-round"
                    {...tip(words)}
                  >
                    <span data-row="lead">
                      <LeadBar lead={leads[i]} reach={reach} label={peaks.includes(i)} />
                    </span>
                    <span data-row="up">
                      <i className={a.won ? "bg-us" : "bg-us-dim"} style={{ height: a.size }} />
                    </span>
                    <span data-row="block" className={cn("type-figure", a.won ? "bg-us text-ink" : b.won ? "bg-them text-ink" : "bg-accent")}>
                      {r.round_number}
                    </span>
                    <span data-row="down">
                      <i className={b.won ? "bg-them" : "bg-them-dim"} style={{ height: b.size }} />
                    </span>
                    <span data-row="end">
                      <Icon className="size-4.5" aria-hidden />
                    </span>
                    <span data-row="first">{r.first_kill_team_id && <i className={r.first_kill_team_id === left.team_id ? "bg-us" : "bg-them"} />}</span>
                    <span data-row="plant" className="type-figure">
                      {r.planted && (r.site ?? "•")}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
        {endings.map((type) => {
          const Icon = winIcon(type);
          return (
            <span key={type} className="inline-flex items-center gap-1.5">
              <Icon className="size-4 text-foreground" aria-hidden /> {winType(type)}
            </span>
          );
        })}
        <span className="inline-flex items-center gap-2">
          <i className="w-5 border-t-2 border-dashed border-faint" aria-hidden /> Full buy, from {num(FULL_BUY)} credits
        </span>
        {siteless && <span>• planted, site not logged</span>}
        <span className="inline-flex items-center gap-1">
          Site names <InfoTip label="How the sites are named">{siteNote(siteSource)}</InfoTip>
        </span>
      </div>
    </>
  );

  const table = (
    <MiniTable
      head={["Round", "Score", "Winner", "How it ended", `${left.name}: buy`, `${right.name}: buy`, "First kill", "Planted on"]}
      rows={rounds.map((r, i) => {
        const team = (id: string | null) => teams.find((t) => t.team_id === id)?.name ?? DASH;
        const buy = (t: Pair[number]) => {
          const b = buyOf(r, t.team_id);
          return `${buyType(b.buy)}, ${num(b.loadout)}`;
        };
        return [r.round_number, score(i).join("–"), team(r.winner_team_id), winType(r.win_type), buy(left), buy(right), r.first_kill_team_id ? `${team(r.first_kill_team_id)}, ${seconds(r.first_kill_ms)}` : DASH, r.planted ? (r.site ?? "Not logged") : DASH];
      })}
    />
  );

  return (
    <ChartFrame
      chart={chart}
      table={table}
      legend={
        <span className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <LegendItem color="var(--us)" label={left.name} />
          <LegendItem color="var(--them)" label={right.name} />
          <span>Bright loadout: won the round</span>
        </span>
      }
    />
  );
}
