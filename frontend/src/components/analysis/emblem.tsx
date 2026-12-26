"use client";

import { ChevronsUpDown } from "lucide-react";
import { TeamPicker } from "@/components/domain/team-picker";
import type { Who } from "@/lib/analysis/data";
import { monogram } from "@/lib/monogram";

/**
 * The emblem of a team: a plate in its color that points at the other team, with the short form of its name. It is
 * drawn by this app and not an official logo. The name below it changes the team.
 */
export function Emblem({ side, id, name, waiting, note, exclude, onPick }: { side: Who; id: string | undefined; name: string | undefined; /** The teams are not known yet. */ waiting: boolean; note: string; exclude: string | undefined; onPick: (id: string) => void }) {
  const label = side === "us" ? "Our team" : "Opponent";
  const letters = name ? monogram(name) : waiting ? "" : "?";
  return (
    <div className="emblem" data-side={side}>
      <div className="emblem-plate" data-part={side}>
        <svg viewBox="0 0 152 100" preserveAspectRatio="none" aria-hidden>
          <path d="M0 0H104L132 50L104 100H0Z M112 0H124L152 50L124 100H112L140 50Z" />
        </svg>
        <span data-letters={letters.length} aria-hidden>
          {letters}
        </span>
      </div>
      <div className="emblem-name">
        <TeamPicker
          value={id}
          onChange={onPick}
          exclude={exclude}
          label={label}
          align={side === "us" ? "start" : "end"}
          trigger={
            <button type="button" aria-label={name ? `${label}: ${name}. Change` : `Pick: ${label}`} className="group/name flex max-w-full items-center gap-1.5">
              <span className="half-name-small type-wide truncate text-xl leading-tight">{name ?? (waiting ? "\u00a0" : "Pick a team")}</span>
              {(name || !waiting) && <ChevronsUpDown className="size-4 shrink-0 text-faint group-hover/name:text-foreground" aria-hidden />}
            </button>
          }
        />
        <p className="truncate text-xs leading-tight text-muted-foreground">{note}</p>
      </div>
    </div>
  );
}
