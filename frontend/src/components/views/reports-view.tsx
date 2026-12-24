"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Bot, Copy, Cpu, Database, Download, FileText, KeyRound, Loader2, Scale, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { GROUNDING_INFO, GroundingSummary, ScoutingReportView, SourceBadge } from "@/components/domain/scouting-report";
import { Pill } from "@/components/kit/badges";
import { DataTable } from "@/components/kit/data-table";
import { Panel } from "@/components/kit/panel";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { API_BASE, api, type S } from "@/lib/api";
import { KIND_LABEL, useAssistantStatus, type ReportKind } from "@/lib/assistant";
import { compact, date, num, shortDate } from "@/lib/format";
import { useApi, useStatus } from "@/lib/queries";
import { useScope } from "@/lib/scope";

export function ReportsView() {
  const { searchParams, setParams } = useScope();
  const id = searchParams.get("id");
  const reports = useApi<S["ReportSummary"][]>("/reports", undefined, { staleTime: 0 });

  return (
    <div className="flex flex-col gap-4">
      <Panel
        title="Saved reports"
        description="Reports saved from the AI Scouting Assistant. They are stored in the local database only."
        action={
          <Button asChild size="sm" variant="outline">
            <Link href="/assistant">
              <Sparkles /> New report
            </Link>
          </Button>
        }
        bodyClassName="pt-2"
      >
        <QueryView
          query={reports}
          loading={<LoadingBlock rows={4} />}
          isEmpty={(d) => d.length === 0}
          empty={
            <EmptyState title="No saved reports yet">
              Generate a report in the <Link href="/assistant" className="text-primary underline-offset-2 hover:underline">AI Scouting Assistant</Link> and choose “Save to reports”.
            </EmptyState>
          }
        >
          {(rows) => (
            <DataTable
              dense
              maxHeight={360}
              rows={rows}
              rowKey={(r) => String(r.id)}
              rowHref={(r) => `/reports?id=${r.id}`}
              highlight={(r) => String(r.id) === id}
              defaultSort="created"
              columns={[
                {
                  key: "title",
                  header: "Report",
                  cell: (r) => (
                    <Link href={`/reports?id=${r.id}`} className="font-medium hover:text-primary">
                      {r.title}
                    </Link>
                  ),
                  sort: (r) => r.title,
                },
                { key: "kind", header: "Type", cell: (r) => KIND_LABEL[r.kind as ReportKind] ?? r.kind, sort: (r) => r.kind },
                { key: "source", header: "Source", cell: (r) => <SourceBadge source={r.source} model={r.model} />, sort: (r) => r.source },
                {
                  key: "traced",
                  header: "Figures traced",
                  align: "right",
                  info: GROUNDING_INFO,
                  cell: (r) =>
                    r.figures_checked != null ? (
                      <span className={r.figures_matched === r.figures_checked ? "text-good" : "text-warn"}>
                        {r.figures_matched}/{r.figures_checked}
                      </span>
                    ) : (
                      "–"
                    ),
                  sort: (r) => (r.figures_checked ? (r.figures_matched ?? 0) / r.figures_checked : null),
                },
                { key: "created", header: "Saved", align: "right", cell: (r) => date(r.created_at), sort: (r) => r.created_at },
              ]}
            />
          )}
        </QueryView>
      </Panel>

      {id && <ReportDetail id={id} onDeleted={() => setParams({ id: null })} />}

      <h2 className="mt-4 flex items-center gap-2 text-sm font-semibold tracking-tight">
        <Database className="size-4 text-primary" aria-hidden /> Data and settings
      </h2>
      <DataStatus />
      <div className="grid gap-4 xl:grid-cols-2">
        <AssistantSettings />
        <DataHandling />
      </div>
    </div>
  );
}

