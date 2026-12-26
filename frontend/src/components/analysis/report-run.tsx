"use client";

import { ArrowRight, FileText, MessageSquareText, SkipForward, Square, UserRound, X, type LucideIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { WHO, type Analysis, type Who } from "@/lib/analysis/data";
import type { Ends } from "@/lib/analysis/look";
import { DEFENSE, PAPER, TONE } from "@/lib/analysis/layouts";
import { useLeagueNumbers, useMatchNumbers, usePlayerNumbers, useTeamNumbers } from "@/lib/analysis/load";
import { createRun, type Run } from "@/lib/analysis/run";
import { WRITES_FROM } from "@/lib/analysis/script";
import type { Plan } from "@/lib/analysis/show";
import { createWriter, type Writer } from "@/lib/analysis/writer";
import type { ReportKind } from "@/lib/assistant";
import { doingNow, type AssistantRun } from "@/lib/assistant-run";
import { duration, plural } from "@/lib/format";
import { useOnRoot } from "@/lib/on-root";
import { circuitName } from "@/lib/teams";
import { RunProvider, useFrame, useRunView, write } from "./clock";
import { Emblem, EmblemName, Monogram } from "./emblem";
import { ANSWERS, ReportContext, REPORTS } from "./plans/report";
import { MATCH_ENDS } from "./plans/match";
import { BackButton, PauseButton, ProgressBar } from "./progress";
import { Screen } from "./screen";

type Named = { id: string; name: string };
/** What a report is about, with the names that the page already knows. */
export type Subject = {
  kind: ReportKind;
  team?: Named & { circuit: string | null; who: Who };
  opponent?: Named & { circuit: string | null };
  player?: Named & { team: string | null; who: Who };
  question?: string;
};

type Props = {
  run: AssistantRun;
  subject: Subject;
  /** The filters in words. */
  scope: string;
  /** Who writes it, in words. */
  by: string;
  open: boolean;
  /** Hides the animation. The run goes on. */
  onClose: () => void;
  /** It is gone, and something on the page must have the focus. */
  onClosed: () => void;
  onStop: () => void;
  onRetry: () => void;
  /** The report is there, and the reader wants to see it. */
  onRead: () => void;
};

/**
 * While a report is made: the analysis of the same team, player, match or league, with the real numbers of the report.
 * Its last stage is the report itself, which fills its page as fast as the AI writes it. The fixed rules have a calmer
 * look than the AI.
 */
export default function ReportRun(props: Props) {
  const { kind, team, opponent, player } = props.subject;
  if (kind === "compare" && team && opponent) return <MatchRun {...props} us={team} them={opponent} />;
  if (player && kind !== "team") return <PlayerRun {...props} player={player} />;
  if (team) return <TeamRun {...props} team={team} />;
  return <LeagueRun {...props} />;
}

/* ───────────── the numbers ───────────── */

function MatchRun({ us, them, ...props }: Props & { us: NonNullable<Subject["team"]>; them: NonNullable<Subject["opponent"]> }) {
  const { a, failed } = useMatchNumbers(us.id, them.id, true);
  const teams = [us, them];
  const empty = !!a && a.logs.some((log) => !log.maps.length);
  const emblem = (i: 0 | 1) => (
    <Emblem side={WHO[i]} mark={<Monogram name={teams[i].name} />} name={<EmblemName>{teams[i].name}</EmblemName>} note={[teams[i].circuit && circuitName(teams[i].circuit), a && plural(a.logs[i].maps.length, "map")].filter(Boolean).join(", ")} />
  );
  return <Numbers<Analysis> {...props} plan={REPORTS.match} only={REPORTS.only} a={a} missing={!!failed || empty} ends={MATCH_ENDS} left={emblem(0)} right={emblem(1)} />;
}

const Icon = ({ of: Mark }: { of: LucideIcon }) => (
  <span>
    <Mark strokeWidth={2.4} aria-hidden />
  </span>
);

/** On the right stands the report: the streams flow into it. */
const endsOf = (color: (typeof TONE)[Who]): Ends => [{ color }, { color: PAPER, takes: true }];
const ENDS: Record<Who | "none", Ends> = { us: endsOf(TONE.us), them: endsOf(TONE.them), none: endsOf(DEFENSE) };

function TeamRun({ team, ...props }: Props & { team: NonNullable<Subject["team"]> }) {
  const { a, failed, empty } = useTeamNumbers(team.id, team.who);
  const plans = props.subject.kind === "question" ? ANSWERS : REPORTS;
  return (
    <Numbers
      {...props}
      plan={plans.team}
      only={plans.only}
      a={a}
      missing={failed || empty}
      ends={ENDS[team.who]}
      left={<Emblem side="us" tone={team.who} mark={<Monogram name={team.name} />} name={<EmblemName>{team.name}</EmblemName>} note={[team.circuit && circuitName(team.circuit), a && plural(a.log.maps.length, "map")].filter(Boolean).join(", ")} />}
    />
  );
}

function PlayerRun({ player, ...props }: Props & { player: NonNullable<Subject["player"]> }) {
  const { a, failed, empty } = usePlayerNumbers(player.id, player.who);
  const plans = props.subject.kind === "question" ? ANSWERS : REPORTS;
  return (
    <Numbers
      {...props}
      plan={plans.player}
      only={plans.only}
      a={a}
      missing={failed || empty}
      ends={ENDS[player.who]}
      left={<Emblem side="us" tone={player.who} mark={<Icon of={UserRound} />} name={<EmblemName>{player.name}</EmblemName>} note={[a?.profile.player.latest_team_name ?? player.team, a && plural(a.profile.totals.maps, "map")].filter(Boolean).join(", ")} />}
    />
  );
}

function LeagueRun(props: Props) {
  const { a, failed, empty } = useLeagueNumbers();
  return (
    <Numbers
      {...props}
      plan={ANSWERS.league}
      only={ANSWERS.only}
      a={a}
      missing={failed || empty}
      ends={ENDS.none}
      left={<Emblem side="us" tone="none" mark={<Icon of={MessageSquareText} />} name={<EmblemName>{props.subject.question ?? "Your question"}</EmblemName>} note={a ? `Read from ${plural(a.kpis.games, "map")}` : ""} />}
    />
  );
}

/** Without numbers there is only the last stage. The report itself then says what is missing. */
function Numbers<D>({ plan, only, a, missing, ...props }: Props & Bands & { plan: Plan<D>; only: Plan<null>; a: D | undefined; missing: boolean }) {
  return missing ? <Room key="only" {...props} plan={only} a={null} /> : <Room key="all" {...props} plan={plan} a={a} />;
}

/* ───────────── the room ───────────── */

type Bands = { ends: Ends; left: ReactNode; /** The second team. Without it, the report has this place. */ right?: ReactNode };

const TITLE: Record<ReportKind, string> = { team: "team report", player: "player report", compare: "matchup report", question: "answer to your question" };
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);

