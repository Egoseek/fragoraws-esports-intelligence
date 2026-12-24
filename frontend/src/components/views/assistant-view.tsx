"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  Bot,
  Check,
  CircleAlert,
  Copy,
  Cpu,
  Download,
  Eye,
  FlaskConical,
  Loader2,
  MessageSquareText,
  Save,
  ShieldCheck,
  ShieldHalf,
  Sparkles,
  Square,
  Swords,
  UserRound,
  Wrench,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { GROUNDING_INFO, GroundingSummary, ScoutingReportView } from "@/components/domain/scouting-report";
import { PlayerPicker } from "@/components/domain/player-picker";
import { TeamPicker } from "@/components/domain/team-picker";
import { Pill } from "@/components/kit/badges";
import { Panel } from "@/components/kit/panel";
import { Segmented } from "@/components/kit/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, type S } from "@/lib/api";
import {
  downloadText,
  runAssistant,
  slugify,
  useAssistantStatus,
  type ReportKind,
  type RunBody,
  type RunEvent,
  type RunResult,
} from "@/lib/assistant";
import { mapName, num } from "@/lib/format";
import { useFilters } from "@/lib/queries";
import { useScope, type Scope } from "@/lib/scope";
import { cn } from "@/lib/utils";

const KINDS: ReportKind[] = ["team", "player", "compare", "question"];
const SUGGESTED = [
  "Which teams rely most on the Operator, and who are their snipers?",
  "Which maps favour attackers the most, and which teams do best on them?",
  "How do the top VCT teams differ in pistol and eco round results?",
  "Which players win the most opening duels relative to their role?",
];

type Step = { key: string; kind: "status" | "tool"; label: string; status: "info" | "running" | "ok" | "error"; ms?: number; error?: string };
type RunState = {
  phase: "idle" | "running" | "done" | "error" | "cancelled";
  steps: Step[];
  mode?: "claude" | "template";
  model?: string | null;
  result?: RunResult;
  error?: string;
  startedAt?: number;
  finishedAt?: number;
};

function reduce(r: RunState, e: RunEvent): RunState {
  switch (e.type) {
    case "status": {
      const step: Step = { key: `s${r.steps.length}`, kind: "status", label: e.data.message, status: "info" };
      return { ...r, mode: e.data.mode ?? r.mode, model: e.data.model ?? r.model, steps: [...r.steps, step] };
    }
    case "tool": {
      const t = e.data;
      const step: Step = { key: t.id, kind: "tool", label: t.label, status: t.status, ms: t.ms, error: t.error };
      const i = r.steps.findIndex((s) => s.key === t.id);
      const steps = i >= 0 ? r.steps.map((s, j) => (j === i ? step : s)) : [...r.steps, step];
      return { ...r, steps };
    }
    case "report":
      return { ...r, result: e.data, phase: "done", finishedAt: Date.now() };
    case "error":
      return { ...r, phase: "error", error: e.data.message, finishedAt: Date.now() };
    case "done":
      return r.phase === "running" ? { ...r, phase: "error", error: "The run ended without a report.", finishedAt: Date.now() } : r;
  }
}

function describeScope(scope: Scope, events?: S["EventOption"][]) {
  const parts = [{ all: "all circuits", vct: "VCT (Americas + Masters)", gc: "Game Changers" }[scope.circuit]];
  if (scope.event) parts.push(events?.find((e) => e.name === scope.event)?.name ?? scope.event);
  if (scope.date_from || scope.date_to) parts.push(`${scope.date_from ?? "start"} to ${scope.date_to ?? "latest"}`);
  if (scope.map) parts.push(mapName(scope.map));
  parts.push(scope.include_invalid ? "including invalid games" : "valid games only");
  return parts.join(", ");
}

