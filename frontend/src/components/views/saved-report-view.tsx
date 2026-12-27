"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { MoreLink, ScopedLink } from "@/components/domain/links";
import { useReportHalves } from "@/components/domain/report-halves";
import { ReportActions, ScoutingReportView } from "@/components/domain/scouting-report";
import { Board, TitleBoard } from "@/components/kit/board";
import { Section, Sections } from "@/components/kit/sections";
import { ErrorState, LoadingBlock } from "@/components/kit/states";
import { Desk, PageBody } from "@/components/shell/desk";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api, type S } from "@/lib/api";
import { PUBLIC_DEMO } from "@/lib/demo";
import { usePageTitle } from "@/lib/page-title";
import { useApi } from "@/lib/queries";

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
  const meta = r && { source: r.source, createdAt: r.created_at, scopeText: text(r.params.scope_text), question: text(r.params.question) };
  const actions = r && (
    <ReportActions title={r.title} markdown={r.content_md} sheets={r.report ? { report: r.report, meta: meta!, grounding: r.grounding, kind: r.kind, subjectId: r.subject_id } : undefined}>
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
              <ScoutingReportView report={r.report} grounding={r.grounding} meta={meta!} actions={actions} />
            ) : (
              <Section id="report" label="Report" title={r.title} aside={actions}>
                <pre className="max-w-[92ch] text-sm whitespace-pre-wrap">{r.content_md}</pre>
              </Section>
            )}
            {!PUBLIC_DEMO && (
              <div className="no-print mt-8 border-t border-border pt-4">
                <DeleteReport id={r.id} title={r.title} onDeleted={onDeleted} />
              </div>
            )}
          </div>
        ) : (
          <LoadingBlock rows={14} className="mt-10" />
        )}
      </PageBody>
    </Sections>
  );
}

function ReportBoard({ r }: { r: Report | undefined }) {
  const { type, left, right } = useReportHalves(r?.kind, r?.subject_id);
  return <Board size="title" label={r ? `${type}: ${r.title}` : "Saved report"} title={r?.title ?? "Saved report"} left={left} right={right} />;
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