/** After the check, the report stays closed for this moment. */
const OPENS_AFTER = 1300;

function Room<D>({ run, subject, scope, by, open, onClose, onClosed, onStop, onRetry, onRead, plan, a, ends, left, right }: Props & Bands & { plan: Plan<D>; a: D | undefined }) {
  const last = plan.stages.length - 1;
  const [writer] = useState(createWriter);
  const ai = run.engine === "claude";
  const look = ai ? "core" : "ribbon";
  // Nobody knows how long the AI writes. The rules are ready at once.
  const [clock] = useState(() => createRun({ lengths: plan.stages.map((s, i) => (i < last ? s.ms : ai ? s.ms : 4600)), open: () => writer.get().written }));
  const view = useRunView(clock);
  const over = view.finished > last;
  const word = subject.kind === "question" ? "answer" : "report";

  useEffect(() => writer.tell(run.draft?.characters ?? 0, !!run.result), [writer, run.draft, run.result]);

  // The report opens by itself, but not while the reader looks at an earlier stage.
  const waits = open && over && !view.looking;
  const read = useRef(onRead);
  useEffect(() => void (read.current = onRead));
  useEffect(() => {
    if (!waits) return;
    const timer = window.setTimeout(() => read.current(), OPENS_AFTER);
    return () => window.clearTimeout(timer);
  }, [waits]);

  // What moves on the page behind it can rest.
  useOnRoot("room", open ? "report" : undefined);

  const body = useRef<HTMLDivElement>(null);
  const seen = useRef(false);
  const written = useMemo(() => ({ run, writer, word }) as const, [run, writer, word]);
  const title = `${ai ? "AI " : ""}${TITLE[subject.kind]}`;
  const failed = run.phase === "error";
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="analysis-shade no-print" />
        <DialogPrimitive.Content
          ref={body}
          className="analysis-over no-print"
          aria-describedby={undefined}
          tabIndex={-1}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            body.current?.focus({ preventScroll: true });
            if (seen.current) clock.again();
            seen.current = true;
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            onClosed();
          }}
        >
          <section className="analysis" data-look={look}>
            <header className="analysis-top">
              <DialogPrimitive.Title className="flex min-w-0 items-center gap-2.5 text-sm font-bold [font-stretch:118%]">
                <i className="analysis-mark" aria-hidden />
                <span className="truncate">{upper(title)}</span>
              </DialogPrimitive.Title>
              <p className="ml-auto truncate text-sm text-faint phone:hidden">Data: {scope}</p>
              <Button variant="ghost" size="sm" className="phone:ml-auto" onClick={onClose}>
                <X /> Close
              </Button>
            </header>
            <RunProvider value={clock}>
              <Pace clock={clock} writer={writer} last={last} />
              <ReportContext value={written}>
                <Field
                  plan={plan}
                  a={a}
                  run={clock}
                  ends={ends}
                  look={look}
                  writer={writer}
                  failed={failed ? (run.error ?? "Something went wrong.") : undefined}
                  onRetry={onRetry}
                  band={
                    <div className="analysis-band">
                      {left}
                      <div data-part="core" />
                      {right ?? <PageEmblem writer={writer} name={upper(word)} by={by} />}
                    </div>
                  }
                />
              </ReportContext>
              <footer className="analysis-foot run-foot">
                {view.looking ? <BackButton run={clock}>{over ? upper(word) : "Go on"}</BackButton> : <PauseButton run={clock} view={view} disabled={failed} />}
                <Elapsed run={run} />
                <ProgressBar run={clock} label={`Progress of the ${word}`} />
                <p className="run-now" data-state={run.phase} aria-hidden>
                  <span className="truncate">{doingNow(run, word)}</span>
                </p>
                {run.result ? (
                  <Button size="sm" className="analysis-next" onClick={onRead}>
                    Open the {word} <ArrowRight />
                  </Button>
                ) : (
                  !failed && (
                    <>
                      <Button variant="outline" size="sm" onClick={clock.skip} disabled={view.stage === last || a === undefined}>
                        <SkipForward /> <span className="phone:hidden">To the {word}</span>
                        <span className="wide:hidden">{upper(word)}</span>
                      </Button>
                      <Button variant="outline" size="sm" onClick={onStop}>
                        <Square /> Stop
                      </Button>
                    </>
                  )
                )}
              </footer>
            </RunProvider>
            <p className="sr-only" role="status">
              {run.result ? `The ${word} is ready.` : failed ? run.error : `${doingNow({ ...run, steps: run.steps.filter((s) => s.kind === "status") }, word)}. Stage ${view.stage + 1} of ${last + 1}: ${plan.stages[view.stage].title}`}
            </p>
          </section>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** The text of the AI comes several times in a second. The charts do not change with it. */
