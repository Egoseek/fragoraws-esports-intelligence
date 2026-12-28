"use client";

import { ArrowRight, FileText, MessageSquareText, Square, UserRound, X, type LucideIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StartButton } from "@/components/kit/start-button";
import { Button } from "@/components/ui/button";
import { WHO, type Analysis, type Who } from "@/lib/analysis/data";
import { DEFENSE, PAPER, TONE, type Rgb } from "@/lib/analysis/layouts";
import type { Ends } from "@/lib/analysis/look";
import { useLeagueNumbers, useMatchNumbers, usePlayerNumbers, useTeamNumbers } from "@/lib/analysis/load";
import { createRun, type Run } from "@/lib/analysis/run";
import { WRITES_FROM } from "@/lib/analysis/script";
import type { Plan } from "@/lib/analysis/show";
import { createWriter, type Writer } from "@/lib/analysis/writer";
import type { ReportKind } from "@/lib/assistant";
import { doingNow, elapsed, type AssistantRun } from "@/lib/assistant-run";
import { plural } from "@/lib/format";
import { useOnRoot } from "@/lib/on-root";
import { createRobot } from "@/lib/robot/robot";
import { CUES, type Cue } from "@/lib/robot/scene";
import { circuitName } from "@/lib/teams";
import { RunProvider, useFrame, useRunView } from "./clock";
import { Emblem, EmblemName, Monogram } from "./emblem";
import { ANSWERS, ReportContext, REPORTS } from "./plans/report";
import { MATCH_ENDS } from "./plans/match";
import { BackButton, Elapsed, PauseButton, ProgressBar } from "./progress";
import { RobotFilm } from "./robot";
import { Screen } from "./screen";
import { SoundSwitch } from "./sound-switch";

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
  onPause: (paused: boolean) => void;
  onStop: () => void;
  onRetry: () => void;
  /** The report is there, and the reader wants to see it. */
  onRead: () => void;
};

/**
 * While a report is made: the analysis of the same team, player, match or league, with the real numbers of the report.
 * Its last stage is the report itself, which fills its page as fast as the AI writes it. The robot is the AI, so it only
 * comes when an AI writes. The fixed rules have a calmer picture: thin lines of light that run through a ring.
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
  return <Numbers<Analysis> {...props} plan={REPORTS.match} only={REPORTS.only} a={a} missing={!!failed || empty} ends={MATCH_ENDS} us={emblem(0)} them={emblem(1)} />;
}

const Icon = ({ of: Mark }: { of: LucideIcon }) => (
  <span>
    <Mark strokeWidth={2.4} aria-hidden />
  </span>
);

/** On the other side stands the report: the light flows into it. */
const REPORT = { color: PAPER, takes: true };
const onTheLeft = (color: Rgb): Ends => [{ color }, REPORT];
const LEFT: Record<Who | "none", Ends> = { us: onTheLeft(TONE.us), them: onTheLeft(TONE.them), none: onTheLeft(DEFENSE) };
const RIGHT: Ends = [REPORT, { color: TONE.them }];
/**
 * The robot has blue light on its left side and orange light on its right side, so there a team stands where its color
 * is. Without the robot it always stands on the left, and the report on the right.
 */
const placeOf = (who: Who, engine: AssistantRun["engine"]): { side: Who; ends: Ends } => (engine === "claude" && who === "them" ? { side: "them", ends: RIGHT } : { side: "us", ends: LEFT[who] });

function TeamRun({ team, ...props }: Props & { team: NonNullable<Subject["team"]> }) {
  const { a, failed, empty } = useTeamNumbers(team.id, team.who);
  const plans = props.subject.kind === "question" ? ANSWERS : REPORTS;
  const { side, ends } = placeOf(team.who, props.run.engine);
  return (
    <Numbers
      {...props}
      plan={plans.team}
      only={plans.only}
      a={a}
      missing={failed || empty}
      ends={ends}
      {...{ [side]: <Emblem side={side} tone={team.who} mark={<Monogram name={team.name} />} name={<EmblemName>{team.name}</EmblemName>} note={[team.circuit && circuitName(team.circuit), a && plural(a.log.maps.length, "map")].filter(Boolean).join(", ")} /> }}
    />
  );
}

function PlayerRun({ player, ...props }: Props & { player: NonNullable<Subject["player"]> }) {
  const { a, failed, empty } = usePlayerNumbers(player.id, player.who);
  const plans = props.subject.kind === "question" ? ANSWERS : REPORTS;
  const { side, ends } = placeOf(player.who, props.run.engine);
  return (
    <Numbers
      {...props}
      plan={plans.player}
      only={plans.only}
      a={a}
      missing={failed || empty}
      ends={ends}
      {...{ [side]: <Emblem side={side} tone={player.who} mark={<Icon of={UserRound} />} name={<EmblemName>{player.name}</EmblemName>} note={[a?.profile.player.latest_team_name ?? player.team, a && plural(a.profile.totals.maps, "map")].filter(Boolean).join(", ")} /> }}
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
      ends={LEFT.none}
      us={<Emblem side="us" tone="none" mark={<Icon of={MessageSquareText} />} name={<EmblemName>{props.subject.question ?? "Your question"}</EmblemName>} note={a ? `Read from ${plural(a.kpis.games, "map")}` : ""} />}
    />
  );
}

/** Without numbers there is only the last stage. The report itself then says what is missing. */
function Numbers<D>({ plan, only, a, missing, ...props }: Props & Bands & { plan: Plan<D>; only: Plan<null>; a: D | undefined; missing: boolean }) {
  return missing ? <Room key="only" {...props} plan={only} a={null} /> : <Room key="all" {...props} plan={plan} a={a} />;
}

/* ───────────── the room ───────────── */

