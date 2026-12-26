"use client";

import { Search } from "lucide-react";
import { Fragment } from "react";
import { Board, Choice, CHOICE_FITS, type HalfProps } from "@/components/kit/board";
import type { S } from "@/lib/api";
import { date, num, pct } from "@/lib/format";
import { onPage } from "@/lib/on-page";
import { goTo } from "@/lib/opening";
import { edgesOf, record, type Edge } from "@/lib/prep";
import type { Opponent } from "@/lib/teams";
import { cn } from "@/lib/utils";
import { AnalysisLink } from "./analysis-door";
import { TeamPicker } from "./team-picker";

type Team = S["TeamOption"];

/** How many of the latest opponents stand on the board, the chosen one among them. */
const OPPONENTS = 6;

/** How many edges one half can name. */
const EDGES = 3;

/** The answer for one team in one line. Every edge leads to its numbers. */
function Edges({ list }: { list: Edge[] }) {
  if (!list.length) return "No clear edge";
  const shown = list.slice(0, EDGES);
  const more = list.length - shown.length;
  return (
    <>
      Edge{" "}
      {shown.map((e, i) => (
        <Fragment key={e.key}>
          {i > 0 && (i === shown.length - 1 && !more ? " and " : ", ")}
          <a
            href={`#point-${e.key}`}
            onClick={(click) => {
              click.preventDefault();
              const point = onPage(`point-${e.key}`);
              if (point) goTo(point);
            }}
          >
            {e.text}
          </a>
        </Fragment>
      ))}
      {more > 0 && ` and ${more} more`}
    </>
  );
}

/**
 * The two teams of a match, and under each name where the data gives it a clear edge. The score against each other is
 * only a small figure at the seam: it comes from very few series. The names stand here at once, the rest follows when
 * it is loaded. `narrowed`: an event, a map or dates are chosen, so the latest match may not be the team's latest.
 */
export function PrepBoard({
  us,
  them,
  homes,
  opponents,
  d,
  narrowed,
  onUs,
  onThem,
}: {
  us: Team | undefined;
  them: Team | undefined;
  homes: Team[];
  opponents: Opponent[];
  d: S["PrepOut"] | undefined;
  narrowed: boolean;
  onUs: (id: string) => void;
  onThem: (id: string) => void;
}) {
  const met = !!d && d.head_to_head.length > 0;
  const [won, lost] = d ? record(d) : [0, 0];
  const both = d && d.us.maps > 0 && d.them.maps > 0 ? d : undefined;
  const listed = them && !opponents.slice(0, OPPONENTS).some((o) => o.id === them.id) ? [them, ...opponents.slice(0, OPPONENTS - 1)] : opponents.slice(0, OPPONENTS);
  const ours = us && !homes.some((t) => t.id === us.id) ? [us, ...homes] : homes;

  const half = (team: Team | undefined, side: S["PrepTeam"] | undefined): Partial<HalfProps> => ({
    name: team?.name ?? "",
    href: team && `/teams/${encodeURIComponent(team.id)}`,
    slim: side && `${side.maps_won}–${side.maps - side.maps_won} maps`,
  });
  const facts = (side: S["PrepTeam"]) => [
    <span key="maps">
      <b>
        {side.maps_won}–{side.maps - side.maps_won}
      </b>{" "}
      maps
    </span>,
    <span key="rounds">
      <b>{pct(side.rounds ? side.rounds_won / side.rounds : null, 1)}</b> of {num(side.rounds)} rounds won
    </span>,
    <span key="last">
      {narrowed ? "Latest of these matches" : "Latest match"} {date(side.last_played)}
    </span>,
  ];

  return (
    <Board
      size="answer"
      className="on-color"
      label={us && them ? `${us.name} against ${them.name}` : "Match prep"}
      title={us && them ? `Match prep: ${us.name} vs ${them.name}` : "Match prep"}
      left={{
        ...half(us, d?.us),
        tone: "us",
        say: both && <Edges list={edgesOf(both, "us")} />,
        figure: met ? won : undefined,
        top: (
          <div role="group" aria-label="Our team" className="flex min-w-0 items-center">
            {ours.map((t) => (
              <Choice key={t.id} active={t.id === us?.id} onClick={() => onUs(t.id)} className={cn(t.id !== us?.id ? CHOICE_FITS : !homes.some((h) => h.id === t.id) && "phone:hidden")}>
                {t.name}
              </Choice>
            ))}
            <TeamPicker
              value={us?.id}
              onChange={onUs}
              exclude={them?.id}
              label="Our team"
              trigger={
                <Choice aria-label="Another team as our team" className="phone:hidden">
                  <Search className="size-4" strokeWidth={2.4} aria-hidden />
                </Choice>
              }
            />
          </div>
        ),
        facts: d && facts(d.us),
      }}
      right={{
        ...half(them, d?.them),
        name: them?.name ?? (us ? "Opponent?" : ""),
        tone: "them",
        say: both && <Edges list={edgesOf(both, "them")} />,
        figure: met ? lost : undefined,
        top: (
          <div role="group" aria-label="Opponent" className="flex min-w-0 items-center justify-end">
            {listed.map((o, i) => (
              <Choice key={o.id} active={o.id === them?.id} onClick={() => onThem(o.id)} className={cn("phone:hidden", o.id !== them?.id && [CHOICE_FITS, i > 2 && "max-[1279px]:hidden", i > 4 && "max-[1719px]:hidden"])}>
                {o.name}
              </Choice>
            ))}
            <TeamPicker
              value={them?.id}
              onChange={onThem}
              exclude={us?.id}
              label="Opponent"
              align="end"
              trigger={
                <Choice aria-label="Another opponent">
                  <Search className="size-4" strokeWidth={2.4} aria-hidden />
                  <span className="wide:hidden">Change</span>
                </Choice>
              }
            />
          </div>
        ),
        facts: d && facts(d.them),
      }}
      door={both && <AnalysisLink us={both.us.team_id} them={both.them.team_id} />}
      seam={
        d &&
        (met ? (
          <>
            Series against each other
            <span className="sr-only">
              : {d.us.name} {won}, {d.them.name} {lost}
            </span>
          </>
        ) : (
          "No series against each other"
        ))
      }
    />
  );
}
