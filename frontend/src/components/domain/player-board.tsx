"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { Board, Choice, CHOICE_FITS, ChoiceLink } from "@/components/kit/board";
import type { S } from "@/lib/api";
import { date, num } from "@/lib/format";
import { useApi, useOurs } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { circuitName } from "@/lib/teams";
import { cn } from "@/lib/utils";
import { ScopedLink } from "./links";
import { PlayerPicker } from "./player-picker";
import { BoardActions, fact, type Action } from "./team-board";

type Profile = S["PlayerProfile"];

/** Who the page is about, as far as it is known before the numbers are here. */
export type Person = { id: string; name: string; teamId?: string | null; teamName?: string | null };

const profileHref = (id: string) => `/players/${encodeURIComponent(id)}`;

/** The player's team and its current five: from one to the next without the list. */
export function PlayerChoices({ player, href = profileHref }: { player: Person; href?: (id: string) => string }) {
  const { withScope } = useScope();
  const router = useRouter();
  // Who plays now does not depend on the map or the event, so the choices stay the same with every filter.
  const roster = useApi<S["TeamProfile"]>(player.teamId ? `/teams/${encodeURIComponent(player.teamId)}` : null).data;
  const five = roster?.team.id === player.teamId ? roster?.roster.filter((r) => r.recent_maps > 0).sort((a, b) => b.recent_maps - a.recent_maps).slice(0, 5) : undefined;
  const mates = (five ?? []).map((r) => ({ id: r.player_id, name: r.name }));
  const shown = mates.some((p) => p.id === player.id) ? mates : [{ id: player.id, name: player.name }, ...mates];
  return (
    <div className="flex min-w-0 items-center">
      {player.teamId && (
        <ChoiceLink href={`/teams/${encodeURIComponent(player.teamId)}`} className={cn(CHOICE_FITS, "phone:hidden")}>
          {player.teamName}
        </ChoiceLink>
      )}
      <div role="group" aria-label="Player" className="flex min-w-0 items-center">
        {shown.map((p, i) => (
          <ChoiceLink key={p.id} href={href(p.id)} active={p.id === player.id} className={cn("phone:hidden", p.id !== player.id && [CHOICE_FITS, i > 2 && "max-[1159px]:hidden", i > 3 && "max-[1279px]:hidden"])}>
            {p.name}
          </ChoiceLink>
        ))}
        <PlayerPicker
          value={player.id}
          teamId={player.teamId ?? undefined}
          onChange={(id) => router.push(withScope(href(id)))}
          trigger={
            <Choice aria-label="Another player">
              <Search className="size-4" strokeWidth={2.4} aria-hidden />
              <span className="wide:hidden">Change</span>
            </Choice>
          }
        />
      </div>
    </div>
  );
}

/** What to do with this player next. The first one is the main button. */
export function playerActions(id: string, operatorRounds = 0): Action[] {
  const q = encodeURIComponent(id);
  return [
    { href: `/assistant?player=${q}`, label: "AI tendency report" },
    ...(operatorRounds > 0 ? [{ href: `/operator/${q}`, label: "Operator profile" }] : []),
    // The player only: a team filter would drop the rounds for earlier teams.
    { href: `/utility?player=${q}`, label: "Utility" },
  ];
}

/** "VCT Duelists": the players that this one is compared with. */
export const peersName = (d: Profile) => (d.main_role ? `${d.baseline_circuit === "all" ? "All" : circuitName(d.baseline_circuit)} ${d.main_role}s` : "Average");

/** One player against everybody else on the same role. The name stands at once, the numbers follow. */
export function PlayerBoard({ player, d }: { player: Person; d: Profile | undefined }) {
  const isOurs = useOurs().has(player.teamId ?? "");
  const t = d && d.totals.rounds > 0 ? d.totals : undefined;
  // Both figures count only maps on the main role. Without enough of them there is nothing to compare with.
  const adr = d?.tendencies.find((x) => x.metric === "adr");
  return (
    <Board
      size="versus"
      label={d ? `${player.name} against the average of ${peersName(d)}` : player.name || "Player profile"}
      seam={t && "Damage per round"}
      left={{
        tone: isOurs ? "us" : "them",
        name: player.name,
        figure: t && num(adr?.value ?? t.adr, 1),
        slim: t && `${num(t.kd, 2)} K/D`,
        top: <PlayerChoices player={player} />,
        facts: d && t && (
          <>
            <span>
              <b>{d.main_role}</b>
              {player.teamId && (
                <span className="wide:hidden">
                  {d.main_role && ", "}
                  <ScopedLink href={`/teams/${encodeURIComponent(player.teamId)}`}>{player.teamName}</ScopedLink>
                </span>
              )}
            </span>
            {fact("rounds", num(t.rounds), "rounds")}
            {fact("maps", `${t.maps_won}–${t.maps - t.maps_won}`, "maps")}
            <span className="phone:hidden">
              {date(d.player.first_seen)} to {date(d.player.last_seen)}
            </span>
          </>
        ),
      }}
      right={{
        tone: "average",
        name: d ? peersName(d) : "",
        figure: adr && num(adr.peer_value, 1),
        slim: "Average",
        facts: d && t && (adr ? <span>Average<span className="phone:hidden"> of everyone on this role with the same filters</span></span> : <span>Too few rounds to compare</span>),
        children: <BoardActions actions={playerActions(player.id, d?.totals.operator_rounds)} />,
      }}
    />
  );
}
