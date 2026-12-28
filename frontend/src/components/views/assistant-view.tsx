"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, LockOpen, Maximize2, Pause, Play, Save, Square, X } from "lucide-react";
import { lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Subject } from "@/components/analysis/report-run";
import { ScopedLink } from "@/components/domain/links";
import { BoardPlayerField, PlayerPicker } from "@/components/domain/player-picker";
import { REPORT_KINDS } from "@/components/domain/report-kinds";
import { ReportActions, ScoutingReportView } from "@/components/domain/scouting-report";
import { BoardTeamField, TeamPicker } from "@/components/domain/team-picker";
import { Flag, type FlagSign, type FlagTone } from "@/components/kit/badges";
import { TitleBoard } from "@/components/kit/board";
import { Panel } from "@/components/kit/panel";
import { Section, Sections } from "@/components/kit/sections";
import { Segmented } from "@/components/kit/segmented";
import { StartButton } from "@/components/kit/start-button";
import { ErrorState } from "@/components/kit/states";
import { CheckMark, WorkButton } from "@/components/kit/work-button";
import { Desk, PageBody } from "@/components/shell/desk";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { refuseCode, useGate, type Gate } from "@/lib/access";
import type { Who } from "@/lib/analysis/data";
import { api, ApiError, isRefused, type Params, type S } from "@/lib/api";
import { startRun, useAssistantStatus, type LiveRun, type ReportKind, type RunBody } from "@/lib/assistant";
import { doingNow, elapsed, finish, pause, reduce, type AssistantRun, type Engine, type Saving, type Step } from "@/lib/assistant-run";
import { useCalm } from "@/lib/calm";
import { PUBLIC_DEMO } from "@/lib/demo";
import { date, mapName, num, plural } from "@/lib/format";
import { usePageTitle } from "@/lib/page-title";
import { useFilters, useOurs } from "@/lib/queries";
import { writerOf } from "@/lib/report";
import { useScope, type Scope } from "@/lib/scope";
import { circuitName, known, whoIsMissing } from "@/lib/teams";
import { cn } from "@/lib/utils";

/** The full-screen analysis while a report is made. */
const loadScreen = () => import("@/components/analysis/report-run");
const ReportRun = lazy(loadScreen);

const MIN_QUESTION = 8;
const LOST = "The connection to the API was lost before the report was finished.";
const SUGGESTED = [
  "Which teams rely most on the Operator, and who are their snipers?",
  "Which maps favor attackers the most, and which teams do best on them?",
  "How do the top VCT teams differ in pistol and eco round results?",
  "Which players win the most opening duels relative to their role?",
];

const ENGINE: Record<Engine, string> = { claude: writerOf("ai"), template: writerOf("template") };

/** The current filters in words. A finished report carries the server's own version. */
function describeFilters(scope: Scope): string {
  const dates = [scope.date_from && `from ${date(scope.date_from)}`, scope.date_to && `to ${date(scope.date_to)}`].filter(Boolean).join(" ");
  return [circuitName(scope.circuit), scope.event, scope.map && `${mapName(scope.map)} only`, dates, scope.include_invalid ? "including invalid games" : "valid games only"].filter(Boolean).join(", ");
}

/** What a report still needs before it can be made, or null. */
function whatIsMissing(kind: ReportKind, c: { team?: string; opponent?: string; player?: string; question: string }): string | null {
  if (kind === "team") return c.team ? null : "Choose a team.";
  if (kind === "player") return c.player ? null : "Choose a player.";
  if (kind === "compare") return whoIsMissing(c.team, c.opponent);
  return c.question.trim().length < MIN_QUESTION ? `Write at least ${MIN_QUESTION} characters.` : null;
}

