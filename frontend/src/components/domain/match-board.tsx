"use client";

import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Board, ChoiceLink } from "@/components/kit/board";
import type { S } from "@/lib/api";
import { DASH, mapName } from "@/lib/format";
import type { Contestant } from "@/lib/match";
import { cn } from "@/lib/utils";
import { ScopedLink } from "./links";

export type MapTab = { id: string; map: string; left: number | null; right: number | null };

const matchHref = (id: string) => `/matches/${encodeURIComponent(id)}`;
export const gameHref = (id: string, round?: number) => `/games/${encodeURIComponent(id)}${round ? `?round=${round}` : ""}`;

/** The maps of a match for its tabs. `turned` when the second team of the match stands on the left. */
export const mapTabs = (maps: S["SeriesMap"][], turned: boolean): MapTab[] =>
  maps.map((g) => ({ id: g.game_id, map: g.map, left: turned ? g.team2_score : g.team1_score, right: turned ? g.team1_score : g.team2_score }));

const Score = ({ m, className }: { m: MapTab; className?: string }) => (
  <span className={cn("tabular font-medium", className)}>
    {m.left ?? DASH}–{m.right ?? DASH}
  </span>
);

/**
 * A match and each of its maps open with the same board: the two teams, the score, and the way from map to map.
 * `current` is the open map; without it, the board shows the whole match.
 */
export function MatchBoard({
  label,
  left,
  right,
  series,
  tabs,
  current,
  seam,
  facts,
  slim,
}: {
  label: string;
  left: Contestant;
  right: Contestant;
  series: string;
  tabs: MapTab[];
  current?: string;
  /** What the score counts: the name of the map, or "Best of 3". */
  seam: ReactNode;
  facts: [ReactNode, ReactNode];
  slim: [ReactNode, ReactNode];
}) {
  // Five maps with their scores need more room than a laptop has.
  const roomy = tabs.length > 3 ? "max-[1399px]:hidden" : "max-[1199px]:hidden";
  return (
    <Board
      size="duel"
      label={label}
      title={label}
      seam={seam}
      left={{
        tone: "us",
        name: left.name,
        href: left.id ? `/teams/${encodeURIComponent(left.id)}` : undefined,
        figure: left.score,
        facts: facts[0],
        slim: slim[0],
        top: (
          <ChoiceLink href={current ? matchHref(series) : "/matches"}>
            <ChevronLeft className="-ml-1 size-4" strokeWidth={2.6} aria-hidden />
            {current ? "Whole match" : "All matches"}
          </ChoiceLink>
        ),
      }}
      right={{
        tone: "them",
        name: right.name,
        href: right.id ? `/teams/${encodeURIComponent(right.id)}` : undefined,
        figure: right.score,
        facts: facts[1],
        slim: slim[1],
        top: tabs.length > 0 && (
          <nav aria-label="Maps of this match" className="flex phone:hidden">
            {tabs.map((m) => (
              <ChoiceLink key={m.id} href={gameHref(m.id)} active={m.id === current}>
                {mapName(m.map)} <Score m={m} className={roomy} />
              </ChoiceLink>
            ))}
          </nav>
        ),
      }}
    />
  );
}

/** The maps of the match on a phone, where the board has no room for them. */
export function PhoneMapTabs({ tabs, current }: { tabs: MapTab[]; current?: string }) {
  if (tabs.length < 2) return null;
  return (
    <nav aria-label="Maps of this match" className="no-print no-scrollbar -mx-(--m) mt-4 flex gap-[3px] overflow-x-auto px-(--m) wide:hidden">
      {tabs.map((m) => (
        <ScopedLink key={m.id} href={gameHref(m.id)} aria-current={m.id === current ? "true" : undefined} className={cn("flex h-13 min-w-24 flex-1 flex-col justify-center px-3", m.id === current ? "bg-foreground text-ink" : "bg-card")}>
          <span className="text-sm leading-tight font-semibold">{mapName(m.map)}</span>
          <Score m={m} className="text-xs" />
        </ScopedLink>
      ))}
    </nav>
  );
}