function ReportDetail({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const q = useApi<S["ReportOut"]>(`/reports/${encodeURIComponent(id)}`, undefined, { staleTime: 60_000 });
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function remove() {
    setDeleting(true);
    try {
      await api.del(`/reports/${encodeURIComponent(id)}`);
      qc.invalidateQueries({ queryKey: ["/reports"] });
      qc.removeQueries({ queryKey: [`/reports/${encodeURIComponent(id)}`] });
      setConfirm(false);
      onDeleted();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <QueryView query={q} loading={<LoadingBlock rows={8} />}>
      {(r) => (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
          <Panel
            action={
              <div className="flex flex-wrap items-center gap-1.5">
                <Button variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(r.content_md)}>
                  <Copy /> Copy
                </Button>
                <Button asChild variant="outline" size="sm">
                  <a href={`${API_BASE}/reports/${r.id}/markdown`} download>
                    <Download /> .md
                  </a>
                </Button>
                <Button variant="outline" size="sm" onClick={() => setConfirm(true)} className="text-bad hover:text-bad">
                  <Trash2 /> Delete
                </Button>
              </div>
            }
          >
            {r.report ? (
              <ScoutingReportView
                report={r.report}
                meta={{ source: r.source, model: r.model, createdAt: r.created_at, scopeText: (r.params?.scope_text as string | undefined) ?? null }}
              />
            ) : (
              <pre className="text-xs whitespace-pre-wrap">{r.content_md}</pre>
            )}
          </Panel>
          {r.grounding && (
            <div className="flex flex-col gap-4">
              <Panel title="Grounding check" info={GROUNDING_INFO}>
                <GroundingSummary g={r.grounding} />
              </Panel>
            </div>
          )}
          <Dialog open={confirm} onOpenChange={setConfirm}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete this report?</DialogTitle>
                <DialogDescription>“{r.title}” will be removed from the local database. This cannot be undone.</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">Cancel</Button>
                </DialogClose>
                <Button variant="destructive" onClick={remove} disabled={deleting}>
                  {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      )}
    </QueryView>
  );
}

function DataStatus() {
  const q = useStatus();
  return (
    <QueryView query={q} loading={<LoadingBlock rows={6} />}>
      {(s) => {
        const c = s.counts;
        const last = s.ingest_runs.find((r) => r.status === "ok" || r.status === "partial");
        return (
          <div className="flex flex-col gap-4">
            <StatGrid>
              <StatTile label="Series" value={num(c.series)} sub={`${num(c.team)} teams`} accent />
              <StatTile label="Maps" value={num(c.game)} sub={`${s.coverage.length} events`} />
              <StatTile label="Rounds" value={compact(c.round)} sub={num(c.round)} />
              <StatTile label="Kills" value={compact(c.kill)} sub={num(c.kill)} />
              <StatTile label="Ability casts" value={compact(c.ability_cast)} sub={num(c.ability_cast)} />
              <StatTile
                label="Last ingest"
                value={last ? shortDate(last.finished_at ?? last.started_at) : "never"}
                sub={last ? `${num(last.series_ok)} series ok, ${num(last.series_failed)} failed` : s.data_dir_found ? "data folder found" : "data folder not found"}
              />
            </StatGrid>
            <Panel
              title="Coverage by event"
              description="What the database holds, per event. Position sampling affects zone and utility-position precision."
              info="Positions come from the GRID position supplement. VCT Americas 2025 series were sampled about once per second; the rest about five times per second, so short movements between samples are interpolated."
              bodyClassName="pt-2"
            >
              <DataTable
                dense
                maxHeight={420}
                rows={s.coverage}
                rowKey={(r) => r.event}
                defaultSort="first"
                defaultDir="asc"
                columns={[
                  { key: "event", header: "Event", cell: (r) => <span className="font-medium">{r.event}</span>, sort: (r) => r.event },
                  { key: "circuit", header: "Circuit", cell: (r) => (r.circuit === "vct" ? "VCT" : "Game Changers"), sort: (r) => r.circuit },
                  { key: "series", header: "Series", align: "right", cell: (r) => num(r.series), sort: (r) => r.series },
                  { key: "games", header: "Maps", align: "right", cell: (r) => num(r.games), sort: (r) => r.games },
                  { key: "invalid", header: "Invalid maps", align: "right", cell: (r) => num(r.invalid_games ?? 0), sort: (r) => r.invalid_games },
                  { key: "first", header: "Dates", align: "right", cell: (r) => `${shortDate(r.first)} – ${shortDate(r.last)}`, sort: (r) => r.first },
                  {
                    key: "pos",
                    header: "Positions",
                    align: "right",
                    cell: (r) => (r.has_supplement ? <Pill className={r.low_rate_positions ? "text-warn" : undefined}>{r.low_rate_positions ? "~1 Hz" : "~5 Hz"}</Pill> : <Pill>none</Pill>),
                    sort: (r) => (r.has_supplement ? (r.low_rate_positions ? 1 : 5) : 0),
                  },
                ]}
              />
            </Panel>
          </div>
        );
      }}
    </QueryView>
  );
}

function AssistantSettings() {
  const st = useAssistantStatus();
  return (
    <Panel title="AI assistant" description="Read from the API's environment (.env); restart the API after changing it.">
      <QueryView query={st} loading={<LoadingBlock rows={4} />}>
        {(a) => (
          <div className="flex flex-col gap-3 text-xs">
            <dl className="grid grid-cols-[140px_minmax(0,1fr)] gap-x-3 gap-y-1.5">
              <dt className="text-muted-foreground">Mode</dt>
              <dd className="flex items-center gap-1.5">
                {a.mode === "claude" ? <Bot className="size-3.5 text-primary" aria-hidden /> : <Cpu className="size-3.5" aria-hidden />}
                {a.mode === "claude" ? "Claude" : "Template (offline, no AI)"}
              </dd>
              <dt className="text-muted-foreground">Model</dt>
              <dd>
                <code className="rounded bg-muted px-1 py-px">{a.model}</code> <span className="text-muted-foreground">(ASSISTANT_MODEL)</span>
              </dd>
              <dt className="text-muted-foreground">Effort</dt>
              <dd>
                <code className="rounded bg-muted px-1 py-px">{a.effort}</code> <span className="text-muted-foreground">(ASSISTANT_EFFORT)</span>
              </dd>
              <dt className="text-muted-foreground">Credentials</dt>
              <dd className="flex items-center gap-1.5">
                <KeyRound className="size-3.5 text-muted-foreground" aria-hidden />
                {a.credential_source === "api_key" ? "ANTHROPIC_API_KEY" : a.credential_source === "profile" ? "ant auth login profile" : "none found"}
              </dd>
              <dt className="text-muted-foreground">Refusal fallbacks</dt>
              <dd>{a.refusal_fallbacks ? "on (server-side, default routing)" : "off"}</dd>
            </dl>
            {a.mode !== "claude" && (
              <p className="rounded-lg bg-muted/40 px-3 py-2 text-muted-foreground ring-1 ring-border">
                To enable Claude, run <code className="rounded bg-muted px-1 py-px">ant auth login</code> (or set{" "}
                <code className="rounded bg-muted px-1 py-px">ANTHROPIC_API_KEY</code> in <code className="rounded bg-muted px-1 py-px">.env</code>), then restart the API.
              </p>
            )}
            <p className="text-muted-foreground">{a.data_notice}</p>
          </div>
        )}
      </QueryView>
    </Panel>
  );
}

function DataHandling() {
  return (
    <Panel title="Data handling" description="Rules this workspace follows for the GRID hackathon data">
      <ul className="flex flex-col gap-2 text-xs text-muted-foreground">
        <li className="flex gap-2">
          <Scale className="mt-px size-3.5 shrink-0 text-primary" aria-hidden />
          The GRID data is licensed for this hackathon only. It stays in its own folder outside the project; the database, caches and saved reports built from it stay on this machine.
        </li>
        <li className="flex gap-2">
          <FileText className="mt-px size-3.5 shrink-0 text-primary" aria-hidden />
          Exported reports contain statistics derived from the data. Keep them within the team and do not publish them.
        </li>
        <li className="flex gap-2">
          <Bot className="mt-px size-3.5 shrink-0 text-primary" aria-hidden />
          Claude mode sends aggregated statistics (not raw files) to the Anthropic API only when you start a run. Anthropic does not train on API inputs by default; check your
          organization&rsquo;s data-retention settings in the Claude Console.
        </li>
      </ul>
    </Panel>
  );
}
