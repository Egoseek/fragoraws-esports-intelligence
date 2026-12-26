"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { MoreLink, ScopedLink } from "@/components/domain/links";
import { ReportActions, ScoutingReportView } from "@/components/domain/scouting-report";
import { Board, TitleBoard, type HalfProps } from "@/components/kit/board";
import { Section, Sections } from "@/components/kit/sections";
import { ErrorState, LoadingBlock } from "@/components/kit/states";
import { Desk, PageBody } from "@/components/shell/desk";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api, type S } from "@/lib/api";
import { KIND_LABEL, type ReportKind } from "@/lib/assistant";
import { usePageTitle } from "@/lib/page-title";
import { useApi, useFilters, useOurs } from "@/lib/queries";

type Report = S["ReportOut"];

const text = (v: unknown) => (typeof v === "string" && v ? v : null);

/** One saved report. It has the page to itself, so it reads and prints like a document. */
export function SavedReportView({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const q = useApi<Report>(`/reports/${encodeURIComponent(id)}`, undefined, { staleTime: 60_000 });
  const r = q.data;
  usePageTitle(r?.title);
  if (q.error && !r)
    return (
      <Sections>
        <TitleBoard title="Saved report" />
        <Desk />
        <PageBody className="pt-10">
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
          <MoreLink href="/reports" className="mt-5">
            All reports
          </MoreLink>
        </PageBody>
      </Sections>
    );
  const actions = r && (
    <ReportActions title={r.title} markdown={r.content_md}>
      <Button asChild size="sm" variant="secondary">
        <ScopedLink href="/reports">
          <ArrowLeft /> All reports
        </ScopedLink>
      </Button>
    </ReportActions>
  );
  return (
    <Sections>
      <ReportBoard r={r} />
      <Desk />
      <PageBody>
        {r ? (
          <div>
            {r.report ? (
              <ScoutingReportView report={r.report} grounding={r.grounding} meta={{ source: r.source, createdAt: r.created_at, scopeText: text(r.params.scope_text), question: text(r.params.question) }} actions={actions} />
            ) : (
              <Section id="report" label="Report" title={r.title} aside={actions}>
                <pre className="max-w-[92ch] text-sm whitespace-pre-wrap">{r.content_md}</pre>
              </Section>
            )}
            <div className="no-print mt-8 border-t border-border pt-4">
              <DeleteReport id={r.id} title={r.title} onDeleted={onDeleted} />
            </div>
          </div>
        ) : (
          <LoadingBlock rows={14} className="mt-10" />
        )}
      </PageBody>
    </Sections>
  );
}

/** Whom the report is about: two teams, or one team or player with the type of the report next to it. */
function ReportBoard({ r }: { r: Report | undefined }) {
  const { data } = useFilters();
  const ours = useOurs();
  const team = (id: string | null | undefined) => data?.teams.find((t) => t.id === id);
  const kind = r ? (KIND_LABEL[r.kind as ReportKind] ?? "Report") : "";
  const label = r ? `${kind}: ${r.title}` : "Saved report";
  const page = (t: { id: string; name: string }) => ({ name: t.name, href: `/teams/${encodeURIComponent(t.id)}` });

  if (r?.kind === "compare") {
    const [a, b] = (r.subject_id ?? "").split(":").map(team);
    if (a && b) return <Board size="title" label={label} title={r.title} left={{ tone: "us", ...page(a) }} right={{ tone: "them", ...page(b) }} />;
  }
  const player = r && r.kind !== "team" ? data?.players.find((p) => p.id === r.subject_id) : undefined;
  const about = r && r.kind !== "player" ? team(r.subject_id) : undefined;
  const left: HalfProps = player
    ? { tone: ours.has(player.team_id ?? "") ? "us" : "them", name: player.name, href: `/players/${encodeURIComponent(player.id)}` }
    : about
      ? { tone: ours.has(about.id) ? "us" : "them", ...page(about) }
      : { tone: "plain", name: r ? kind : "" };
  return <Board size="title" label={label} title={r?.title ?? "Saved report"} left={left} right={{ tone: "blank", name: player || about ? kind : undefined }} />;
}

function DeleteReport({ id, title, onDeleted }: { id: number; title: string; onDeleted: () => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(next: boolean) {
    setOpen(next);
    setError(null);
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api.del(`/reports/${id}`);
      qc.invalidateQueries({ queryKey: ["/reports"] });
      qc.removeQueries({ queryKey: [`/reports/${id}`] });
      onDeleted();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={toggle}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <Trash2 /> Delete this report
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this report?</DialogTitle>
          <DialogDescription>“{title}” will be removed from this computer. This cannot be undone.</DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="border-l-4 border-bad pl-3 text-sm">
            The report was not deleted: {error}
          </p>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button variant="destructive" onClick={remove} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