const Field = memo(FieldOf) as typeof FieldOf;
function FieldOf<D>({ failed, onRetry, ...props }: Omit<Parameters<typeof Screen<D>>[0], "stuck"> & { failed: string | undefined; onRetry: () => void }) {
  return (
    <Screen
      {...props}
      stuck={
        failed
          ? {
              title: "It did not work",
              body: (
                <div role="alert" className="flex max-w-xl flex-col items-start gap-4 pt-2">
                  <p className="text-lg text-pretty text-muted-foreground">{failed}</p>
                  <Button variant="outline" onClick={onRetry}>
                    Try again
                  </Button>
                </div>
              ),
            }
          : undefined
      }
    />
  );
}

/** Moves the page of the report on, picture by picture, and ends the last stage when it is written and checked. */
function Pace({ clock, writer, last }: { clock: Run; writer: Writer; last: number }) {
  useFrame(({ stage, time, dt }) => {
    if (stage !== last) return;
    if (time < WRITES_FROM) writer.restart();
    else writer.step(dt);
    if (writer.over()) clock.close();
  });
  return null;
}

/** The empty plate on the right. It fills up as the report is written. */
function PageEmblem({ writer, name, by }: { writer: Writer; name: string; by: string }) {
  const mark = useRef<HTMLSpanElement>(null);
  useFrame(() => mark.current?.parentElement?.style.setProperty("--p", writer.get().written.toFixed(3)));
  return (
    <Emblem
      side="them"
      tone="report"
      mark={
        <span ref={mark}>
          <FileText strokeWidth={2.4} aria-hidden />
        </span>
      }
      name={<EmblemName>{name}</EmblemName>}
      note={
        <>
          {/* A phone has no room for "Written by: Offline rules (no AI)" in one line. The name alone says it, too. */}
          <span className={by.length > 10 ? "max-sm:sr-only" : undefined}>Written by: </span>
          {by}
        </>
      }
    />
  );
}

/** How long the run takes already. */
function Elapsed({ run: { startedAt, finishedAt } }: { run: AssistantRun }) {
  const text = useRef<HTMLSpanElement>(null);
  useFrame(() => write(text.current, duration(Math.max(1, Math.round(((finishedAt ?? Date.now()) - startedAt) / 1000)))));
  return <span ref={text} className="run-time type-figure tabular w-13 text-right text-2xl" aria-hidden />;
}
