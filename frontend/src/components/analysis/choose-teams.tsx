"use client";

import { ChevronsUpDown, X } from "lucide-react";
import { useId } from "react";
import { TeamPicker } from "@/components/domain/team-picker";
import { StartButton } from "@/components/kit/start-button";
import { WHO, type Who } from "@/lib/analysis/data";
import type { useChosenTeams } from "@/lib/matchup";
import { cn } from "@/lib/utils";

const LABEL: Record<Who, string> = { us: "Our team", them: "Opponent" };

/**
 * The start of a match analysis: two empty halves that meet at a seam. The reader decides who meets, so nobody is filled
 * in. A half gets its color with its team. A choice alone starts nothing: the robot waits for the button.
 */
export function ChooseTeams({ match, onGenerate }: { match: ReturnType<typeof useChosenTeams>; onGenerate: () => void }) {
  const hintId = useId();
  return (
    <div className="choose-teams">
      {WHO.map((who) => {
        const id = match[who];
        const name = match.teams.find((t) => t.id === id)?.name;
        const pick = who === "us" ? match.pickUs : match.pickThem;
        return (
          <div key={who} className={cn("choose-half", id && "on-color")} data-side={who} data-chosen={!!id || undefined}>
            <TeamPicker
              value={id}
              exclude={match[who === "us" ? "them" : "us"]}
              onChange={pick}
              label={LABEL[who]}
              over
              trigger={
                <button type="button" className="choose-open" aria-label={name ? `${LABEL[who]}: ${name}. Change` : `${LABEL[who]}: choose a team`}>
                  <span className="text-sm font-semibold">{LABEL[who]}</span>
                  <span className="choose-name type-wide">
                    <span className="min-w-0">{name ?? (id && match.waiting ? "\u00a0" : "Choose a team")}</span>
                    <ChevronsUpDown strokeWidth={2.4} aria-hidden />
                  </span>
                </button>
              }
            />
            {id && (
              <button type="button" className="choose-clear" aria-label={`Clear: ${LABEL[who]}`} onClick={() => pick(null)}>
                <X className="size-5" strokeWidth={2.4} aria-hidden />
              </button>
            )}
          </div>
        );
      })}
      <div className="choose-go">
        <StartButton size="lg" onStart={onGenerate} disabled={!match.ready} aria-describedby={match.missing ? hintId : undefined}>
          Generate analysis
        </StartButton>
        {match.missing && (
          <span id={hintId} className="text-sm text-muted-foreground">
            {match.missing}
          </span>
        )}
      </div>
    </div>
  );
}
