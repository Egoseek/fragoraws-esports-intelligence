"use client";

import { AlertTriangle, Bot, Check, CircleAlert, ClipboardList, Copy, Cpu, Download, Printer, ShieldCheck, Target } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { EvidenceBadge } from "@/components/kit/badges";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { downloadText, slugify } from "@/lib/assistant";
import { date, num } from "@/lib/format";
import { useStatus } from "@/lib/queries";
import { cn } from "@/lib/utils";

type Report = S["ScoutingReport"];
type Finding = S["Finding"];
type Grounding = S["Grounding"];

/** The engine that works without Claude, by the same name everywhere. */
export const OFFLINE_RULES = "Offline rules (no AI)";

export type ReportMeta = {
  source: "ai" | "template" | string;
  model?: string | null;
  servedBy?: string | null;
  createdAt?: string | null;
  scopeText?: string | null;
  /** The coach's question, or the focus given for a team, player or matchup report. */
  question?: string | null;
};

export function SourceBadge({ source, model, servedBy }: Pick<ReportMeta, "source" | "model" | "servedBy">) {
  const ai = source === "ai";
  const Icon = ai ? Bot : Cpu;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide ring-1",
        ai ? "bg-primary/10 text-primary ring-primary/25" : "bg-muted text-muted-foreground ring-border",
      )}
      title={servedBy ? `Requested ${model}, answered by ${servedBy}` : undefined}
    >
      <Icon className="size-3" aria-hidden />
      {ai ? `Claude · ${servedBy ?? model ?? "model"}` : OFFLINE_RULES}
    </span>
  );
}

const sectionTitle = "text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase print:break-after-avoid";