/** The emblems on the left and on the right. Where one is missing, the report has its place. */
type Bands = { ends: Ends; us?: ReactNode; them?: ReactNode };

const TITLE: Record<ReportKind, string> = { team: "team report", player: "player report", compare: "matchup report", question: "answer to your question" };
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);

/** After the check, the report stays closed for this moment. */
const OPENS_AFTER = 1000;

/** With so many new characters of the report, the work of the AI is one beat further. */
const BEAT = 250;

/** What the robot does in the last stage. When the report is there, its hands let the result go, and the page fills up meanwhile. */
function doingOf(run: AssistantRun, word: "report" | "answer", checked: number): Cue {
  return { ...whatOf(run, word, checked), beat: run.steps.length + Math.floor((run.draft?.characters ?? 0) / BEAT) };
}
function whatOf({ result, draft, steps }: AssistantRun, word: "report" | "answer", checked: number): Cue {
  const writing = word === "answer" ? CUES.answering : CUES.writing;
  if (result) return { ...(checked > 0 ? CUES.checking : writing), act: "release" };
  if (!draft) return CUES.reading;
  return steps.findLast((s) => s.kind === "status")?.label.startsWith("Checking") ? CUES.checking : writing;
}

function Room<D>({ run, subject, scope, by, open, onClose, onClosed, onPause, onStop, onRetry, onRead, plan, a, ends, us, them }: Props & Bands & { plan: Plan<D>; a: D | undefined }) {
  const last = plan.stages.length - 1;
  const [writer] = useState(createWriter);
  const ai = run.engine === "claude";
  const [robot] = useState(() => (ai ? createRobot() : undefined));
  // Nobody knows how long the AI writes. The rules are ready at once.
  const [clock] = useState(() => createRun({ lengths: plan.stages.map((s, i) => (i < last ? s.ms : ai ? s.ms : 4600)), open: writer.part }));
  const view = useRunView(clock);
  const over = view.finished > last;
  const word = subject.kind === "question" ? "answer" : "report";

  useEffect(() => writer.tell(run.draft?.characters ?? 0, !!run.result), [writer, run.draft, run.result]);

  // The robot asks before every picture. The function stays the same, so that the charts are not worked out again with every new word.
  const newest = useRef(run);
  useEffect(() => void (newest.current = run), [run]);
  const doing = useCallback(() => doingOf(newest.current, word, writer.get().check), [word, writer]);

  // The pictures rest with the run. It can also be paused on the page behind them.
  const paused = run.pausedAt !== undefined;
  useEffect(() => clock.pause(paused), [clock, paused]);

  // The report opens by itself, but not while the reader looks at an earlier stage.
  const opens = open && over && !view.looking;
  const read = useRef(onRead);
  useEffect(() => void (read.current = onRead));
  useEffect(() => {
    if (!opens) return;
    const timer = window.setTimeout(() => read.current(), OPENS_AFTER);
    return () => window.clearTimeout(timer);
  }, [opens]);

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
            // In a pause, the drawing comes back, but nothing follows it.
            if (seen.current && paused) clock.look(view.stage);
            else if (seen.current) clock.again();
            seen.current = true;
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            onClosed();
          }}
        >
          <section className="analysis" data-look={robot ? "strong" : "calm"}>
            {robot && <RobotFilm robot={robot} />}
            <header className="analysis-top">
              <DialogPrimitive.Title className="flex min-w-0 items-center gap-2.5 text-sm font-bold [font-stretch:118%] phone:mr-auto">
                <i className="analysis-mark" aria-hidden />
                <span className="truncate">{upper(title)}</span>
              </DialogPrimitive.Title>
              <p className="ml-auto truncate text-sm text-faint phone:hidden">Data: {scope}</p>
              {robot && <SoundSwitch />}
              <Button variant="ghost" size="sm" onClick={onClose}>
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
                  robot={robot}
                  doing={doing}
                  ends={ends}
                  writer={writer}
                  failed={failed ? (run.error ?? "Something went wrong.") : undefined}
                  onRetry={onRetry}
                  band={
                    <div className="analysis-band">
                      {us ?? <PageEmblem side="us" writer={writer} name={upper(word)} by={by} />}
                      {!robot && <div data-part="ring" />}
                      {them ?? <PageEmblem side="them" writer={writer} name={upper(word)} by={by} />}
                    </div>
                  }
                />
              </ReportContext>
              <footer className="analysis-foot run-foot">
                {view.looking ? (
                  <BackButton
                    onClick={() => {
                      clock.goOn();
                      onPause(false);
                    }}
                  >
                    {over ? upper(word) : "Go on"}
                  </BackButton>
                ) : (
                  <PauseButton paused={paused} onPause={onPause} disabled={failed || view.state === "hold"} />
                )}
                {/* The rules have their report at once, but the numbers are still being read. */}
                <Elapsed seconds={() => Math.max(elapsed(run), clock.spent() / 1000)} />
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
                    <Button variant="outline" size="sm" onClick={onStop}>
                      <Square /> Stop
                    </Button>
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
              why: "failed",
              title: "It did not work",
              body: (
                <div role="alert" className="flex max-w-xl flex-col items-start gap-4 pt-2">
                  <p className="text-lg text-pretty text-muted-foreground">{failed}</p>
                  <StartButton variant="outline" onStart={onRetry}>
                    Try again
                  </StartButton>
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

/** The empty plate. It fills up as the report is written. */
function PageEmblem({ side, writer, name, by }: { side: Who; writer: Writer; name: string; by: string }) {
  const mark = useRef<HTMLSpanElement>(null);
  useFrame(() => mark.current?.parentElement?.style.setProperty("--p", writer.get().written.toFixed(3)));
  return (
    <Emblem
      side={side}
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