export function AssistantView() {
  const { scope, params, searchParams, setParams } = useScope();
  const status = useAssistantStatus();
  const lists = useFilters();
  const filters = lists.data;
  const teams = filters?.teams ?? [];
  const ours = useOurs();
  const qc = useQueryClient();
  const hintId = useId();

  // Nobody is filled in: the reader decides who the report is about. Links from the page of a team or a player name them.
  const team = known(searchParams.get("team"), filters?.teams);
  const opponent = known(searchParams.get("team_b"), filters?.teams);
  const player = known(searchParams.get("player"), filters?.players);
  const kindParam = searchParams.get("kind") as ReportKind;
  const kind: ReportKind = REPORT_KINDS.some((k) => k.kind === kindParam) ? kindParam : player && !team ? "player" : "team";

  const [question, setQuestion] = useState(() => searchParams.get("q") ?? "");
  const [focus, setFocus] = useState("");
  const [preferred, setPreferred] = useState<Engine>();
  const gate = useGate(!!status.data?.needs_code);
  const claudeAvailable = status.data?.mode === "claude";
  // The AI comes first, but nobody should meet its lock before they ask for it. After a wrong code they did.
  const first: Engine = (gate.locked && !gate.problem) || gate.left === 0 ? "template" : "claude";
  // The rules cannot answer a question, so there is nothing to choose: only the AI can.
  const engine: Engine = !claudeAvailable ? "template" : kind === "question" ? "claude" : (preferred ?? first);

  const choice: Params = {
    ...params,
    kind,
    team: kind === "player" ? null : (team ?? null),
    team_b: kind === "compare" ? (opponent ?? null) : null,
    player: kind === "player" || kind === "question" ? (player ?? null) : null,
  };
  const key = JSON.stringify(choice);

  const [run, setRun] = useState<AssistantRun | null>(null);
  /** The full-screen analysis of a run. The reader can hide it, and the run goes on. */
  const [screen, setScreen] = useState<{ id: number; open: boolean; subject: Subject; scope: string } | null>(null);
  const calm = useCalm();
  const page = useRef<HTMLDivElement>(null);
  const live = useRef<LiveRun | null>(null);
  const runCount = useRef(0);
  // A report is only shown next to the choice and the filters it was made for.
  const current = run?.key === key ? run : null;
  const running = current?.phase === "running";
  /** The form needs an answer of the API that is not there yet. */
  const waiting = [status, lists].find((q) => !q.data);
  const shut = engine !== "claude" ? null : gate.locked ? "Enter the access code." : gate.left === 0 ? "No AI reports are left." : null;
  const hint = waiting ? null : (shut ?? whatIsMissing(kind, { team, opponent, player, question }));
  usePageTitle(current?.result?.report.title ?? "Scouting Desk");

  // Another choice, or leaving the page, ends the run.
  useEffect(() => () => live.current?.stop(), [key]);
  useEffect(() => {
    const leave = () => live.current?.stop();
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, []);

  /** Changes a run only while it is the latest one: a run that was stopped can still report something. */
  const change = (id: number, f: (r: AssistantRun) => AssistantRun) => setRun((r) => (r?.id === id ? f(r) : r));

  const stop = () => live.current?.stop();
  /** The rules are ready at once, so with them only the pictures rest. */
  function setPaused(on: boolean) {
    if (!current) return;
    change(current.id, (r) => pause(r, on));
    live.current?.pause(on);
  }

  /** The team of a team report is usually the opponent, so it takes that place in a matchup, and back. */
  const toneOf = (teamId: string | null | undefined): Who => (ours.has(teamId ?? "") ? "us" : "them");

  function pickKind(next: ReportKind) {
    if (next === kind) return;
    if (next === "compare" && team && !ours.has(team) && !opponent) setParams({ kind: next, team: null, team_b: team });
    else if (kind === "compare" && opponent) setParams({ kind: next, team: opponent, team_b: null });
    else setParams({ kind: next });
  }

  function requestBody(): RunBody {
    const extra = engine === "claude" && focus.trim() ? focus.trim() : undefined;
    return {
      kind,
      mode: engine,
      scope: {
        circuit: scope.circuit,
        date_from: scope.date_from ?? null,
        date_to: scope.date_to ?? null,
        event: scope.event ?? null,
        map: scope.map ?? null,
        include_invalid: !!scope.include_invalid,
      },
      ...(kind === "team" && { team_id: team, question: extra }),
      ...(kind === "player" && { player_id: player, question: extra }),
      ...(kind === "compare" && { team_id: team, team_b_id: opponent, question: extra }),
      ...(kind === "question" && { question: question.trim(), team_id: team ?? null, player_id: player ?? null }),
    };
  }

  /** Who the report is about, with the names that are already known. */
  function subject(): Subject {
    const find = (id: string | undefined) => {
      const t = teams.find((x) => x.id === id);
      return t && { ...t, who: toneOf(t.id) };
    };
    const p = kind === "player" || kind === "question" ? filters?.players.find((x) => x.id === player) : undefined;
    return {
      kind,
      team: kind === "player" ? undefined : find(team),
      opponent: kind === "compare" ? find(opponent) : undefined,
      player: p && { id: p.id, name: p.name, team: p.team_name, who: toneOf(p.team_id) },
      question: kind === "question" ? question.trim() : undefined,
    };
  }

  async function start() {
    live.current?.stop();
    const id = ++runCount.current;
    if (!calm) setScreen({ id, open: true, subject: subject(), scope: describeFilters(scope) });
    const end = (phase: "error" | "cancelled", error?: string) => change(id, (r) => (r.phase === "running" ? finish(r, phase, error) : r));
    setRun({ id, choice, key, engine, phase: "running", steps: [], startedAt: Date.now() });
    if (kind !== "question") setPreferred(engine); // it stays, also when this was the last report of the AI
    const own = startRun(requestBody(), {
      code: engine === "claude" ? gate.code : undefined,
      onEvent: (e) => change(id, (r) => reduce(r, e)),
      // The page must not say that the AI rests while it goes on, or the other way round.
      onUntold: (paused) => change(id, (r) => pause(r, paused)),
    });
    live.current = own;
    try {
      await own.over;
    } catch (e) {
      if ((e as Error).name === "AbortError") end("cancelled");
      else end("error", e instanceof ApiError ? e.message : LOST);
      if (isRefused(e)) refuseCode(e.message);
    }
    if (engine === "claude" && gate.needed) {
      gate.countAgain();
      // A run that ends before the AI was asked does not count, but the demo needs a moment to see that.
      setTimeout(gate.countAgain, 3000);
    }
  }

  async function save({ id, result }: AssistantRun) {
    if (!result) return;
    change(id, (r) => ({ ...r, saving: { state: "saving" } }));
    try {
      const out = await api.post<S["ReportOut"]>("/reports", {
        title: result.report.title,
        kind: result.kind,
        subject_id: result.subject_id,
        params: result.params,
        report: result.report,
        grounding: result.grounding,
        source: result.source,
        model: result.served_by ?? result.model,
        scope_text: result.scope_text,
      } satisfies S["ReportIn"]);
      change(id, (r) => ({ ...r, saving: { state: "saved", id: out.id } }));
      qc.invalidateQueries({ queryKey: ["/reports"] });
    } catch (e) {
      change(id, (r) => ({ ...r, saving: { state: "failed", message: (e as Error).message } }));
    }
  }

  const go = (
    <div className="flex min-w-0 flex-col gap-4">
      {status.data && !waiting ? (
        <Engines status={status.data} engine={engine} onChange={kind === "question" ? undefined : setPreferred} gate={gate} />
      ) : waiting?.error ? (
        <ErrorState error={waiting.error} onRetry={() => void waiting.refetch()} />
      ) : (
        <p className="min-h-24 text-sm text-muted-foreground">Checking the AI connection…</p>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {current && rests(current) ? (
          <Button size="lg" onClick={() => setPaused(false)}>
            <Play /> Go on
          </Button>
        ) : (
          <StartButton size="lg" onStart={start} onPointerEnter={loadScreen} onFocus={loadScreen} disabled={!!waiting || !!hint || running} aria-describedby={hint ? hintId : undefined}>
            {running && <Loader2 className="animate-spin" />}
            {running ? "Generating…" : "Generate report"}
          </StartButton>
        )}
        {running && (
          <Button size="lg" variant="outline" onClick={stop}>
            <Square /> Stop
          </Button>
        )}
        {hint && (
          <span id={hintId} className="text-sm text-muted-foreground">
            {hint}
          </span>
        )}
      </div>
    </div>
  );
  const hide = () => setScreen((s) => s && { ...s, open: false });
  return (
    <Sections>
      {screen && current?.id === screen.id && current.phase !== "cancelled" && (
        <Suspense>
          <ReportRun
            key={current.id}
            run={current}
            subject={screen.subject}
            scope={screen.scope}
            by={ENGINE[current.engine]}
            open={screen.open}
            onClose={hide}
            onClosed={() => page.current?.focus({ preventScroll: true })}
            onPause={setPaused}
            onStop={stop}
            onRetry={start}
            onRead={() => {
              hide();
              page.current?.scrollIntoView({ block: "start" });
            }}
          />
        </Suspense>
      )}
      <TitleBoard title="Scouting Desk" className="no-print">
        <p>
          Reports on a team, a player or a matchup, and answers to your own questions, built from the statistics in this app. Every finding is marked as an observation or a hypothesis. Figures are compared with the data, except whole numbers up to
          10, and any that do not match are listed.
        </p>
        <div>
          <Button asChild variant="outline">
            <ScopedLink href="/reports">Saved reports</ScopedLink>
          </Button>
        </div>
      </TitleBoard>
      <Desk />
      <PageBody>
        <div>
          <Section
            id="new"
            label="New report"
            title="New report"
            className="no-print"
            aside={
              <p>
                The filters in the strip above decide which matches are used. Now: <span className="font-semibold text-foreground">{describeFilters(scope)}</span>.
              </p>
            }
          >
            <KindChoice value={kind} onChange={pickKind} />
            <div className="halves mt-6 items-start gap-y-6">
              {kind === "team" && (
                <Field label="Team to scout">
                  <BoardTeamField label="Team to scout" tone={toneOf(team)} value={team} onChange={(id) => setParams({ team: id })} placeholder="Choose a team" />
                </Field>
              )}
              {kind === "player" && (
                <Field label="Player to scout">
                  <BoardPlayerField label="Player to scout" tone={toneOf(filters?.players.find((p) => p.id === player)?.team_id)} value={player} onChange={(id) => setParams({ player: id })} placeholder="Choose a player" />
                </Field>
              )}
              {kind === "compare" && (
                <>
                  <Field label="Our team">
                    <BoardTeamField label="Our team" tone="us" value={team} exclude={opponent} onChange={(id) => setParams({ team: id })} placeholder="Choose our team" />
                  </Field>
                  <Field label="Opponent">
                    <BoardTeamField label="Opponent" tone="them" value={opponent} exclude={team} onChange={(id) => setParams({ team_b: id })} placeholder="Choose the opponent" />
                  </Field>
                </>
              )}
              {kind === "question" && engine === "claude" && (
                <>
                  <div className="flex min-w-0 flex-col gap-3">
                    <TextField label="Your question" value={question} onChange={setQuestion} rows={3} placeholder="For example: Which teams win the most rounds after the first kill?" describedBy={hint ? hintId : undefined} />
                    <ul className="border-b border-border" aria-label="Examples">
                      {SUGGESTED.map((s) => (
                        <li key={s} className="border-t border-border">
                          <button type="button" onClick={() => setQuestion(s)} className="w-full py-2 text-left text-sm text-pretty text-muted-foreground hover:text-foreground">
                            {s}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex min-w-0 flex-col gap-6">
                    <div className="flex flex-wrap items-end gap-x-3 gap-y-3">
                      <Field label="About a team (optional)">
                        <TeamPicker label="About a team (optional)" value={team} onChange={(id) => setParams({ team: id })} placeholder="Any team" className="w-52" />
                      </Field>
                      <Field label="About a player (optional)">
                        <PlayerPicker label="About a player (optional)" value={player} teamId={team} onChange={(id) => setParams({ player: id })} placeholder="Any player" className="w-52" />
                      </Field>
                      {(team || player) && (
                        <Button variant="ghost" onClick={() => setParams({ team: null, player: null })}>
                          <X /> Clear team and player
                        </Button>
                      )}
                    </div>
                    {go}
                  </div>
                </>
              )}
              {kind === "question" && status.data && engine !== "claude" && (
                <p className="border-[1.5px] border-dashed border-line px-5 py-4 text-pretty text-muted-foreground">
                  {PUBLIC_DEMO
                    ? "Only the AI can answer your own questions, and this public demo is not connected to it, because every answer costs money. The project video shows the AI at work. Team, player and matchup reports also work without it."
                    : "Only an AI can answer your own questions, and none is connected. The README explains how to connect one. Team, player and matchup reports also work without it."}
                </p>
              )}
              {kind !== "question" && engine === "claude" && (
                <TextField label="Focus (optional)" value={focus} onChange={setFocus} rows={3} placeholder="For example: We expect Haven and Lotus. Focus on their defensive setups and Operator use." />
              )}
              {(kind !== "question" || !status.data) && <div className={cn("min-w-0 wide:col-start-2", kind !== "compare" && "wide:row-span-2 wide:row-start-1")}>{go}</div>}
            </div>
          </Section>

          {current ? (
            <RunView key={current.id} top={page} run={current} onPause={setPaused} onStop={stop} onRetry={start} onSave={() => save(current)} onShow={screen?.id === current.id ? () => setScreen({ ...screen, open: true }) : undefined} />
          ) : (
            <>
              {run?.result && (
                <div className="no-print mt-8 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 bg-card px-5 py-3.5 text-sm">
                  <span className="min-w-0">
                    Your last report, <b>{run.result.report.title}</b>, was made for another choice or other filters.
                  </span>
                  <Button size="sm" variant="outline" onClick={() => setParams(run.choice)}>
                    Show it again
                  </Button>
                </div>
              )}
              <HowItWorks />
            </>
          )}
        </div>
      </PageBody>
    </Sections>
  );
}

/* ───────────── the form ───────────── */

/** What kind of report. The chosen one is a white block, like every choice that is on. */
function KindChoice({ value, onChange }: { value: ReportKind; onChange: (kind: ReportKind) => void }) {
  return (
    <div role="radiogroup" aria-label="Report type" className="grid grid-cols-4 gap-0.5 max-[1199px]:grid-cols-2">
      {REPORT_KINDS.map(({ kind, icon: Icon, name, about }) => {
        const on = kind === value;
        return (
          <button key={kind} type="button" role="radio" aria-checked={on} onClick={() => onChange(kind)} className={cn("flex min-h-13 flex-col items-start gap-1.5 px-4 py-3 text-left focus-visible:z-10 phone:justify-center wide:min-h-24 wide:py-4", on ? "bg-foreground text-ink" : "bg-card hover:bg-accent")}>
            <span className="flex items-center gap-2.5 text-lg leading-tight font-bold phone:text-base">
              <Icon className="size-5 shrink-0 phone:size-4.5" strokeWidth={2.2} aria-hidden />
              {name}
            </span>
            <span className={cn("text-sm text-pretty phone:hidden", !on && "text-muted-foreground")}>{about}</span>
          </button>
        );
      })}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {/* The control inside has its own name for screen readers. */}
      <span className="text-sm font-semibold" aria-hidden>
        {label}
      </span>
      <div className="flex min-w-0">{children}</div>
    </div>
  );
}

function TextField({ label, value, onChange, rows, placeholder, describedBy }: { label: string; value: string; onChange: (v: string) => void; rows: number; placeholder: string; describedBy?: string }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} maxLength={1500} rows={rows} placeholder={placeholder} aria-describedby={describedBy} />
    </div>
  );
}

/** Who writes the report, and what leaves this computer when it is the AI. Without `onChange` there is nothing to choose. */
function Engines({ status, engine, onChange, gate }: { status: S["AssistantStatus"]; engine: Engine; onChange: ((engine: Engine) => void) | undefined; gate: Gate }) {
  const ai = engine === "claude";
  return (
    <div className="flex flex-col gap-3">
      {status.mode === "claude" && onChange ? (
        <Field label="Written by">
          <Segmented
            label="Written by"
            value={engine}
            onChange={onChange}
            className="[&_button]:h-9"
            options={[
              ["claude", ENGINE.claude],
              ["template", ENGINE.template],
            ]}
          />
        </Field>
      ) : (
        <Flag tone="plain" sign="check">
          Written by: {ENGINE[engine]}
        </Flag>
      )}
      {ai && gate.needed && <AccessCode gate={gate} />}
      <p className="max-w-xl text-sm text-pretty text-muted-foreground">{aboutEngine(status, ai, gate)}</p>
    </div>
  );
}

function aboutEngine(status: S["AssistantStatus"], ai: boolean, gate: Gate): string {
  if (gate.needed) {
    if (!ai) return "Fixed rules put the report together from the same statistics, without AI. The AI of this demo needs an access code, because every AI report costs money.";
    if (gate.locked) return "Every AI report costs money, so the AI of this demo opens with a code. Judges find it in the testing instructions. The project video shows the AI at work.";
    if (gate.left === 0) return "All AI reports of this demo are used up. The offline rules still write team, player and matchup reports.";
    return status.data_notice;
  }
  if (PUBLIC_DEMO) return "This public demo is not connected to the AI service, because every AI report costs money. Fixed rules put the reports together from the same statistics. The project video shows the AI at work.";
  if (status.mode !== "claude") return "No AI is connected, so reports are put together by fixed rules from the same statistics. Nothing leaves this computer. The README explains how to connect an AI.";
  return ai ? status.data_notice : "The rules put the report together from the same statistics. Nothing leaves this computer.";
}

/** The lock of the AI in the public demo, or what is left behind it. */
function AccessCode({ gate }: { gate: Gate }) {
  const id = useId();
  const [entered, setEntered] = useState("");
  const code = entered.trim();
  const place = useRef<HTMLDivElement>(null);
  return (
    <div ref={place} tabIndex={-1} className="outline-none">
      {gate.locked ? (
        <form
          className="flex flex-col gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            // The field goes away with the right code, and the focus stays here.
            if (code && !gate.checking) gate.unlock(code, () => place.current?.focus({ preventScroll: true }));
          }}
        >
          <Label htmlFor={id}>Access code</Label>
          <div className="flex max-w-sm gap-2">
            <Input id={id} value={entered} onChange={(e) => setEntered(e.target.value)} maxLength={200} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={!!gate.problem} aria-describedby={gate.problem ? `${id}-problem` : undefined} />
            <Button type="submit" variant="outline" disabled={!code || gate.checking}>
              {gate.checking ? <Loader2 className="animate-spin" /> : <LockOpen />} Unlock
            </Button>
          </div>
          {gate.problem && (
            <p id={`${id}-problem`} role="alert" className="text-sm">
              <Flag tone="bad" sign="cross">
                {gate.problem}
              </Flag>
            </p>
          )}
        </form>
      ) : (
        <p role="status">
          {gate.left === 0 ? (
            <Flag tone="warn" sign="caution">
              No AI reports are left
            </Flag>
          ) : (
            <Flag tone="good" sign="check">
              The AI is open{gate.left !== undefined && `: ${plural(gate.left, "report")} left`}
            </Flag>
          )}
        </p>
      )}
    </div>
  );
}

/* ───────────── while there is no report ───────────── */


const HOW: { tone: FlagTone; sign: FlagSign; title: string; body: string }[] = [
  {
    tone: "plain",
    sign: "play",
    title: "Reads the statistics",
    body: "Team, player, matchup, map, utility, Operator and match numbers for the current filters, each rate next to its sample size.",
  },
  {
    tone: "plain",
    sign: "eye",
    title: "Separates what the data shows…",
    body: "An observation states a figure with its sample. Strengths and weaknesses are the numbers that are clearly different from the average of the team's own circuit.",
  },
  {
    tone: "open",
    sign: "flask",
    title: "…from what it may mean",
    body: "A hypothesis is an interpretation to check on video, never a fact. What the data cannot answer is listed instead of guessed.",
  },
  {
    tone: "good",
    sign: "check",
    title: "Compares the figures",
    body: "Figures are compared with the data, except whole numbers up to 10, and any that do not match are listed. A match shows that the figure exists in the data, not that the sentence is right.",
  },
];

function HowItWorks() {
  return (
    <Section id="how" label="How it works" title="How a report is made" className="no-print" aside={<p>The same four steps for every report. The signs are the ones that stand in the report.</p>}>
      <ol className="grid grid-cols-4 gap-x-(--g) gap-y-7 max-[1199px]:grid-cols-2 phone:grid-cols-1">
        {HOW.map((it) => (
          <li key={it.title} className="border-t border-line pt-3.5">
            <Flag tone={it.tone} sign={it.sign} className="items-start text-base">
              {it.title}
            </Flag>
            <p className="mt-2 text-sm text-pretty text-muted-foreground">{it.body}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/* ───────────── a run and its report ───────────── */

type Controls = { onPause: (paused: boolean) => void; onStop: () => void; onRetry: () => void; /** Opens the analysis again. */ onShow: (() => void) | undefined };

function RunView({ run, top, onSave, ...controls }: { run: AssistantRun; top: RefObject<HTMLDivElement | null>; onSave: () => Promise<void> } & Controls) {
  const r = run.result;
  const finished = !!r;
  const meta = r && { source: r.source, createdAt: r.created_at, scopeText: r.scope_text, question: r.params.question as string | null };
  // The button is above, so the log and then the finished report would stay out of sight.
  useEffect(() => {
    top.current?.scrollIntoView({ block: "start" });
  }, [finished, top]);
  return (
    <div ref={top} tabIndex={-1} className="mt-[clamp(3rem,5vw,5.25rem)] scroll-mt-[calc(var(--below-header)-1rem)] outline-none print:mt-0">
      {r ? (
        <>
          <ScoutingReportView
            report={r.report}
            grounding={r.grounding}
            meta={meta!}
            actions={
              <>
                <ReportActions title={r.report.title} markdown={r.markdown} sheets={{ report: r.report, meta: meta!, grounding: r.grounding, kind: r.kind, subjectId: r.subject_id }}>
                  {!PUBLIC_DEMO && <SaveButton saving={run.saving} onSave={onSave} />}
                </ReportActions>
                {run.saving?.state === "failed" && (
                  <div role="alert">
                    <Flag tone="bad" sign="cross">
                      The report could not be saved: {run.saving.message}
                    </Flag>
                  </div>
                )}
              </>
            }
          />
          <Section id="made" label="How it was made" title="How this report was made" className="no-print">
            <div className="halves items-start gap-y-9">
              <RunLog run={run} />
              {r.usage && <Usage usage={r.usage} turns={r.turns} toolCalls={r.tool_calls} />}
            </div>
          </Section>
        </>
      ) : (
        <Section id="run" label="Progress" title={rests(run) ? "The report is paused" : RUN_TITLE[run.phase]} className="no-print" aside={<RunText run={run} {...controls} />}>
          <RunLog run={run} />
        </Section>
      )}
    </div>
  );
}

const RUN_TITLE: Record<AssistantRun["phase"], string> = { running: "Working on the report", done: "Report finished", error: "The report could not be generated", cancelled: "The run was stopped" };

/** The reader has paused the AI. */
const rests = (run: AssistantRun) => run.phase === "running" && run.engine === "claude" && run.pausedAt !== undefined;

function RunText({ run, onPause, onStop, onRetry, onShow }: { run: AssistantRun } & Controls) {
  const ai = run.engine === "claude";
  const paused = rests(run);
  if (run.phase === "running")
    return (
      <>
        <p>
          {!ai
            ? "The rules are putting the report together. This takes a few seconds."
            : !paused
              ? "The AI is reading the data and writing the report. This usually takes one to two minutes. Leaving this page, or changing the choice or the filters, stops the run."
              : run.waits
                ? `The AI waits. It uses no credit until you go on.${PUBLIC_DEMO ? " In this demo, a run ends after about five minutes, pauses included." : ""}`
                : "The AI finishes the step that it is doing, so that it is not lost. Then it waits."}
        </p>
        <div className="mt-1 flex flex-wrap gap-2 text-foreground">
          {ai && (
            <Button size="sm" variant={paused ? "default" : "outline"} onClick={() => onPause(!paused)}>
              {paused ? <Play /> : <Pause />} {paused ? "Go on" : "Pause"}
            </Button>
          )}
          {ai && (
            <Button size="sm" variant="outline" onClick={onStop}>
              <Square /> Stop
            </Button>
          )}
          {onShow && (
            <Button size="sm" variant="outline" onClick={onShow}>
              <Maximize2 /> Show the analysis
            </Button>
          )}
        </div>
      </>
    );
  const stopped = run.phase === "cancelled";
  return (
    <div role={stopped ? undefined : "alert"} className="flex flex-col items-start gap-3">
      {stopped ? (
        <p>
          The run was stopped before the report was finished.
          {ai && " The AI was stopped with it, so it uses no more credit."}
          {/* The functions of the public demo share no memory, so there the steps can be lost. */}
          {ai && !PUBLIC_DEMO && run.steps.some((s) => s.kind === "tool") && " Run it again, and it goes on from the finished steps."}
        </p>
      ) : (
        <Flag tone="bad" sign="cross" className="items-start text-base text-foreground">
          {run.error}
        </Flag>
      )}
      <StartButton size="sm" variant="outline" onStart={onRetry} className="text-foreground">
        {stopped ? "Run again" : "Try again"}
      </StartButton>
    </div>
  );
}

/** Puts the report into the list of saved reports. After that it is the link to it. */
function SaveButton({ saving, onSave }: { saving: Saving | undefined; onSave: () => Promise<void> }) {
  return (
    <>
      {saving?.state === "saved" ? (
        <Button asChild size="sm" variant="secondary">
          <ScopedLink href={`/reports?id=${saving.id}`} className="work work-arrived">
            <CheckMark /> Saved: open it
          </ScopedLink>
        </Button>
      ) : (
        <WorkButton className={buttonVariants({ size: "sm" })} icon={<Save />} work={onSave}>
          Save to reports
        </WorkButton>
      )}
      <span role="status" className="sr-only">
        {saving?.state === "saved" ? "Report saved" : ""}
      </span>
    </>
  );
}

type StepState = "running" | "paused" | "done" | "failed" | "stopped";
const STEP: Record<StepState, { mark: ReactNode; className: string; text: string }> = {
  running: { mark: <Loader2 className="size-3.5 animate-spin" strokeWidth={2.6} />, className: "bg-foreground text-ink", text: "Running" },
  paused: { mark: <Pause className="size-3" strokeWidth={2.6} />, className: "bg-foreground text-ink", text: "Paused" },
  done: { mark: <Check className="size-3.5" strokeWidth={2.6} />, className: "bg-muted text-foreground", text: "Done" },
  failed: { mark: <X className="size-3.5" strokeWidth={2.6} />, className: "bg-bad text-ink", text: "Failed" },
  stopped: { mark: <Square className="size-3" strokeWidth={2.6} />, className: "ring-1 ring-line ring-inset text-muted-foreground", text: "Stopped" },
};
const OPEN_STEP: Record<AssistantRun["phase"], StepState> = { running: "running", done: "done", error: "failed", cancelled: "stopped" };

/** A step that was still open when the run ended shares the fate of the run. */
function stepState(s: Step, last: boolean, run: AssistantRun): StepState {
  if (s.status === "error") return "failed";
  const open = s.kind === "tool" ? s.status === "running" : last;
  return !open ? "done" : run.waits ? "paused" : OPEN_STEP[run.phase];
}

const PHASE: Record<AssistantRun["phase"], string> = { running: "Working on it…", done: "Report finished.", error: "The run failed.", cancelled: "The run was stopped." };

/** Every step of the run with the time it took, and the clock of the whole run. */
function RunLog({ run }: { run: AssistantRun }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (run.phase !== "running") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [run.phase]);
  // The AI repeats a message when it starts another round of reading.
  const steps = run.steps.filter((s, i, all) => s.kind === "tool" || s.label !== all[i + 1]?.label);
  return (
    <Panel title="Run log" description={`Written by: ${ENGINE[run.engine]}`} action={<span className="type-figure text-[2.25rem] tabular">{elapsed(run, now).toFixed(1)} s</span>}>
      <ol>
        {steps.map((s, i) => {
          const { mark, className, text } = STEP[stepState(s, i === steps.length - 1, run)];
          return (
            <li key={s.key} className="grid min-h-10 grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-3 border-t border-border py-2 text-sm first:border-t-0">
              <span className={cn("grid size-5 place-items-center", className)} aria-hidden>
                {mark}
              </span>
              <span className="min-w-0 break-words">
                <span className="sr-only">{text}: </span>
                <span className={cn(s.kind === "status" && "text-muted-foreground")}>{s.label}</span>
                {s.error && <span className="block text-xs text-muted-foreground">{s.error}</span>}
              </span>
              {s.ms !== undefined && <span className="tabular text-xs text-muted-foreground">{s.ms < 1000 ? `${s.ms} ms` : `${(s.ms / 1000).toFixed(1)} s`}</span>}
            </li>
          );
        })}
      </ol>
      <p role="status" className="border-t border-border pt-2.5 text-sm text-muted-foreground">
        {rests(run) ? doingNow(run, "report") + "." : PHASE[run.phase]}
      </p>
    </Panel>
  );
}

function Usage({ usage, turns, toolCalls }: { usage: S["TokenUsage"]; turns: number; toolCalls: number }) {
  const { input_tokens: fresh, cache_creation_input_tokens: written, cache_read_input_tokens: read, output_tokens: output } = usage;
  const row = "flex items-baseline justify-between gap-4 border-t border-border py-2 first:border-t-0";
  return (
    <Panel title="AI usage" description="For this report, all finished steps together">
      <dl className="text-sm">
        <div className={row}>
          <dt>Steps / data requests</dt>
          <dd className="type-figure text-[1.375rem]">
            {num(turns)} / {num(toolCalls)}
          </dd>
        </div>
        {/* The API reports input in three parts; with prompt caching most of it is cache writes and reads. */}
        <div className={row}>
          <dt>Input tokens</dt>
          <dd className="type-figure text-[1.375rem]">{num(fresh + written + read)}</dd>
        </div>
        <div className={cn(row, "text-muted-foreground")}>
          <dt className="pl-4">written to cache</dt>
          <dd className="tabular">{num(written)}</dd>
        </div>
        <div className={cn(row, "text-muted-foreground")}>
          <dt className="pl-4">read from cache</dt>
          <dd className="tabular">{num(read)}</dd>
        </div>
        <div className={row}>
          <dt>Output tokens</dt>
          <dd className="type-figure text-[1.375rem]">{num(output)}</dd>
        </div>
      </dl>
    </Panel>
  );
}
