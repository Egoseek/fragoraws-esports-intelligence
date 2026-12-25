"use client";

import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import {
  Bot,
  Check,
  CircleAlert,
  CircleStop,
  Cpu,
  Database,
  Eye,
  FlaskConical,
  Loader2,
  MessageSquareText,
  Save,
  ShieldCheck,
  ShieldHalf,
  Square,
  Swords,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ScopedLink } from "@/components/domain/links";
import { PlayerPicker } from "@/components/domain/player-picker";
import { GROUNDING_INFO, GroundingSummary, OFFLINE_RULES, ReportActions, ScoutingReportView } from "@/components/domain/scouting-report";
import { TeamPicker } from "@/components/domain/team-picker";
import { Pill } from "@/components/kit/badges";
import { Panel } from "@/components/kit/panel";
import { Segmented } from "@/components/kit/segmented";
import { ErrorState } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, type Params, type S } from "@/lib/api";
import { runAssistant, useAssistantStatus, type ReportKind, type RunBody, type RunEvent, type RunResult } from "@/lib/assistant";
import { date, mapName, num } from "@/lib/format";
import { usePageTitle } from "@/lib/page-title";
import { useFilters } from "@/lib/queries";
import { useScope, type Scope } from "@/lib/scope";
import { circuitName, homeTeams } from "@/lib/teams";
import { cn } from "@/lib/utils";

const KINDS: ReportKind[] = ["team", "player", "compare", "question"];
const MIN_QUESTION = 8;
const LOST = "The connection to the API was lost before the report was finished.";
const SUGGESTED = [
  "Which teams rely most on the Operator, and who are their snipers?",
  "Which maps favor attackers the most, and which teams do best on them?",
  "How do the top VCT teams differ in pistol and eco round results?",
  "Which players win the most opening duels relative to their role?",
];

type Engine = "claude" | "template";
const ENGINE: Record<Engine, { name: string; icon: LucideIcon }> = {
  claude: { name: "Claude", icon: Bot },
  template: { name: OFFLINE_RULES, icon: Cpu },
};

type Step = { key: string; kind: "status" | "tool"; label: string; status: "info" | "running" | "ok" | "error"; ms?: number; error?: string };
type Saving = { state: "saving" } | { state: "saved"; id: number } | { state: "failed"; message: string };
/** One run together with the choice it was started for. */
type Run = {
  id: number;
  /** The choice as page parameters, to bring it back, and as text, to compare it with the current one. */
  choice: Params;
  key: string;
  engine: Engine;
  model?: string | null;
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
      return { ...r, engine: e.data.mode ?? r.engine, model: e.data.model ?? r.model, steps: [...r.steps, step] };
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
  if (engine !== "claude") return "Questions need Claude.";
  return c.question.trim().length < MIN_QUESTION ? `Write at least ${MIN_QUESTION} characters.` : null;
}