/** A structured scouting report: findings tagged observation / hypothesis, each with its evidence. */
export function ScoutingReportView({ report, meta, grounding, className }: { report: Report; meta: ReportMeta; grounding?: Grounding | null; className?: string }) {
  const id = useId();
  return (
    <article className={cn("flex flex-col gap-6 print:block print:space-y-6", className)}>
      {/* Not a <header>: those are the app's own bars, which are left out on paper. */}
      <div>
        <div className="mb-2 hidden text-[11px] font-semibold tracking-[0.14em] text-primary uppercase print:block">Cloud9 Esports Intelligence</div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
          <SourceBadge source={meta.source} model={meta.model} servedBy={meta.servedBy} />
          {meta.createdAt && <span>{date(meta.createdAt)}</span>}
          {meta.scopeText && <span>· Filters: {meta.scopeText}</span>}
        </div>
        <h2 className="mt-2.5 text-xl font-semibold tracking-tight text-balance">{report.title}</h2>
        {meta.question && (
          <p className="mt-1.5 max-w-3xl text-[13px] text-pretty break-words">
            <span className="text-muted-foreground">Asked:</span> {meta.question}
          </p>
        )}
        <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-pretty text-muted-foreground">{report.summary}</p>
      </div>

      {report.sections.map((s, i) => (
        <section key={i} aria-labelledby={`${id}-section-${i}`}>
          <h3 id={`${id}-section-${i}`} className={cn("mb-2.5", sectionTitle)}>
            {s.heading}
          </h3>
          <ul className="flex flex-col gap-2 print:block print:space-y-2">
            {s.items.map((f, j) => (
              <FindingRow key={j} f={f} />
            ))}
          </ul>
        </section>
      ))}

      {report.review_areas.length > 0 && (
        <section aria-labelledby={`${id}-review`}>
          <h3 id={`${id}-review`} className={cn("mb-2.5 flex items-center gap-1.5", sectionTitle)}>
            <Target className="size-3.5" aria-hidden /> Suggested review areas
          </h3>
          <ol className="flex flex-col gap-1.5 print:block print:space-y-1.5">
            {report.review_areas.map((r, i) => (
              <li key={i} className="flex gap-2.5 rounded-lg bg-muted/30 px-3 py-2 text-[13px] ring-1 ring-border">
                <span className="tabular mt-px font-semibold text-primary">{i + 1}</span>
                <span className="min-w-0 break-words">
                  <span className="font-medium">{r.focus}</span>
                  <span className="text-muted-foreground"> · {r.why}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {report.data_gaps.length > 0 && (
        <section aria-labelledby={`${id}-gaps`}>
          <h3 id={`${id}-gaps`} className={cn("mb-2 flex items-center gap-1.5", sectionTitle)}>
            <ClipboardList className="size-3.5" aria-hidden /> Data gaps and limits
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground marker:text-border">
            {report.data_gaps.map((g, i) => (
              <li key={i}>{g}</li>
            ))}
          </ul>
        </section>
      )}

      <Origin meta={meta} grounding={grounding} />
    </article>
  );
}

function FindingRow({ f }: { f: Finding }) {
  const obs = f.kind === "observation";
  return (
    <li className={cn("grid grid-cols-[minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-lg px-3 py-2.5 ring-1 sm:grid-cols-[108px_minmax(0,1fr)]", obs ? "bg-muted/25 ring-border" : "bg-warn/[0.04] ring-warn/20")}>
      <EvidenceBadge kind={f.kind} className="w-fit sm:mt-0.5 sm:self-start" />
      <div className="min-w-0">
        <p className="text-[13px] leading-relaxed text-pretty break-words">{f.text}</p>
        {f.evidence.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {f.evidence.map((e, k) => (
              <span key={k} className="tabular inline-flex flex-wrap items-baseline gap-x-1 rounded-md bg-card px-2 py-0.5 text-[11px] ring-1 ring-border">
                <span className="text-muted-foreground">{e.label}</span>
                <span className="font-semibold text-foreground">{e.value}</span>
                {e.sample && <span className="text-muted-foreground">· {e.sample}</span>}
              </span>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

/** Who wrote the report and what was checked. It belongs to the report, so it is printed with it. */
function Origin({ meta, grounding }: { meta: ReportMeta; grounding?: Grounding | null }) {
  const status = useStatus().data;
  const model = meta.servedBy ?? meta.model;
  return (
    <footer className="avoid-break flex flex-col gap-1 border-t border-border pt-3 text-[11px] leading-relaxed text-pretty text-muted-foreground">
      <p>{meta.source === "ai" ? `Written by Claude${model ? ` (${model})` : ""} from the statistics in this app.` : "Put together by fixed rules from the statistics in this app. No AI was used."} A hypothesis is an interpretation to check on video.</p>
      {grounding && <p>{checkText(grounding)}</p>}
      {status && <p>{status.sample_data ? "Teams, players and results are fictional sample data." : "Contains figures from GRID match data, licensed for the hackathon only. Keep this report inside the team."}</p>}
    </footer>
  );
}

function checkText(g: Grounding): string {
  if (!g.figures_checked) return "Figure check: this report has no figures to compare.";
  const evidence = g.evidence_checked ? ` and ${num(g.evidence_confirmed)} of ${num(g.evidence_checked)} evidence lines` : "";
  return `Figure check: ${num(g.figures_matched)} of ${num(g.figures_checked)} figures${evidence} were found in the data. The check compares numbers. It does not judge conclusions.`;
}

/* ───────────── copy, download, print ───────────── */

/** What can be done with a finished report. `children` are the buttons that only one page has. */
export function ReportActions({ title, markdown, children }: { title: string; markdown: string; children?: ReactNode }) {
  return (
    <div className="no-print flex flex-wrap items-center gap-1.5">
      <Button variant="outline" size="sm" onClick={() => window.print()}>
        <Printer /> Print or save as PDF
      </Button>
      <CopyButton text={markdown} />
      <Button variant="outline" size="sm" onClick={() => downloadText(`${slugify(title)}.md`, markdown)} title="Download the report as a Markdown text file">
        <Download /> Download .md
      </Button>
      {children}
    </div>
  );
}

const COPY = {
  idle: { icon: Copy, text: "Copy", spoken: "" },
  copied: { icon: Check, text: "Copied", spoken: "Report copied" },
  failed: { icon: CircleAlert, text: "Could not copy", spoken: "The report could not be copied" },
};

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<keyof typeof COPY>("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      // Missing on plain http addresses other than localhost, so this can throw before it starts.
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  const { icon: Icon, text: label, spoken } = COPY[state];
  return (
    <>
      <Button variant="outline" size="sm" onClick={copy} title="Copy the report as text">
        <Icon /> {label}
      </Button>
      <span role="status" className="sr-only">
        {spoken}
      </span>
    </>
  );
}

/* ───────────── figure check ───────────── */

export const GROUNDING_INFO =
  "Figures in the findings, evidence and review notes are compared with the statistics the report was built from, except whole numbers up to 10. Any that do not match are listed. In an evidence line with a number and a sample, both must also stand together in the data. A match shows that the figure exists in the data, not that the sentence is right.";

/** What the check found: figures that exist in the data, and evidence values that stand next to their sample. */
export function GroundingSummary({ g }: { g: Grounding }) {
  return (
    <div className="flex flex-col gap-3.5">
      {g.figures_checked > 0 ? <CheckMeter label="Figures found in the data" found={g.figures_matched} of={g.figures_checked} /> : <p className="text-xs text-muted-foreground">This report has no figures to compare.</p>}
      {g.evidence_checked > 0 ? (
        <CheckMeter label="Evidence lines confirmed" found={g.evidence_confirmed} of={g.evidence_checked} />
      ) : (
        g.evidence_items > 0 && <p className="text-xs text-muted-foreground">The evidence lines of this report were not checked.</p>
      )}

      {g.unmatched.length > 0 && (
        <Warning>
          Not found in the data: <span className="tabular font-medium">{g.unmatched.join(", ")}</span>. Check these figures before you use the report.
        </Warning>
      )}
      {g.evidence_unconfirmed.length > 0 && (
        <Warning>
          Value and sample do not stand together in the data:
          <ul className="tabular mt-1 list-disc space-y-0.5 pl-4 break-words">
            {g.evidence_unconfirmed.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </Warning>
      )}
      <p className="flex items-start gap-1.5 text-xs text-pretty text-muted-foreground">
        <ShieldCheck className="mt-px size-3.5 shrink-0" aria-hidden />
        This compares numbers. Whether a sentence draws the right conclusion is for you to judge.
      </p>

      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-t border-border pt-3 text-xs">
        <dt className="text-muted-foreground">Observations</dt>
        <dd className="tabular text-right">{num(g.observations)}</dd>
        <dt className="text-muted-foreground">Hypotheses</dt>
        <dd className="tabular text-right">{num(g.hypotheses)}</dd>
        <dt className="text-muted-foreground">Evidence lines</dt>
        <dd className="tabular text-right">{num(g.evidence_items)}</dd>
        {g.observations_without_evidence > 0 && (
          <>
            <dt className="text-warn">Observations without evidence</dt>
            <dd className="tabular text-right text-warn">{num(g.observations_without_evidence)}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

function CheckMeter({ label, found, of }: { label: string; found: number; of: number }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular whitespace-nowrap">
          <span className="text-sm font-semibold">{num(found)}</span> of {num(of)}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={of} aria-valuenow={found} aria-valuetext={`${found} of ${of}`}>
        <div className={cn("h-full rounded-full", found < of ? "bg-warn" : "bg-good")} style={{ width: `${(found / of) * 100}%` }} />
      </div>
    </div>
  );
}

function Warning({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-1.5 text-xs text-warn">
      <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
