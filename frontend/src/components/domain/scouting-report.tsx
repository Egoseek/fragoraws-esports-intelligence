"use client";

import { AlertTriangle, Bot, ClipboardList, Cpu, ShieldCheck, Target } from "lucide-react";
import { EvidenceBadge } from "@/components/kit/badges";
import type { S } from "@/lib/api";
import { date } from "@/lib/format";
import { cn } from "@/lib/utils";

type Report = S["ScoutingReport"];
type Finding = S["Finding"];

export type ReportMeta = {
  source: "ai" | "template" | string;
  model?: string | null;
  servedBy?: string | null;
  createdAt?: string | null;
  scopeText?: string | null;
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
      title={servedBy ? `Requested ${model}; served by ${servedBy} (refusal fallback)` : undefined}
    >
      <Icon className="size-3" aria-hidden />
      {ai ? `Claude · ${servedBy ?? model ?? "model"}` : "Template · no AI"}
    </span>
  );
}

/** A structured scouting report: findings tagged observation / hypothesis, each with its evidence. */
export function ScoutingReportView({ report, meta, className }: { report: Report; meta: ReportMeta; className?: string }) {
  return (
    <article className={cn("flex flex-col gap-6", className)}>
      <header>
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <SourceBadge source={meta.source} model={meta.model} servedBy={meta.servedBy} />
          {meta.scopeText && <span>Scope: {meta.scopeText}</span>}
          {meta.createdAt && <span>· {date(meta.createdAt)}</span>}
        </div>
        <h2 className="mt-2.5 text-xl font-semibold tracking-tight text-balance">{report.title}</h2>
        <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-pretty text-muted-foreground">{report.summary}</p>
      </header>

      {report.sections.map((s, i) => (
        <section key={i} aria-labelledby={`sec-${i}`}>
          <h3 id={`sec-${i}`} className="mb-2.5 text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
            {s.heading}
          </h3>
          <ul className="flex flex-col gap-2">
            {s.items.map((f, j) => (
              <FindingRow key={j} f={f} />
            ))}
          </ul>
        </section>
      ))}

      {report.review_areas.length > 0 && (
        <section aria-labelledby="review">
          <h3 id="review" className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
            <Target className="size-3.5" aria-hidden /> Suggested review areas
          </h3>
          <ol className="flex flex-col gap-1.5">
            {report.review_areas.map((r, i) => (
              <li key={i} className="flex gap-2.5 rounded-lg bg-muted/30 px-3 py-2 text-[13px] ring-1 ring-border">
                <span className="tabular mt-px font-semibold text-primary">{i + 1}</span>
                <span>
                  <span className="font-medium">{r.focus}</span>
                  <span className="text-muted-foreground"> · {r.why}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {report.data_gaps.length > 0 && (
        <section aria-labelledby="gaps">
          <h3 id="gaps" className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
            <ClipboardList className="size-3.5" aria-hidden /> Data gaps and limits
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground marker:text-border">
            {report.data_gaps.map((g, i) => (
              <li key={i}>{g}</li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

function FindingRow({ f }: { f: Finding }) {
  const obs = f.kind === "observation";
  return (
    <li className={cn("rounded-lg px-3 py-2.5 ring-1", obs ? "bg-muted/25 ring-border" : "bg-warn/[0.04] ring-warn/20")}>
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-2.5">
        <EvidenceBadge kind={f.kind} className="w-fit shrink-0 sm:mt-0.5" />
        <p className="text-[13px] leading-relaxed text-pretty">{f.text}</p>
      </div>
      {f.evidence.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5 sm:pl-[106px]">
          {f.evidence.map((e, k) => (
            <span key={k} className="tabular inline-flex flex-wrap items-baseline gap-x-1 rounded-md bg-card px-2 py-0.5 text-[11px] ring-1 ring-border">
              <span className="text-muted-foreground">{e.label}</span>
              <span className="font-semibold text-foreground">{e.value}</span>
              {e.sample && <span className="text-muted-foreground">· {e.sample}</span>}
            </span>
          ))}
        </div>
      )}
    </li>
  );
}

/** How many of the report's figures trace back to the tool output it was built from. */
export function GroundingSummary({ g }: { g: S["Grounding"] }) {
  const share = g.figures_checked ? g.figures_matched / g.figures_checked : 1;
  const missing = g.figures_checked - g.figures_matched;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <div className="tabular text-2xl font-semibold tracking-tight">
          {g.figures_matched}
          <span className="text-base text-muted-foreground">/{g.figures_checked}</span>
        </div>
        <span className="text-[11px] text-muted-foreground">figures traced to the data</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-label="Figures traced">
        <div className={cn("h-full rounded-full", missing ? "bg-warn" : "bg-good")} style={{ width: `${share * 100}%` }} />
      </div>
      {missing === 0 ? (
        <p className="flex items-start gap-1.5 text-xs text-good">
          <ShieldCheck className="mt-px size-3.5 shrink-0" aria-hidden /> Every figure matches a value the data tools returned.
        </p>
      ) : (
        <p className="flex items-start gap-1.5 text-xs text-warn">
          <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>
            {missing} figure{missing === 1 ? "" : "s"} could not be traced: <span className="tabular font-medium">{g.unmatched.join(", ")}</span>. Check them before sharing.
          </span>
        </p>
      )}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted-foreground">Observations</dt>
        <dd className="tabular text-right">{g.observations}</dd>
        <dt className="text-muted-foreground">Hypotheses</dt>
        <dd className="tabular text-right">{g.hypotheses}</dd>
        <dt className="text-muted-foreground">Evidence items</dt>
        <dd className="tabular text-right">{g.evidence_items}</dd>
        {g.observations_without_evidence > 0 && (
          <>
            <dt className="text-warn">Observations without evidence</dt>
            <dd className="tabular text-right text-warn">{g.observations_without_evidence}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

export const GROUNDING_INFO =
  "After the report is written, every number in it (except small integers like 'top 3') is compared with the numbers the data tools returned during the run. A figure counts as traced when a tool value rounds to it at the precision written. This shows that figures come from the data; it does not prove that each sentence interprets them correctly.";