export function AssistantView() {
  const { scope, params, searchParams, setParams } = useScope();
  const status = useAssistantStatus();
  const teams = useFilters().data?.teams ?? [];
  const qc = useQueryClient();
  const hintId = useId();

  const chosenTeam = searchParams.get("team") ?? undefined;
  const opponent = searchParams.get("team_b") ?? undefined;
  const player = searchParams.get("player") ?? undefined;
  const kindParam = searchParams.get("kind") as ReportKind;
  const kind: ReportKind = KINDS.includes(kindParam) ? kindParam : player && !chosenTeam ? "player" : "team";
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

  const GenerateIcon = running ? Loader2 : ENGINE[engine].icon;
  return (
    <div className="flex flex-col gap-4 print:block">
      <ModeBanner query={status} />

      <Panel className="no-print" title="New report" description="Choose what to scout. The filters at the top of the page (circuit, event, map, dates) decide which matches are used.">
        <div className="flex flex-col gap-3">
          <Segmented
            label="Report type"
            value={kind}
            onChange={pickKind}
            className="max-w-full flex-wrap"
            options={[
              ["team", <><ShieldHalf className="size-3.5" aria-hidden /> Team report</>],
              ["player", <><UserRound className="size-3.5" aria-hidden /> Player report</>],
              ["compare", <><Swords className="size-3.5" aria-hidden /> Matchup</>],
              ["question", <><MessageSquareText className="size-3.5" aria-hidden /> Ask a question</>],
            ]}
          />

          <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
            {kind === "team" && (
              <Field label="Team to scout">
                <TeamPicker label="Team to scout" value={team} onChange={(id) => setParams({ team: id })} placeholder="Choose a team" className="w-60" />
              </Field>
            )}
            {kind === "player" && (
              <Field label="Player to scout">
                <PlayerPicker value={player} onChange={(id) => setParams({ player: id })} placeholder="Choose a player" className="w-60" />
              </Field>
            )}
            {kind === "compare" && (
              <>
                <Field label="Our team">
                  <TeamPicker label="Our team" value={team} exclude={opponent} onChange={(id) => setParams({ team: id })} placeholder="Choose our team" className="w-52" />
                </Field>
                <Field label="Opponent">
                  <TeamPicker label="Opponent" value={opponent} exclude={team} onChange={(id) => setParams({ team_b: id })} placeholder="Choose the opponent" className="w-52" />
                </Field>
              </>
            )}
            {kind === "question" && engine === "claude" && (
              <>
                <Field label="About a team (optional)">
                  <TeamPicker label="About a team (optional)" value={team} onChange={(id) => setParams({ team: id })} placeholder="Any team" className="w-52" />
                </Field>
                <Field label="About a player (optional)">
                  <PlayerPicker value={player} teamId={team} onChange={(id) => setParams({ player: id })} placeholder="Any player" className="w-52" />
                </Field>
                {(team || player) && (
                  <Button variant="ghost" size="sm" onClick={() => setParams({ team: null, player: null })}>
                    <X /> Clear team and player
                  </Button>
                )}
              </>
            )}
            {claudeAvailable && (
              <Field label="Written by">
                <Segmented
                  label="Written by"
                  value={engine}
                  onChange={setPreferred}
                  className="h-8 items-center"
                  options={[
                    ["claude", <><Bot className="size-3.5" aria-hidden /> Claude</>],
                    ["template", <><Cpu className="size-3.5" aria-hidden /> {OFFLINE_RULES}</>],
                  ]}
                />
              </Field>
            )}
          </div>

          {kind === "question" && engine === "claude" && (
            <div className="flex flex-col gap-2">
              <TextField label="Your question" value={question} onChange={setQuestion} rows={3} placeholder="For example: How does Cloud9's attack side differ between Haven and Lotus?" describedBy={hint ? hintId : undefined} />
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTED.map((s) => (
                  <button key={s} type="button" onClick={() => setQuestion(s)} className="rounded-md bg-muted/60 px-2 py-1 text-left text-[11px] text-muted-foreground ring-1 ring-border hover:text-foreground">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {kind === "question" && engine !== "claude" && status.data && (
            <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
              Your own questions need Claude. The offline rules can only put together team, player and matchup reports.
            </p>
          )}
          {kind !== "question" && engine === "claude" && (
            <TextField label="Focus (optional)" value={focus} onChange={setFocus} rows={2} placeholder="For example: We expect Haven and Lotus. Focus on their defensive setups and Operator use." />
          )}

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border pt-3">
            <p className="min-w-0 text-[11px] text-muted-foreground">
              Current filters: <span className="text-foreground">{describeFilters(scope)}</span>
            </p>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {hint && (
                <span id={hintId} className="text-[11px] text-muted-foreground">
                  {hint}
                </span>
              )}
              {running && (
                <Button variant="outline" onClick={() => abort.current?.abort()}>
                  <Square /> Stop
                </Button>
              )}
              <Button onClick={start} disabled={!status.data || !!hint || running} aria-describedby={hint ? hintId : undefined}>
                <GenerateIcon className={cn(running && "animate-spin")} />
                {running ? "Generating…" : "Generate report"}
              </Button>
            </div>
          </div>
        </div>
      </Panel>

      {current ? (
        <RunView run={current} onRetry={start} onSave={() => save(current)} />
      ) : (
        <>
          {run?.result && (
            <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs ring-1 ring-border">
              <span className="min-w-0">
                Your last report, <span className="font-medium">{run.result.report.title}</span>, was made for another choice or other filters.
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
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {/* The control inside has its own name for screen readers. */}
      <span className="text-[11px] text-muted-foreground" aria-hidden>
        {label}
      </span>
      {children}
    </div>
  );
}

function TextField({ label, value, onChange, rows, placeholder, describedBy }: { label: string; value: string; onChange: (v: string) => void; rows: number; placeholder: string; describedBy?: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} maxLength={1500} rows={rows} placeholder={placeholder} aria-describedby={describedBy} className="text-sm" />
    </div>
  );
}

const code = "rounded bg-muted px-1 py-px text-[11px]";

function ModeBanner({ query }: { query: UseQueryResult<S["AssistantStatus"], Error> }) {
  const status = query.data;
  if (!status) return query.error ? <ErrorState error={query.error} onRetry={() => query.refetch()} className="no-print" /> : <Skeleton className="h-[72px] rounded-xl" />;
  const claude = status.mode === "claude";
  const { name, icon: Icon } = ENGINE[status.mode];
  return (
    <div className={cn("no-print flex items-start gap-3 rounded-xl px-4 py-3 ring-1", claude ? "bg-primary/[0.06] ring-primary/25" : "bg-card ring-border")}>
      <div className={cn("grid size-9 shrink-0 place-items-center rounded-lg", claude ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
        <Icon className="size-5" aria-hidden />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {claude ? "Claude is connected" : name}
          {claude && <Pill>{status.model}</Pill>}
        </div>
        <p className="mt-1 max-w-4xl text-xs text-pretty text-muted-foreground">
          {claude ? (
            status.data_notice
          ) : (
            <>
              Claude is not connected, so reports are put together by fixed rules from the same statistics. Nothing leaves this computer. To connect Claude, run <code className={code}>ant auth login</code> or set{" "}
              <code className={code}>ANTHROPIC_API_KEY</code> in <code className={code}>.env</code>, then restart the API.
            </>
          )}
        </p>
      </div>
    </div>
  );
}

const HOW: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: Database,
    title: "Reads the statistics",
    body: "Team, player, matchup, map, utility, Operator and match numbers for the current filters, each rate next to its sample size.",
  },
  {
    icon: Eye,
    title: "Separates what the data shows…",
    body: "An observation states a figure with its sample. Strengths and weaknesses are the numbers that are clearly different from the average of the team's own circuit.",
  },
  {
    icon: FlaskConical,
    title: "…from what it may mean",
    body: "A hypothesis is an interpretation to check on video, never a fact. What the data cannot answer is listed instead of guessed.",
  },
  {
    icon: ShieldCheck,
    title: "Compares the figures",
    body: "Figures are compared with the data, except whole numbers up to 10, and any that do not match are listed. A match shows that the figure exists in the data, not that the sentence is right.",
  },
];

function HowItWorks() {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {HOW.map((it) => (
        <div key={it.title} className="rounded-xl bg-card p-4 ring-1 ring-border">
          <it.icon className="size-4 text-primary" aria-hidden />
          <div className="mt-2 text-sm font-medium">{it.title}</div>
          <p className="mt-1 text-xs text-pretty text-muted-foreground">{it.body}</p>
        </div>
      ))}
    </div>
  );
}

/* ───────────── a run and its report ───────────── */

function RunView({ run, onRetry, onSave }: { run: Run; onRetry: () => void; onSave: () => void }) {
  const r = run.result;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_320px] print:block">
      <Panel
        className="print:ring-0"
        action={
          r && (
            <ReportActions title={r.report.title} markdown={r.markdown}>
              <SaveButton saving={run.saving} onSave={onSave} />
            </ReportActions>
          )
        }
        footer={
          run.saving?.state === "failed" ? (
            <span role="alert" className="text-bad">
              The report could not be saved: {run.saving.message}
            </span>
          ) : undefined
        }
      >
        {r ? (
          <ScoutingReportView
            report={r.report}
            grounding={r.grounding}
            meta={{ source: r.source, model: r.model, servedBy: r.served_by, createdAt: r.created_at, scopeText: r.scope_text, question: r.params.question as string | null }}
          />
        ) : run.phase === "running" ? (
          <ReportSkeleton engine={run.engine} />
        ) : (
          <RunProblem run={run} onRetry={onRetry} />
        )}
      </Panel>

      {/* Phones: the progress comes first while there is no report to read yet. */}
      <div className={cn("no-print flex min-w-0 flex-col gap-4", !r && "max-xl:order-first")}>
        <RunLog run={run} />
        {r && (
          <Panel title="Figure check" info={GROUNDING_INFO}>
            <GroundingSummary g={r.grounding} />
          </Panel>
        )}
        {r?.usage && <Usage usage={r.usage} turns={r.turns} toolCalls={r.tool_calls} />}
      </div>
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
            <Check /> Saved · open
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
const STEP: Record<StepState, { icon: LucideIcon; className: string; text: string }> = {
  running: { icon: Loader2, className: "animate-spin text-primary", text: "Running" },
  done: { icon: Check, className: "text-good", text: "Done" },
  failed: { icon: CircleAlert, className: "text-bad", text: "Failed" },
  stopped: { icon: CircleStop, className: "text-muted-foreground", text: "Stopped" },
};
const OPEN_STEP: Record<Run["phase"], StepState> = { running: "running", done: "done", error: "failed", cancelled: "stopped" };

/** A step that was still open when the run ended shares the fate of the run. */
function stepState(s: Step, last: boolean, phase: Run["phase"]): StepState {
  if (s.status === "error") return "failed";
  const open = s.kind === "tool" ? s.status === "running" : last;
  return open ? OPEN_STEP[phase] : "done";
}

const PHASE: Record<Run["phase"], string> = { running: "Working on it…", done: "Report finished.", error: "The run failed.", cancelled: "The run was stopped." };

function RunLog({ run }: { run: Run }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (run.phase !== "running") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [run.phase]);
  const elapsed = Math.max(0, (run.finishedAt ?? now) - run.startedAt) / 1000;
  // Claude repeats a message when it starts another round of reading.
  const steps = run.steps.filter((s, i, all) => s.kind === "tool" || s.label !== all[i + 1]?.label);
  return (
    <Panel title="Run log" action={<span className="tabular text-[11px] text-muted-foreground">{elapsed.toFixed(1)} s</span>} description={run.model ? `${ENGINE[run.engine].name} · ${run.model}` : ENGINE[run.engine].name}>
      <ol className="flex flex-col gap-1.5 text-xs">
        {steps.map((s, i) => {
          const { icon: Icon, className, text } = STEP[stepState(s, i === steps.length - 1, run.phase)];
          return (
            <li key={s.key} className="flex items-start gap-2">
              <Icon className={cn("mt-px size-3.5 shrink-0", className)} aria-hidden />
              <div className="min-w-0 flex-1 break-words">
                <span className="sr-only">{text}: </span>
                <span className={cn(s.kind === "status" && "text-muted-foreground")}>{s.label}</span>
                {s.error && <div className="text-[11px] text-bad">{s.error}</div>}
              </div>
              {s.ms !== undefined && <span className="tabular text-[11px] text-muted-foreground">{s.ms < 1000 ? `${s.ms} ms` : `${(s.ms / 1000).toFixed(1)} s`}</span>}
            </li>
          );
        })}
      </ol>
      <p role="status" className={cn("text-xs text-muted-foreground", steps.length > 0 && "mt-2.5 border-t border-border pt-2.5")}>
        {PHASE[run.phase]}
      </p>
    </Panel>
  );
}

function Usage({ usage, turns, toolCalls }: { usage: S["TokenUsage"]; turns: number; toolCalls: number }) {
  const { input_tokens: fresh, cache_creation_input_tokens: written, cache_read_input_tokens: read, output_tokens: output } = usage;
  return (
    <Panel title="Claude usage" description="For this report, all steps together">
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted-foreground">Steps / data requests</dt>
        <dd className="tabular text-right">
          {num(turns)} / {num(toolCalls)}
        </dd>
        {/* The API reports input in three parts; with prompt caching most of it is cache writes and reads. */}
        <dt className="text-muted-foreground">Input tokens</dt>
        <dd className="tabular text-right">{num(fresh + written + read)}</dd>
        <dt className="pl-3 text-muted-foreground">written to cache</dt>
        <dd className="tabular text-right text-muted-foreground">{num(written)}</dd>
        <dt className="pl-3 text-muted-foreground">read from cache</dt>
        <dd className="tabular text-right text-muted-foreground">{num(read)}</dd>
        <dt className="text-muted-foreground">Output tokens</dt>
        <dd className="tabular text-right">{num(output)}</dd>
      </dl>
    </Panel>
  );
}

function ReportSkeleton({ engine }: { engine: Engine }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <p className="text-xs text-pretty text-muted-foreground">
        {engine === "claude"
          ? "Claude is reading the data and writing the report. This usually takes one to two minutes. Leaving this page, or changing the choice or the filters, stops the run."
          : "The rules are putting the report together. This takes a few seconds."}
      </p>
      <Skeleton className="h-6 w-2/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-2 pt-2">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ))}
    </div>
  );
}

function RunProblem({ run, onRetry }: { run: Run; onRetry: () => void }) {
  if (run.phase === "cancelled")
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
        The run was stopped before the report was finished.
        <Button size="sm" variant="outline" onClick={onRetry}>
          Run again
        </Button>
      </div>
    );
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-2 rounded-lg border border-bad/30 bg-bad/5 px-6 py-8 text-center">
      <CircleAlert className="size-5 text-bad" aria-hidden />
      <div className="text-sm font-medium">The report could not be generated</div>
      <div className="max-w-md text-xs text-muted-foreground">{run.error}</div>
      <Button size="sm" variant="outline" onClick={onRetry} className="mt-1">
        Try again
      </Button>
    </div>
  );
}
