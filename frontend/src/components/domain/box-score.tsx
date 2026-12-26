"use client";

import { DataTable } from "@/components/kit/data-table";
import { RateMeter } from "@/components/kit/bar-list";
import { Rate } from "@/components/kit/figure";
import type { S } from "@/lib/api";
import { DASH, num } from "@/lib/format";
import { cn } from "@/lib/utils";
import { NameCell, TeamLink } from "./links";

type Box = S["BoxScore"];

/** What one player did on one map, or on several of them. */
export type BoxLine = Pick<Box, "player_id" | "name" | "team_id" | "rounds" | "kills" | "deaths" | "assists" | "adr" | "kast" | "first_kills" | "first_deaths" | "hs_kill_pct" | "multikill_rounds" | "operator_rounds"> & { agents: string[] };

export const boxLines = (game: S["GameDetail"]): BoxLine[] => game.players.map((p) => ({ ...p, agents: p.agent_name ? [p.agent_name] : [] }));

/** The same lines over several maps. Rates are weighted with what they count: rounds, or kills. */
export function sumBoxes(games: S["GameDetail"][]): BoxLine[] {
  const players = new Map<string, Box[]>();
  for (const g of games) for (const p of g.players) players.set(p.player_id, [...(players.get(p.player_id) ?? []), p]);
  return [...players.values()].map((boxes) => {
    const sum = (of: (b: Box) => number) => boxes.reduce((n, b) => n + of(b), 0);
    const mean = (rate: (b: Box) => number | null, weight: (b: Box) => number) => {
      const known = boxes.filter((b) => rate(b) !== null && weight(b) > 0);
      const all = known.reduce((n, b) => n + weight(b), 0);
      return all ? known.reduce((n, b) => n + rate(b)! * weight(b), 0) / all : null;
    };
    return {
      player_id: boxes[0].player_id,
      name: boxes[0].name,
      team_id: boxes[0].team_id,
      agents: [...new Set(boxes.flatMap((b) => b.agent_name ?? []))],
      rounds: sum((b) => b.rounds),
      kills: sum((b) => b.kills),
      deaths: sum((b) => b.deaths),
      assists: sum((b) => b.assists),
      adr: mean((b) => b.adr, (b) => b.rounds),
      kast: mean((b) => b.kast, (b) => b.rounds),
      first_kills: sum((b) => b.first_kills),
      first_deaths: sum((b) => b.first_deaths),
      hs_kill_pct: mean((b) => b.hs_kill_pct, (b) => b.kills),
      multikill_rounds: sum((b) => b.multikill_rounds),
      operator_rounds: sum((b) => b.operator_rounds),
    };
  });
}

type Team = { id: string | null; name: string };

/** The players of both teams, one table under the other with the same columns. The number is the place by damage among all of them. */
export function BoxScores({ lines, left, right, on }: { lines: BoxLine[]; left: Team; right: Team; /** Where: "on Haven", "in this match". */ on: string }) {
  const places = new Map([...lines].sort((a, b) => (b.adr ?? 0) - (a.adr ?? 0)).map((p, i) => [p.player_id, i + 1]));
  const most = Math.max(1, ...lines.map((p) => p.adr ?? 0));
  return (
    <div className="flex flex-col gap-9">
      {[left, right].map((t, i) => (
        <div key={t.id ?? i} className="break-inside-avoid">
          <h3 className={cn("on-color mb-2 flex h-9 items-center px-3.5 text-ink", i ? "bg-them" : "bg-us")}>
            <TeamLink id={t.id} name={t.name} className="type-wide text-base font-bold text-ink" />
          </h3>
          <TeamBox rows={lines.filter((p) => p.team_id === t.id)} caption={`Players of ${t.name} ${on}`} places={places} most={most} color={i ? "var(--them)" : "var(--us)"} />
        </div>
      ))}
    </div>
  );
}

const figure = "type-figure text-[1.375rem]";
const count = cn("block", figure);

function Share({ rate, n }: { rate: number | null; n: number }) {
  return (
    <span className="flex items-baseline justify-end gap-1 leading-none">
      <Rate value={rate} digits={0} className={figure} />
      <span className="min-w-9 text-left text-xs leading-none text-muted-foreground">of {num(n)}</span>
    </span>
  );
}

function TeamBox({ rows, caption, places, most, color }: { rows: BoxLine[]; caption: string; places: Map<string, number>; most: number; color: string }) {
  return (
    <DataTable
      caption={caption}
      rows={rows}
      rowKey={(r) => r.player_id}
      defaultSort="adr"
      columns={[
        {
          key: "name",
          header: "Player",
          className: "h-13 w-[19%]",
          sort: (r) => r.name.toLowerCase(),
          cell: (r) => <NameCell href={`/players/${encodeURIComponent(r.player_id)}`} name={r.name} sub={r.agents.join(", ") || DASH} rank={places.get(r.player_id)} />,
        },
        { key: "k", header: "Kills", align: "right", className: "w-[6.5%]", sort: (r) => r.kills, cell: (r) => <b className={count}>{num(r.kills)}</b> },
        { key: "d", header: "Deaths", align: "right", className: "w-[7%]", sort: (r) => r.deaths, cell: (r) => <b className={count}>{num(r.deaths)}</b> },
        { key: "a", header: "Assists", align: "right", className: "w-[7%]", sort: (r) => r.assists, cell: (r) => <b className={count}>{num(r.assists)}</b> },
        {
          key: "adr",
          header: "ADR",
          align: "right",
          className: "w-[17%]",
          info: "Average damage per round.",
          sort: (r) => r.adr,
          cell: (r) => (
            <span className="flex items-center justify-end gap-3">
              <RateMeter value={(r.adr ?? 0) / most} color={color} className="w-[clamp(3rem,8vw,8.5rem)] bg-transparent phone:hidden" />
              <b className={cn(figure, "min-w-12")}>{num(r.adr, 1)}</b>
            </span>
          ),
        },
        {
          key: "kast",
          header: "KAST",
          align: "right",
          className: "w-[9.5%]",
          sort: (r) => r.kast,
          info: "Share of rounds with a kill, an assist, a survival, or a death that a teammate traded within 5 seconds. The small number counts the rounds.",
          cell: (r) => <Share rate={r.kast} n={r.rounds} />,
        },
        { key: "fk", header: "FK–FD", align: "right", className: "w-[7.5%]", sort: (r) => r.first_kills - r.first_deaths, info: "First kills and first deaths of a round.", cell: (r) => <b className={count}>{`${r.first_kills}–${r.first_deaths}`}</b> },
        {
          key: "hs",
          header: "Final headshots",
          align: "right",
          className: "w-[10.5%]",
          sort: (r) => r.hs_kill_pct,
          info: "Share of kills whose final hit was a headshot. The small number counts the kills. The HS% of the game client is another figure: it counts every bullet that hits.",
          cell: (r) => <Share rate={r.hs_kill_pct} n={r.kills} />,
        },
        { key: "mk", header: "3+ kills", align: "right", className: "w-[7%]", sort: (r) => r.multikill_rounds, info: "Rounds in which the player got three or more kills.", cell: (r) => num(r.multikill_rounds) },
        { key: "op", header: "Operator", align: "right", className: "w-[9%]", sort: (r) => r.operator_rounds, info: "Rounds in which the player had an Operator at the end of the buy phase.", cell: (r) => num(r.operator_rounds) },
      ]}
    />
  );
}
