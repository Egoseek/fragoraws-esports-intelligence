"use client";

import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { Check, Loader2, MessageSquareText, Save, ShieldHalf, Square, Swords, UserRound, X, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { MoreLink, ScopedLink } from "@/components/domain/links";
import { BoardPlayerField, PlayerPicker } from "@/components/domain/player-picker";
import { ReportList, useReports } from "@/components/domain/report-list";
import { OFFLINE_RULES, ReportActions, ScoutingReportView } from "@/components/domain/scouting-report";
import { BoardTeamField, TeamPicker } from "@/components/domain/team-picker";
import { Flag, type FlagSign, type FlagTone } from "@/components/kit/badges";
import { TitleBoard } from "@/components/kit/board";
import { Panel } from "@/components/kit/panel";
import { Section, Sections } from "@/components/kit/sections";
import { Segmented } from "@/components/kit/segmented";
import { ErrorState } from "@/components/kit/states";
import { Desk, PageBody } from "@/components/shell/desk";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, type Params, type S } from "@/lib/api";
import { runAssistant, useAssistantStatus, type ReportKind, type RunBody, type RunEvent, type RunResult } from "@/lib/assistant";
import { date, mapName, num } from "@/lib/format";
import { usePageTitle } from "@/lib/page-title";
import { useFilters, useOurs } from "@/lib/queries";
import { useScope, type Scope } from "@/lib/scope";
import { circuitName, homeTeams } from "@/lib/teams";
import { cn } from "@/lib/utils";

const KINDS: { kind: ReportKind; icon: LucideIcon; name: string; about: string }[] = [
  { kind: "team", icon: ShieldHalf, name: "Team report", about: "One team: strengths and weaknesses, maps, players." },
  { kind: "player", icon: UserRound, name: "Player report", about: "One player: habits, agents, sides, clutches." },
  { kind: "compare", icon: Swords, name: "Matchup", about: "Two teams: where they meet and what is clearly different." },
  { kind: "question", icon: MessageSquareText, name: "Ask a question", about: "Your own question about the matches in this app." },
];
const MIN_QUESTION = 8;
const LOST = "The connection to the API was lost before the report was finished.";
const SUGGESTED = [
  "Which teams rely most on the Operator, and who are their snipers?",
  "Which maps favor attackers the most, and which teams do best on them?",
  "How do the top VCT teams differ in pistol and eco round results?",
  "Which players win the most opening duels relative to their role?",
];

type Engine = "claude" | "template";
const ENGINE: Record<Engine, string> = { claude: "AI", template: OFFLINE_RULES };

type Step = { key: string; kind: "status" | "tool"; label: string; status: "info" | "running" | "ok" | "error"; ms?: number; error?: string };
type Saving = { state: "saving" } | { state: "saved"; id: number } | { state: "failed"; message: string };
/** One run together with the choice it was started for. */
type Run = {
  id: number;
  /** The choice as page parameters, to bring it back, and as text, to compare it with the current one. */
  choice: Params;
  key: string;
  engine: Engine;
  phase: "running" | "done" | "error" | "cancelled";
  steps: Step[];
  startedAt: number;
  finishedAt?: number;
  result?: RunResult;
  error?: string;
  saving?: Saving;
};

function finish(r: Run, phase: "done" | "error" | "cancelled", error?: string): Run {
  return { ...r, phase, error, finishedAt: Date.now() };
}

function reduce(r: Run, e: RunEvent): Run {
  switch (e.type) {
    case "status": {
      const step: Step = { key: `s${r.steps.length}`, kind: "status", label: e.data.message, status: "info" };
      return { ...r, engine: e.data.mode ?? r.engine, steps: [...r.steps, step] };
    }
    case "tool": {
      const t = e.data;
      const step: Step = { key: t.id, kind: "tool", label: t.label, status: t.status, ms: t.ms, error: t.error };
      const known = r.steps.some((s) => s.key === t.id);
      return { ...r, steps: known ? r.steps.map((s) => (s.key === t.id ? step : s)) : [...r.steps, step] };
    }
    case "report":
      return { ...finish(r, "done"), result: e.data };
    case "error":
      return finish(r, "error", e.data.message);
    default:
      return r;
  }
}

/** The current filters in words. A finished report carries the server's own version. */
function describeFilters(scope: Scope): string {
  const dates = [scope.date_from && `from ${date(scope.date_from)}`, scope.date_to && `to ${date(scope.date_to)}`].filter(Boolean).join(" ");
  return [circuitName(scope.circuit), scope.event, scope.map && `${mapName(scope.map)} only`, dates, scope.include_invalid ? "including invalid games" : "valid games only"].filter(Boolean).join(", ");
}

