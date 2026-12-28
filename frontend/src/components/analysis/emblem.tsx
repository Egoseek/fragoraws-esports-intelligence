"use client";

import { ChevronsUpDown } from "lucide-react";
import { createContext, use, type ReactNode } from "react";
import { TeamPicker } from "@/components/domain/team-picker";
import type { Who } from "@/lib/analysis/data";
import type { LookName } from "@/lib/analysis/look";
import { monogram } from "@/lib/monogram";

/** How the light next to the emblems looks. */
export const LookContext = createContext<LookName>("strong");

/** The strong look has a second tip, like an arrow. */
const PLATES: Record<LookName, string> = { strong: "M0 0H104L132 50L104 100H0Z M112 0H124L152 50L124 100H112L140 50Z", calm: "M0 0H120L152 50L120 100H0Z" };

/**
 * An emblem at one end of the band: a plate that points at its middle, with a mark on it (letters or an icon, in a
 * <span>), and a name below it. `tone` is the color of a team, "none" for what belongs to nobody, "open" for the empty
 * plate of a team that is not chosen yet, and "report" for the empty plate that a report fills.
 */
export function Emblem({ side, tone = side, mark, name, note }: { side: Who; tone?: Who | "none" | "open" | "report"; mark: ReactNode; name: ReactNode; note: ReactNode }) {
  const plate = PLATES[use(LookContext)];
  return (
    <div className="emblem" data-side={side} data-tone={tone}>
      <div className="emblem-plate" data-part={side}>
        <svg viewBox="0 0 152 100" preserveAspectRatio="none" className="emblem-shape" aria-hidden>
          <path d={plate} vectorEffect="non-scaling-stroke" />
        </svg>
        {tone === "report" && (
          <svg viewBox="0 0 152 100" preserveAspectRatio="none" className="emblem-shape emblem-filled" aria-hidden>
            <path d={plate} />
          </svg>
        )}
        {mark}
      </div>
      <div className="emblem-name">
        {name}
        <p className="truncate text-xs leading-tight text-muted-foreground">{note}</p>
      </div>
    </div>
  );
}

/** The short form of a team's name. It is drawn by this app and not an official logo. */
export function Monogram({ name, waiting = false }: { name: string | undefined; /** The team is not known yet. */ waiting?: boolean }) {
  const letters = name ? monogram(name) : waiting ? "" : "?";
  return (
    <span data-letters={letters.length} aria-hidden>
      {letters}
    </span>
  );
}

/** On a phone there is one line for it, next to a hand of the robot there are two. */
const NAME = "type-wide truncate text-xl leading-tight wide:line-clamp-2 wide:whitespace-normal";
export const EmblemName = ({ children }: { children: string }) => <p className={NAME}>{children}</p>;

/** The name of a team that can be changed. */
export function TeamName({ side, id, name, waiting, exclude, onPick }: { side: Who; id: string | undefined; name: string | undefined; waiting: boolean; exclude: string | undefined; onPick: (id: string) => void }) {
  const label = side === "us" ? "Our team" : "Opponent";
  return (
    <TeamPicker
      value={id}
      onChange={onPick}
      exclude={exclude}
      label={label}
      align={side === "us" ? "start" : "end"}
      trigger={
        <button type="button" aria-label={name ? `${label}: ${name}. Change` : `${label}: choose a team`} className="group/name flex max-w-full items-center gap-1.5 [text-align:inherit]">
          <span className={`half-name-small ${NAME}`}>{name ?? (waiting ? "\u00a0" : "Choose")}</span>
          {(name || !waiting) && <ChevronsUpDown className="size-4 shrink-0 text-faint group-hover/name:text-foreground" aria-hidden />}
        </button>
      }
    />
  );
}