export function AssistantView() {
  const { scope, searchParams, setParams } = useScope();
  const status = useAssistantStatus();
  const filters = useFilters();
  const qc = useQueryClient();

  const kindParam = searchParams.get("kind");
  const team = searchParams.get("team") ?? undefined;
  const teamB = searchParams.get("team_b") ?? undefined;
  const player = searchParams.get("player") ?? undefined;
  const kind: ReportKind = KINDS.includes(kindParam as ReportKind) ? (kindParam as ReportKind) : player && !team ? "player" : "team";

  const [question, setQuestion] = useState(() => searchParams.get("q") ?? "");
  const [focus, setFocus] = useState("");
  const [modePref, setModePref] = useState<"claude" | "template">("claude");
  const claudeAvailable = status.data?.mode === "claude";
  const mode: "claude" | "template" = claudeAvailable ? modePref : "template";

  const [run, setRun] = useState<RunState>({ phase: "idle", steps: [] });
  const [saved, setSaved] = useState<{ id: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const scopeText = describeScope(scope, filters.data?.events);
  const running = run.phase === "running";
  const ready =
    kind === "team" ? !!team
    : kind === "player" ? !!player
    : kind === "compare" ? !!team && !!teamB && team !== teamB
    : mode === "claude" && question.trim().length >= 8;

  async function start() {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const extra = mode === "claude" && focus.trim() ? focus.trim() : undefined;
    const body: RunBody = {
      kind,
      mode,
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
      ...(kind === "compare" && { team_id: team, team_b_id: teamB, question: extra }),
      ...(kind === "question" && { question: question.trim(), team_id: team ?? null, player_id: player ?? null }),
    };
    setSaved(null);
    setSaveError(null);
    setRun({ phase: "running", steps: [], startedAt: Date.now() });
    try {
      await runAssistant(body, (e) => setRun((r) => reduce(r, e)), ctrl.signal);
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        setRun((r) => (r.phase === "running" ? { ...r, phase: "cancelled", finishedAt: Date.now() } : r));
        return;
      }
      setRun((r) => ({ ...r, phase: "error", error: (e as Error).message, finishedAt: Date.now() }));
    }
  }

  async function save() {
    const r = run.result;
    if (!r) return;
    setSaving(true);
    setSaveError(null);
    try {
      const out = await api.post<S["ReportOut"]>("/reports", {
        title: r.report.title,
        kind: r.kind,
        subject_id: r.subject_id,
        params: r.params,
        report: r.report,
        grounding: r.grounding,
        source: r.source,
        model: r.served_by ?? r.model,
        scope_text: r.scope_text,
      } satisfies S["ReportIn"]);
      setSaved({ id: out.id });
      qc.invalidateQueries({ queryKey: ["/reports"] });
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ModeBanner status={status.data} loading={status.isLoading} />

      <Panel title="Brief" description="Choose what to scout. The global scope bar (circuit, event, map, dates) limits the data the assistant can see.">
        <div className="flex flex-col gap-3">
          <Segmented
            label="Report type"
            value={kind}
            onChange={(v) => setParams({ kind: v })}
            options={[
              ["team", <><ShieldHalf className="size-3.5" /> Team report</>],
              ["player", <><UserRound className="size-3.5" /> Player report</>],
              ["compare", <><Swords className="size-3.5" /> Matchup</>],
              ["question", <><MessageSquareText className="size-3.5" /> Ask a question</>],
            ]}
          />

          <div className="flex flex-wrap items-end gap-2">
            {kind === "team" && <Field label="Opponent"><TeamPicker value={team} onChange={(id) => setParams({ team: id })} className="w-60" /></Field>}
            {kind === "player" && (
              <Field label="Player"><PlayerPicker value={player} onChange={(id) => setParams({ player: id })} className="w-60" /></Field>
            )}
            {kind === "compare" && (
              <>
                <Field label="Team A"><TeamPicker value={team} exclude={teamB} onChange={(id) => setParams({ team: id })} className="w-52" /></Field>
                <span className="pb-2 text-xs text-muted-foreground">vs</span>
                <Field label="Team B"><TeamPicker value={teamB} exclude={team} onChange={(id) => setParams({ team_b: id })} placeholder="Select opponent" className="w-52" /></Field>
              </>
            )}
            {kind === "question" && (
              <>
                <Field label="Team context (optional)">
                  <TeamPicker value={team} onChange={(id) => setParams({ team: id })} placeholder="Any team" className="w-48" />
                </Field>
                <Field label="Player context (optional)">
                  <PlayerPicker value={player} teamId={team} onChange={(id) => setParams({ player: id })} placeholder="Any player" className="w-48" />
                </Field>
                {(team || player) && (
                  <Button variant="ghost" size="sm" onClick={() => setParams({ team: null, player: null })}>
                    <X /> Clear context
                  </Button>
                )}
              </>
            )}

            {claudeAvailable && (
              <Field label="Engine">
                <Segmented
                  label="Engine"
                  value={mode}
                  onChange={setModePref}
                  className="h-8 items-center"
                  options={[
                    ["claude", <><Bot className="size-3.5" /> Claude</>],
                    ["template", <><Cpu className="size-3.5" /> Template (offline)</>],
                  ]}
                />
              </Field>
            )}

            <div className="ml-auto flex items-center gap-2">
              {running ? (
                <Button variant="outline" onClick={() => abortRef.current?.abort()}>
                  <Square /> Stop
                </Button>
              ) : null}
              <Button onClick={start} disabled={!ready || running}>
                {running ? <Loader2 className="animate-spin" /> : <Sparkles />}
                {running ? "Generating…" : "Generate report"}
              </Button>
            </div>
          </div>

          {kind === "question" ? (
            mode === "claude" ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="question" className="text-xs text-muted-foreground">Your question</Label>
                <Textarea
                  id="question"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  maxLength={1500}
                  rows={3}
                  placeholder="e.g. How does Cloud9's attack side differ between Haven and Lotus?"
                  className="text-sm"
                />
                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTED.map((s) => (
                    <button key={s} type="button" onClick={() => setQuestion(s)} className="rounded-md bg-muted/60 px-2 py-1 text-left text-[11px] text-muted-foreground ring-1 ring-border hover:text-foreground">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
                Free-form questions need Claude: the template engine can only assemble team, player and matchup reports from fixed rules.
              </p>
            )
          ) : (
            mode === "claude" && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="focus" className="text-xs text-muted-foreground">Focus (optional)</Label>
                <Textarea
                  id="focus"
                  value={focus}
                  onChange={(e) => setFocus(e.target.value)}
                  maxLength={1500}
                  rows={2}
                  placeholder="e.g. We expect Haven and Lotus; focus on their defensive setups and Operator use."
                  className="text-sm"
                />
              </div>
            )
          )}

          <p className="text-[11px] text-muted-foreground">
            Scope: <span className="text-foreground">{scopeText}</span>
          </p>
        </div>
      </Panel>

      {run.phase === "idle" ? (
        <HowItWorks />
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Panel
            className="order-2 xl:order-1"
            action={
              run.result && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigator.clipboard.writeText(run.result!.markdown)}
                    title="Copy the report as Markdown"
                  >
                    <Copy /> Copy
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => downloadText(`${slugify(run.result!.report.title)}.md`, run.result!.markdown)}>
                    <Download /> .md
                  </Button>
                  {saved ? (
                    <Button asChild size="sm" variant="secondary">
                      <Link href={`/reports?id=${saved.id}`}>
                        <Check /> Saved · open
                      </Link>
                    </Button>
                  ) : (
                    <Button size="sm" onClick={save} disabled={saving}>
                      {saving ? <Loader2 className="animate-spin" /> : <Save />} Save to reports
                    </Button>
                  )}
                </div>
              )
            }
            footer={saveError ? <span className="text-bad">Could not save: {saveError}</span> : undefined}
          >
            {run.result ? (
              <ScoutingReportView
                report={run.result.report}
                meta={{ source: run.result.source, model: run.result.model, servedBy: run.result.served_by, createdAt: run.result.created_at, scopeText: run.result.scope_text }}
              />
            ) : run.phase === "running" ? (
              <ReportSkeleton mode={run.mode ?? mode} />
            ) : (
              <RunProblem run={run} onRetry={start} />
            )}
          </Panel>

          <div className="order-1 flex flex-col gap-4 xl:order-2">
            <RunLog run={run} />
            {run.result && (
              <Panel title="Grounding check" info={GROUNDING_INFO}>
                <GroundingSummary g={run.result.grounding} />
              </Panel>
            )}
            {run.result?.usage && (
              <Panel title="Model usage" description="This run, all turns combined">
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  <dt className="text-muted-foreground">Turns / tool calls</dt>
                  <dd className="tabular text-right">{run.result.turns} / {run.result.tool_calls}</dd>
                  {/* The API reports input in three parts; with prompt caching most of it is cache writes and reads. */}
                  <dt className="text-muted-foreground">Input tokens</dt>
                  <dd className="tabular text-right">
                    {num(
                      run.result.usage.input_tokens +
                        run.result.usage.cache_creation_input_tokens +
                        run.result.usage.cache_read_input_tokens,
                    )}
                  </dd>
                  <dt className="pl-3 text-muted-foreground">written to cache</dt>
                  <dd className="tabular text-right text-muted-foreground">{num(run.result.usage.cache_creation_input_tokens)}</dd>
                  <dt className="pl-3 text-muted-foreground">read from cache</dt>
                  <dd className="tabular text-right text-muted-foreground">{num(run.result.usage.cache_read_input_tokens)}</dd>
                  <dt className="text-muted-foreground">Output tokens</dt>
                  <dd className="tabular text-right">{num(run.result.usage.output_tokens)}</dd>
                </dl>
              </Panel>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function ModeBanner({ status, loading }: { status?: S["AssistantStatus"]; loading: boolean }) {
  if (loading || !status) return <Skeleton className="h-[80px] rounded-xl" />;
  const claude = status.mode === "claude";
  return (
    <div className={cn("flex flex-wrap items-start gap-3 rounded-xl px-4 py-3 ring-1", claude ? "bg-primary/[0.06] ring-primary/25" : "bg-card ring-border")}>
      <div className={cn("grid size-9 shrink-0 place-items-center rounded-lg", claude ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
        {claude ? <Bot className="size-5" aria-hidden /> : <Cpu className="size-5" aria-hidden />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {claude ? "Claude mode" : "Template mode: no Anthropic credentials found"}
          {claude && (
            <>
              <Pill>{status.model}</Pill>
              <Pill>effort {status.effort}</Pill>
              <Pill>{status.credential_source === "api_key" ? "API key" : "ant profile"}</Pill>
            </>
          )}
        </div>
        <p className="mt-1 max-w-4xl text-xs text-pretty text-muted-foreground">
          {claude ? (
            // How it works is in the cards below and the fallback setting on Reports & Settings; keep only what leaves the machine.
            status.data_notice
          ) : (
            <>
              Reports are assembled by fixed rules from the same statistics Claude would use, and nothing leaves this machine. To enable Claude, run{" "}
              <code className="rounded bg-muted px-1 py-px text-[11px]">ant auth login</code> (or set <code className="rounded bg-muted px-1 py-px text-[11px]">ANTHROPIC_API_KEY</code> in{" "}
              <code className="rounded bg-muted px-1 py-px text-[11px]">.env</code>) and restart the API.
            </>
          )}
        </p>
      </div>
    </div>
  );
}

function HowItWorks() {
  const items = [
    {
      icon: Wrench,
      title: "Reads the data through tools",
      body: "Team, player, matchup, map, utility, Operator and match tools return aggregated statistics for the current scope, each rate next to its sample size.",
    },
    {
      icon: Eye,
      title: "Separates what the data shows…",
      body: "Observations state a figure from the data with its sample. Team strengths and weaknesses are only called when they are statistically separated from the league.",
    },
    {
      icon: FlaskConical,
      title: "…from what it suggests",
      body: "Hypotheses are interpretations to verify in VOD review, never presented as facts. Data gaps are listed instead of guessed.",
    },
    {
      icon: ShieldCheck,
      title: "Checks every figure",
      body: "Each number in the finished report is matched against the values the tools returned during the run. Anything untraceable is flagged.",
    },
  ];
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {items.map((it) => (
        <div key={it.title} className="rounded-xl bg-card p-4 ring-1 ring-border">
          <it.icon className="size-4 text-primary" aria-hidden />
          <div className="mt-2 text-sm font-medium">{it.title}</div>
          <p className="mt-1 text-xs text-pretty text-muted-foreground">{it.body}</p>
        </div>
      ))}
    </div>
  );
}

function RunLog({ run }: { run: RunState }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (run.phase !== "running") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [run.phase]);
  const elapsed = run.startedAt ? ((run.phase === "running" ? now : run.finishedAt ?? now) - run.startedAt) / 1000 : 0;
  const steps = useMemo(() => run.steps.filter((s, i, all) => s.kind === "tool" || i === all.length - 1 || s.label !== all[i + 1]?.label), [run.steps]);
  return (
    <Panel
      title="Run log"
      action={<span className="tabular text-[11px] text-muted-foreground">{elapsed.toFixed(1)} s</span>}
      description={run.mode === "claude" ? `Claude · ${run.model ?? ""}` : run.mode === "template" ? "Template engine" : "Starting…"}
    >
      <ol className="flex flex-col gap-1.5 text-xs" aria-live="polite">
        {steps.map((s, i) => (
          <li key={s.key + i} className="flex items-start gap-2">
            <StepIcon s={s} last={i === steps.length - 1 && run.phase === "running"} />
            <div className="min-w-0 flex-1">
              <div className={cn("truncate", s.kind === "status" && "text-muted-foreground")}>{s.label}</div>
              {s.error && <div className="text-[11px] text-bad">{s.error}</div>}
            </div>
            {s.ms !== undefined && <span className="tabular text-[11px] text-muted-foreground">{s.ms < 1000 ? `${s.ms} ms` : `${(s.ms / 1000).toFixed(1)} s`}</span>}
          </li>
        ))}
        {run.phase === "cancelled" && <li className="text-muted-foreground">Stopped.</li>}
      </ol>
    </Panel>
  );
}

function StepIcon({ s, last }: { s: Step; last: boolean }) {
  if (s.status === "running" || (s.kind === "status" && last)) return <Loader2 className="mt-px size-3.5 shrink-0 animate-spin text-primary" aria-label="In progress" />;
  if (s.status === "error") return <CircleAlert className="mt-px size-3.5 shrink-0 text-bad" aria-label="Failed" />;
  if (s.kind === "tool") return <Check className="mt-px size-3.5 shrink-0 text-good" aria-label="Done" />;
  return <span aria-hidden className="mt-1.5 ml-1 size-1.5 shrink-0 rounded-full bg-border" />;
}

function ReportSkeleton({ mode }: { mode: "claude" | "template" }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Writing report">
      <p className="text-xs text-muted-foreground">
        {mode === "claude" ? "Claude is reading the data and writing the report. This usually takes under a minute or two." : "Assembling the report…"}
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

function RunProblem({ run, onRetry }: { run: RunState; onRetry: () => void }) {
  if (run.phase === "cancelled")
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
        Run stopped before the report was finished.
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