/** Cloud9's team in the opponent's circuit, otherwise its first team. */
function ownTeam(teams: S["TeamOption"][], opponent: string | undefined): string | undefined {
  const circuit = teams.find((t) => t.id === opponent)?.circuit;
  const own = homeTeams(teams).filter((t) => t.id !== opponent);
  return (own.find((t) => t.circuit === circuit) ?? own[0])?.id;
}

/** What a report still needs before it can be made, or null. */
function whatIsMissing(kind: ReportKind, engine: Engine, c: { team?: string; opponent?: string; player?: string; question: string }): string | null {
  if (kind === "team") return c.team ? null : "Choose a team.";
  if (kind === "player") return c.player ? null : "Choose a player.";
  if (kind === "compare") return !c.opponent ? "Choose the opponent." : !c.team ? "Choose our team." : c.team === c.opponent ? "Choose two different teams." : null;
  if (engine !== "claude") return "Questions need the AI.";
  return c.question.trim().length < MIN_QUESTION ? `Write at least ${MIN_QUESTION} characters.` : null;
}

export function AssistantView() {
  const { scope, params, searchParams, setParams } = useScope();
  const status = useAssistantStatus();
  const filters = useFilters().data;
  const teams = filters?.teams ?? [];
  const ours = useOurs();
  const qc = useQueryClient();
  const hintId = useId();

  const chosenTeam = searchParams.get("team") ?? undefined;
  const opponent = searchParams.get("team_b") ?? undefined;
  const player = searchParams.get("player") ?? undefined;
  const kindParam = searchParams.get("kind") as ReportKind;
  const kind: ReportKind = KINDS.some((k) => k.kind === kindParam) ? kindParam : player && !chosenTeam ? "player" : "team";
  // A matchup is prepared for our own team, so that one is filled in until another is chosen.
  const team = chosenTeam ?? (kind === "compare" ? ownTeam(teams, opponent) : undefined);

  const [question, setQuestion] = useState(() => searchParams.get("q") ?? "");
  const [focus, setFocus] = useState("");
  const [preferred, setPreferred] = useState<Engine>("claude");
  const claudeAvailable = status.data?.mode === "claude";
  const engine: Engine = claudeAvailable ? preferred : "template";

  const choice: Params = {
    ...params,
    kind,
    team: kind === "player" ? null : (team ?? null),
    team_b: kind === "compare" ? (opponent ?? null) : null,
    player: kind === "player" || kind === "question" ? (player ?? null) : null,
  };
  const key = JSON.stringify(choice);

  const [run, setRun] = useState<Run | null>(null);
  const abort = useRef<AbortController | null>(null);
  const runCount = useRef(0);
  // A report is only shown next to the choice and the filters it was made for.
  const current = run?.key === key ? run : null;
  const running = current?.phase === "running";
  const hint = status.data ? whatIsMissing(kind, engine, { team, opponent, player, question }) : null;
  usePageTitle(current?.result?.report.title ?? "AI Scouting Assistant");

  // Another choice, or leaving the page, ends the run.
  useEffect(() => () => abort.current?.abort(), [key]);

  /** Changes a run only while it is the latest one: a run that was stopped can still report something. */
  const change = (id: number, f: (r: Run) => Run) => setRun((r) => (r?.id === id ? f(r) : r));

  /** The team of a team report is usually the opponent, so it takes that place in a matchup, and back. */
  function pickKind(next: ReportKind) {
    if (next === kind) return;
    const own = homeTeams(teams).some((t) => t.id === chosenTeam);
    if (next === "compare" && chosenTeam && !own && !opponent) setParams({ kind: next, team: null, team_b: chosenTeam });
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

  async function start() {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    const id = ++runCount.current;
    const end = (phase: "error" | "cancelled", error?: string) => change(id, (r) => (r.phase === "running" ? finish(r, phase, error) : r));
    setRun({ id, choice, key, engine, phase: "running", steps: [], startedAt: Date.now() });
    try {
      await runAssistant(requestBody(), (e) => change(id, (r) => reduce(r, e)), ctrl.signal);
      // Every run ends with a report or an error, so one that is still open here was cut off.
      end("error", LOST);
    } catch (e) {
      if ((e as Error).name === "AbortError") end("cancelled");
      else end("error", e instanceof ApiError ? e.message : LOST);
    }
  }

  async function save({ id, result }: Run) {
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
      <Engines query={status} engine={engine} onChange={setPreferred} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button size="lg" onClick={start} disabled={!status.data || !!hint || running} aria-describedby={hint ? hintId : undefined}>
          {running && <Loader2 className="animate-spin" />}
          {running ? "Generating…" : "Generate report"}
        </Button>
        {running && (
          <Button size="lg" variant="outline" onClick={() => abort.current?.abort()}>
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
  const toneOf = (teamId: string | null | undefined) => (ours.has(teamId ?? "") ? "us" : "them");
  return (
    <Sections>
      <TitleBoard title="Scouting Assistant" className="no-print">
        <p>
          Reports on a team, a player or a matchup, and answers to your own questions, built from the statistics in this app. Every finding is marked as an observation or a hypothesis. Figures are compared with the data, except whole numbers up to
          10, and any that do not match are listed.
        </p>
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
                    <BoardTeamField required label="Our team" tone="us" value={team} exclude={opponent} onChange={(id) => setParams({ team: id })} placeholder="Choose our team" />
                  </Field>
                  <Field label="Opponent">
                    <BoardTeamField label="Opponent" tone="them" value={opponent} exclude={team} onChange={(id) => setParams({ team_b: id })} placeholder="Choose the opponent" />
                  </Field>
                </>
              )}
              {kind === "question" && engine === "claude" && (
                <>
                  <div className="flex min-w-0 flex-col gap-3">
                    <TextField label="Your question" value={question} onChange={setQuestion} rows={3} placeholder="For example: How does Cloud9's attack side differ between Haven and Lotus?" describedBy={hint ? hintId : undefined} />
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
              {kind === "question" && engine !== "claude" && status.data && (
                <p className="border-[1.5px] border-dashed border-line px-5 py-4 text-pretty text-muted-foreground">Your own questions need the AI. The offline rules can only put together team, player and matchup reports.</p>
              )}
              {kind !== "question" && engine === "claude" && (
                <TextField label="Focus (optional)" value={focus} onChange={setFocus} rows={3} placeholder="For example: We expect Haven and Lotus. Focus on their defensive setups and Operator use." />
              )}
              {!(kind === "question" && engine === "claude") && <div className={cn("min-w-0 wide:col-start-2", kind !== "compare" && "wide:row-span-2 wide:row-start-1")}>{go}</div>}
            </div>
          </Section>

          {current ? (
            <RunView key={current.id} run={current} onRetry={start} onSave={() => save(current)} />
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
              <Saved />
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
      {KINDS.map(({ kind, icon: Icon, name, about }) => {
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

/** Who writes the report, and what leaves this computer when it is the AI. */
function Engines({ query, engine, onChange }: { query: UseQueryResult<S["AssistantStatus"], Error>; engine: Engine; onChange: (engine: Engine) => void }) {
  const status = query.data;
  if (!status) return query.error ? <ErrorState error={query.error} onRetry={() => query.refetch()} /> : <p className="min-h-24 text-sm text-muted-foreground">Checking the assistant…</p>;
  const connected = status.mode === "claude";
  return (
    <div className="flex flex-col gap-3">
      {connected ? (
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
          Written by: {ENGINE.template}
        </Flag>
      )}
      <p className="max-w-xl text-sm text-pretty text-muted-foreground">
        {!connected
          ? "No AI is connected, so reports are put together by fixed rules from the same statistics. Nothing leaves this computer. The README explains how to connect an AI."
          : engine === "claude"
            ? status.data_notice
            : "The rules put the report together from the same statistics. Nothing leaves this computer."}
      </p>
    </div>
  );
}

/* ───────────── while there is no report ───────────── */

/** The latest saved reports, so there is something to read without a new run. */
function Saved() {
  const reports = useReports().data;
  if (!reports?.length) return null;
  return (
    <Section
      id="saved"
      label="Saved reports"
      title="Saved reports"
      className="no-print"
      aside={
        <>
          <p>Finished reports that you kept. They open at once and stay on this computer.</p>
          <MoreLink href="/reports">All reports</MoreLink>
        </>
      }
    >
      <ReportList rows={reports.slice(0, 4)} limit={4} />
    </Section>
  );
}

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

function RunView({ run, onRetry, onSave }: { run: Run; onRetry: () => void; onSave: () => void }) {
  const top = useRef<HTMLDivElement>(null);
  const r = run.result;
  const finished = !!r;
  // The button is above, so the log and then the finished report would stay out of sight.
  useEffect(() => {
    top.current?.scrollIntoView({ block: "start" });
  }, [finished]);
  return (
    <div ref={top} className="mt-[clamp(3rem,5vw,5.25rem)] scroll-mt-[calc(var(--below-header)-1rem)] print:mt-0">
      {r ? (
        <>
          <ScoutingReportView
            report={r.report}
            grounding={r.grounding}
            meta={{ source: r.source, createdAt: r.created_at, scopeText: r.scope_text, question: r.params.question as string | null }}
            actions={
              <>
                <ReportActions title={r.report.title} markdown={r.markdown}>
                  <SaveButton saving={run.saving} onSave={onSave} />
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
        <Section id="run" label="Progress" title={RUN_TITLE[run.phase]} className="no-print" aside={<RunText run={run} onRetry={onRetry} />}>
          <RunLog run={run} />
        </Section>
      )}
    </div>
  );
}

const RUN_TITLE: Record<Run["phase"], string> = { running: "Working on the report", done: "Report finished", error: "The report could not be generated", cancelled: "The run was stopped" };

function RunText({ run, onRetry }: { run: Run; onRetry: () => void }) {
  if (run.phase === "running")
    return (
      <p>
        {run.engine === "claude"
          ? "The AI is reading the data and writing the report. This usually takes one to two minutes. Leaving this page, or changing the choice or the filters, stops the run."
          : "The rules are putting the report together. This takes a few seconds."}
      </p>
    );
  const stopped = run.phase === "cancelled";
  return (
    <div role={stopped ? undefined : "alert"} className="flex flex-col items-start gap-3">
      {stopped ? (
        <p>The run was stopped before the report was finished.</p>
      ) : (
        <Flag tone="bad" sign="cross" className="items-start text-base text-foreground">
          {run.error}
        </Flag>
      )}
      <Button size="sm" variant="outline" onClick={onRetry} className="text-foreground">
        {stopped ? "Run again" : "Try again"}
      </Button>
    </div>
  );
}

function SaveButton({ saving, onSave }: { saving: Saving | undefined; onSave: () => void }) {
  const busy = saving?.state === "saving";
  return (
    <>
      {saving?.state === "saved" ? (
        <Button asChild size="sm" variant="secondary">
          <ScopedLink href={`/reports?id=${saving.id}`}>
            <Check /> Saved: open it
          </ScopedLink>
        </Button>
      ) : (
        <Button size="sm" onClick={onSave} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Save />} Save to reports
        </Button>
      )}
      <span role="status" className="sr-only">
        {saving?.state === "saved" ? "Report saved" : ""}
      </span>
    </>
  );
}

type StepState = "running" | "done" | "failed" | "stopped";
const STEP: Record<StepState, { mark: ReactNode; className: string; text: string }> = {
  running: { mark: <Loader2 className="size-3.5 animate-spin" strokeWidth={2.6} />, className: "bg-foreground text-ink", text: "Running" },
  done: { mark: <Check className="size-3.5" strokeWidth={2.6} />, className: "bg-muted text-foreground", text: "Done" },
  failed: { mark: <X className="size-3.5" strokeWidth={2.6} />, className: "bg-bad text-ink", text: "Failed" },
  stopped: { mark: <Square className="size-3" strokeWidth={2.6} />, className: "ring-1 ring-line ring-inset text-muted-foreground", text: "Stopped" },
};
const OPEN_STEP: Record<Run["phase"], StepState> = { running: "running", done: "done", error: "failed", cancelled: "stopped" };

/** A step that was still open when the run ended shares the fate of the run. */
function stepState(s: Step, last: boolean, phase: Run["phase"]): StepState {
  if (s.status === "error") return "failed";
  const open = s.kind === "tool" ? s.status === "running" : last;
  return open ? OPEN_STEP[phase] : "done";
}

const PHASE: Record<Run["phase"], string> = { running: "Working on it…", done: "Report finished.", error: "The run failed.", cancelled: "The run was stopped." };

/** Every step of the run with the time it took, and the clock of the whole run. */
function RunLog({ run }: { run: Run }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (run.phase !== "running") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [run.phase]);
  const elapsed = Math.max(0, (run.finishedAt ?? now) - run.startedAt) / 1000;
  // The AI repeats a message when it starts another round of reading.
  const steps = run.steps.filter((s, i, all) => s.kind === "tool" || s.label !== all[i + 1]?.label);
  return (
    <Panel title="Run log" description={`Written by: ${ENGINE[run.engine]}`} action={<span className="type-figure text-[2.25rem] tabular">{elapsed.toFixed(1)} s</span>}>
      <ol>
        {steps.map((s, i) => {
          const { mark, className, text } = STEP[stepState(s, i === steps.length - 1, run.phase)];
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
        {PHASE[run.phase]}
      </p>
    </Panel>
  );
}

function Usage({ usage, turns, toolCalls }: { usage: S["TokenUsage"]; turns: number; toolCalls: number }) {
  const { input_tokens: fresh, cache_creation_input_tokens: written, cache_read_input_tokens: read, output_tokens: output } = usage;
  const row = "flex items-baseline justify-between gap-4 border-t border-border py-2 first:border-t-0";
  return (
    <Panel title="AI usage" description="For this report, all steps together">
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
