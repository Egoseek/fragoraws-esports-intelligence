"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { ChooseTeams } from "@/components/analysis/choose-teams";
import { RunProvider, useRunView } from "@/components/analysis/clock";
import { Emblem, Monogram, TeamName } from "@/components/analysis/emblem";
import { MATCH, MATCH_ENDS } from "@/components/analysis/plans/match";
import { Progress } from "@/components/analysis/progress";
import { Next } from "@/components/analysis/result";
import { RobotFilm } from "@/components/analysis/robot";
import { Screen } from "@/components/analysis/screen";
import { SoundSwitch } from "@/components/analysis/sound-switch";
import { ScopedLink } from "@/components/domain/links";
import { EmptyState, ErrorState } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import { WHO, type Analysis } from "@/lib/analysis/data";
import { useMatchNumbers } from "@/lib/analysis/load";
import { createRun } from "@/lib/analysis/run";
import { useCalm } from "@/lib/calm";
import { land } from "@/lib/flight";
import { plural } from "@/lib/format";
import { useChosenTeams } from "@/lib/matchup";
import { usePageTitle } from "@/lib/page-title";
import { createRobot, type Robot } from "@/lib/robot/robot";
import { describeScope, useScope } from "@/lib/scope";
import { circuitName } from "@/lib/teams";

export function AnalysisView() {
  const { scope, searchParams } = useScope();
  // A click on a link starts the analysis from the beginning. "Back" shows it as it was.
  const { bfcacheId } = useRouter();
  const match = useChosenTeams();
  const calm = useCalm();
  const { us, them, teams, ready } = match;
  // The numbers may come early, but nothing starts because a team or a filter was chosen: every choice needs its own click.
  const { a, failed } = useMatchNumbers(us, them, ready);
  const choice = ready ? `${bfcacheId} ${us} ${them} ${searchParams} ${calm}` : null;
  const [asked, setAsked] = useState<string | null>(null);
  const begun = choice !== null && choice === asked;
  const page = useRef<HTMLElement>(null);
  // The next analysis takes over the same robot, also when the teams change quickly.
  const [robot] = useState(createRobot);
  const [ours, theirs] = [us, them].map((id) => teams.find((t) => t.id === id));
  usePageTitle(ours && theirs ? `AI match analysis: ${ours.name} vs ${theirs.name}` : null);
  const empty = a ? [a.prep.us, a.prep.them].filter((t) => !t.maps) : [];
  const numbers = empty.length ? undefined : a;
  const broken = ready ? failed : match.failed;

  function generate() {
    setAsked(choice);
    // The button goes away, and the focus stays on this page.
    page.current?.focus({ preventScroll: true });
  }

  return (
    <section ref={page} tabIndex={-1} className="analysis outline-none">
      <RobotFilm robot={robot} />
      <header className="analysis-top">
        <h1 className="flex min-w-0 items-center gap-2.5 text-sm font-bold [font-stretch:118%]">
          <i className="analysis-mark" aria-hidden />
          <span className="truncate">
            AI match analysis
            <span className="sr-only print:not-sr-only">{ours && theirs ? `: ${ours.name} against ${theirs.name}` : ""}</span>
          </span>
        </h1>
        <p className="ml-auto truncate text-sm text-faint phone:hidden">Data: {describeScope(scope)}</p>
        <SoundSwitch />
        <Button asChild variant="ghost" size="sm">
          <ScopedLink href={ready ? `/prep?us=${encodeURIComponent(us!)}&them=${encodeURIComponent(them!)}` : "/"}>
            <X /> Close
          </ScopedLink>
        </Button>
      </header>
      <MatchScreen
        key={begun ? choice : "choose"}
        calm={calm}
        robot={robot}
        match={match}
        begun={begun}
        a={begun ? numbers : undefined}
        names={[ours?.name, theirs?.name]}
        circuits={[ours?.circuit, theirs?.circuit]}
        maps={numbers?.logs.map((log) => log.maps.length)}
        stuck={
          broken
            ? { title: NOTHING, body: <ErrorState error={broken.error!} onRetry={() => void broken.refetch()} />, why: "failed" }
            : empty.length
              ? {
                  title: NOTHING,
                  body: <EmptyState title={`No maps for ${empty.map((t) => t.name).join(" and ")}`}>The current filters leave nothing to analyze. Close this page and widen the filters, or pick another team.</EmptyState>,
                  why: "empty",
                }
              : !begun
                ? { title: ready ? "Ready when you are" : "Choose two teams", body: <ChooseTeams match={match} onGenerate={generate} />, why: "ready" }
                : undefined
        }
      />
    </section>
  );
}

const NOTHING = "Nothing to analyze yet";

type Pair = (string | null | undefined)[];
type MatchProps = {
  calm: boolean;
  robot: Robot;
  match: ReturnType<typeof useChosenTeams>;
  /** The reader has started it. */
  begun: boolean;
  a: Analysis | undefined;
  names: Pair;
  circuits: Pair;
  /** How many maps there are of each team. */
  maps: number[] | undefined;
  stuck: ComponentProps<typeof Screen>["stuck"];
};

/** One analysis of two teams, from the first round to the result. */
function MatchScreen({ calm, robot, match, begun, a, names, circuits, maps, stuck }: MatchProps) {
  const [run] = useState(() => createRun({ calm, lengths: MATCH.stages.map((s) => s.ms) }));
  const view = useRunView(run);
  const band = useRef<HTMLDivElement>(null);
  const { stages } = MATCH;

  // The names fly here from the page before, and the halves of its board become the two emblems.
  useLayoutEffect(() => {
    if (band.current) land(band.current.querySelectorAll<HTMLElement>(".half-name-small"));
  }, []);

  const emblem = (i: 0 | 1) => {
    const side = WHO[i];
    const waiting = !!match[side] && match.waiting;
    return (
      <Emblem
        side={side}
        tone={match[side] ? side : "open"}
        mark={<Monogram name={names[i] ?? undefined} waiting={waiting} />}
        name={<TeamName side={side} id={match[side]} name={names[i] ?? undefined} waiting={waiting} exclude={match[WHO[1 - i]]} onPick={i ? match.pickThem : match.pickUs} />}
        note={[circuits[i] && circuitName(circuits[i]), maps && plural(maps[i], "map")].filter(Boolean).join(", ")}
      />
    );
  };
  return (
    <RunProvider value={run}>
      <Screen
        plan={MATCH}
        a={a}
        run={run}
        robot={robot}
        ends={MATCH_ENDS}
        begun={begun}
        stuck={stuck}
        band={
          <div className="analysis-band" ref={band}>
            {emblem(0)}
            {emblem(1)}
          </div>
        }
      />
      <Progress run={run} view={view} begun={begun} started={!!a && !stuck}>
        {a && !stuck && (
          <div className="flex gap-2 phone:hidden">
            <Next a={a} size="sm" />
          </div>
        )}
      </Progress>
      <p className="sr-only" role="status">
        {!a ? "" : view.finished >= stages.length ? "The analysis is finished." : `Stage ${view.stage + 1} of ${stages.length}: ${stages[view.stage].title}`}
      </p>
    </RunProvider>
  );
}
