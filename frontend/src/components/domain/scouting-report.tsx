"use client";

import { Check, CircleAlert, Copy, Download, Printer } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { EvidenceBadge, Flag } from "@/components/kit/badges";
import { InfoTip } from "@/components/kit/info-tip";
import { Section } from "@/components/kit/sections";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { downloadText, slugify } from "@/lib/assistant";
import { localDate, num, plural } from "@/lib/format";
import { useStatus } from "@/lib/queries";
import { tip } from "@/lib/tip";
import { cn } from "@/lib/utils";

type Report = S["ScoutingReport"];
type Finding = S["Finding"];
type Evidence = S["Evidence"];
type Grounding = S["Grounding"];

/** The engine that works without AI, by the same name everywhere. */
export const OFFLINE_RULES = "Offline rules (no AI)";

export type ReportMeta = {
  source: "ai" | "template" | string;
  createdAt?: string | null;
  scopeText?: string | null;
  /** The coach's question, or the focus given for a team, player or matchup report. */
  question?: string | null;
};

/** Says whether AI wrote the report. The README names the service, the app does not. */
export function SourceBadge({ source }: Pick<ReportMeta, "source">) {
  const ai = source === "ai";
  return <span className={cn("inline-flex h-5 items-center px-1.5 text-xs leading-none font-semibold whitespace-nowrap", ai ? "bg-foreground text-ink" : "text-muted-foreground ring-1 ring-line ring-inset")}>{ai ? "AI" : OFFLINE_RULES}</span>;
}

/** The same words as in the list of the figure check, see `check_evidence` in the backend. */
const lineOf = (e: Evidence) => `${e.label}: ${e.value} (${e.sample})`;

/**
 * A scouting report as the parts of a page. Every finding is marked as an observation or a hypothesis, and its
 * evidence stands next to it on the other side of the seam. Put it into <Sections>.
 */
export function ScoutingReportView({ report, meta, grounding, actions }: { report: Report; meta: ReportMeta; grounding?: Grounding | null; /** What can be done with it, next to the title. */ actions?: ReactNode }) {
  const doubtful = useMemo(() => new Set(grounding?.evidence_unconfirmed), [grounding]);
  return (
    <>
      <Section
        id="report"
        label="Summary"
        title={report.title}
        aside={
          <>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <SourceBadge source={meta.source} />
              {meta.createdAt && <span>{localDate(meta.createdAt)}</span>}
              {meta.scopeText && <span>Filters: {meta.scopeText}</span>}
            </p>
            {actions}
          </>
        }
      >
        <div className="halves items-start gap-y-9">
          <div className="flex min-w-0 max-w-172 flex-col gap-3">
            {meta.question && (
              <p className="border-l-2 border-foreground pl-3.5 text-pretty break-words">
                <span className="text-muted-foreground">Asked:</span> {meta.question}
              </p>
            )}
            <p className="text-lg leading-relaxed text-pretty break-words">{report.summary}</p>
          </div>
          {grounding && <FigureCheck g={grounding} />}
        </div>
      </Section>

      {report.sections.map((s, i) => (
        <Section key={i} id={`part-${i + 1}`} label={s.heading.replace(/\s*\(.*\)$/, "")} title={s.heading} aside={<p>{countText(s.items)}</p>}>
          <ul className="border-b border-border">
            {s.items.map((f, j) => (
              <FindingRow key={j} f={f} doubtful={doubtful} />
            ))}
          </ul>
        </Section>
      ))}

      {report.review_areas.length > 0 && (
        <Section id="review" label="Review areas" title="Suggested review areas" aside={<p>What to watch on video, and why.</p>}>
          <ol className="halves gap-y-0">
            {report.review_areas.map((r, i) => (
              <li key={i} className="grid grid-cols-[2.25rem_minmax(0,1fr)] border-t border-border py-4">
                <span className="type-figure pt-0.5 text-[1.75rem]">{i + 1}</span>
                <span className="min-w-0 break-words">
                  <span className="block font-semibold text-pretty">{r.focus}</span>
                  <span className="mt-1 block text-sm text-pretty text-muted-foreground">{r.why}</span>
                </span>
              </li>
            ))}
          </ol>
        </Section>
      )}

      {report.data_gaps.length > 0 && (
        <Section id="gaps" label="Data gaps" title="Data gaps and limits" aside={<p>What this report cannot answer, or only from a small sample.</p>}>
          <ul className="halves gap-y-0">
            {report.data_gaps.map((g, i) => (
              <li key={i} className="border-t border-border py-3 text-sm text-pretty break-words text-muted-foreground">
                {g}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Origin meta={meta} />
    </>
  );
}

function countText(items: Finding[]): string {
  const seen = items.filter((f) => f.kind === "observation").length;
  const open = items.length - seen;
  return [seen && plural(seen, "observation"), open && plural(open, "hypothesis", "hypotheses")].filter(Boolean).join(", ");
}

/** The claim on the left, the figures behind it on the right. A hypothesis has a dashed line, like everything that is not proven. */
function FindingRow({ f, doubtful }: { f: Finding; doubtful: Set<string> }) {
  return (
    <li className="halves items-start gap-y-3 border-t border-border py-5 print:py-3">
      <div className="grid min-w-0 grid-cols-[8.25rem_minmax(0,1fr)] gap-x-4 gap-y-2 phone:grid-cols-1">
        <EvidenceBadge kind={f.kind} className="h-6" />
        <p className={cn("leading-relaxed text-pretty break-words", f.kind === "hypothesis" && "-ml-4 border-l-[1.5px] border-dashed border-line pl-[calc(1rem-1.5px)] phone:ml-0")}>{f.text}</p>
      </div>
      {f.evidence.length > 0 && (
        <dl className="grid min-w-0 grid-cols-[fit-content(42%)_minmax(0,1fr)_fit-content(38%)] gap-x-4 phone:grid-cols-[fit-content(42%)_minmax(0,1fr)] phone:border-l phone:border-border phone:pl-3">
          {f.evidence.map((e, i) => (
            // The figure stands at the seam, so the figures of the whole report form one column.
            <div key={i} className="col-span-full grid grid-cols-subgrid items-baseline gap-x-4 border-t border-border py-2 first:border-t-0 first:pt-0.5 last:pb-0">
              <dt className="col-start-2 row-start-1 text-sm leading-snug text-pretty break-words">
                {doubtful.has(lineOf(e)) && (
                  <span className="mr-2 inline-grid size-4 place-items-center bg-warn text-xs leading-none font-bold text-ink" {...tip("Value and sample do not stand together in the data")}>
                    <span aria-hidden>!</span>
                    <span className="sr-only">To check:</span>
                  </span>
                )}
                {e.label}
              </dt>
              <dd className="type-figure col-start-1 row-start-1 min-w-19 text-[1.375rem] leading-none break-words">
                <Value text={e.value} />
              </dd>
              <dd className="tabular text-right text-xs leading-snug break-words text-muted-foreground phone:col-start-2 phone:text-left">{e.sample}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}

/** "54.3%" with the small percent sign of all rates. Everything else as it is. */
function Value({ text }: { text: string }) {
  if (!/^[\d.,]+%$/.test(text)) return text;
  return (
    <>
      {text.slice(0, -1)}
      <span className="ml-[0.04em] text-[0.62em]">%</span>
    </>
  );
}

/** Who wrote the report and what it may be used for. It belongs to the report, so it is printed with it. */
function Origin({ meta }: { meta: ReportMeta }) {
  const status = useStatus().data;
  return (
    <div className="avoid-break mt-8 max-w-[92ch] text-xs leading-relaxed text-pretty text-faint">
      <p>{meta.source === "ai" ? "Written by AI from the statistics in this app." : "Put together by fixed rules from the statistics in this app. No AI was used."} A hypothesis is an interpretation to check on video.</p>
      {status && <p>{status.sample_data ? "Teams, players and results are fictional sample data." : "Contains figures from GRID match data, licensed for the hackathon only. Keep this report inside the team."}</p>}
    </div>
  );
}

/* ───────────── copy, download, print ───────────── */

/** What can be done with a finished report. `children` are the buttons that only one page has. */
export function ReportActions({ title, markdown, children }: { title: string; markdown: string; children?: ReactNode }) {
  return (
    <div className="no-print mt-1 flex flex-wrap items-center gap-2 text-foreground">
      {children}
      <Button variant="outline" size="sm" onClick={() => window.print()}>
        <Printer /> Print or save as PDF
      </Button>
      <CopyButton text={markdown} />
      <Button variant="outline" size="sm" onClick={() => downloadText(`${slugify(title)}.md`, markdown)} title="Download the report as a Markdown text file">
        <Download /> Download .md
      </Button>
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
function FigureCheck({ g }: { g: Grounding }) {
  const small = "text-sm text-muted-foreground";
  return (
    <section aria-labelledby="figure-check" className="avoid-break flex min-w-0 flex-col gap-4">
      <h3 id="figure-check" className="flex items-center gap-1 text-lg leading-tight font-bold">
        Figure check <InfoTip>{GROUNDING_INFO}</InfoTip>
      </h3>
      <div className="grid grid-cols-2 items-start gap-x-(--g) gap-y-5">
        {g.figures_checked > 0 ? <CheckMeter label="figures were found in the data" found={g.figures_matched} of={g.figures_checked} /> : <p className={small}>This report has no figures to compare.</p>}
        {g.evidence_checked > 0 ? (
          <CheckMeter label="evidence lines have the right sample" found={g.evidence_confirmed} of={g.evidence_checked} />
        ) : (
          g.evidence_items > 0 && <p className={small}>The evidence lines of this report were not checked.</p>
        )}
      </div>

      {g.unmatched.length > 0 && (
        <Flag tone="warn" sign="caution" className="items-start">
          Not found in the data: <span className="tabular">{g.unmatched.join(", ")}</span>. Check these figures before you use the report.
        </Flag>
      )}
      {g.evidence_unconfirmed.length > 0 && (
        <div>
          <Flag tone="warn" sign="caution" className="items-start">
            Value and sample do not stand together in the data. Marked with “!” below:
          </Flag>
          <ul className="tabular mt-1 ml-7 text-sm break-words text-muted-foreground">
            {g.evidence_unconfirmed.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      )}
      {g.observations_without_evidence > 0 && (
        <Flag tone="warn" sign="caution" className="items-start">
          {plural(g.observations_without_evidence, "observation")} without evidence
        </Flag>
      )}
      <p className={cn(small, "max-w-172 text-pretty")}>
        {plural(g.observations, "observation")}, {plural(g.hypotheses, "hypothesis", "hypotheses")}, {plural(g.evidence_items, "evidence line")}. The check compares numbers. Whether a sentence draws the right conclusion is for you to judge.
      </p>
    </section>
  );
}

function CheckMeter({ label, found, of }: { label: string; found: number; of: number }) {
  return (
    <div className="flex flex-col gap-2.5">
      <p className="type-figure text-[clamp(2.25rem,3.2vw,3.75rem)] leading-[0.74] whitespace-nowrap">
        {num(found)}
        <span className="text-[0.5em] text-muted-foreground"> of {num(of)}</span>
      </p>
      <div className="h-2 bg-muted outline-1 -outline-offset-1 outline-hollow" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={of} aria-valuenow={found} aria-valuetext={`${found} of ${of}`}>
        <div className="h-full bg-foreground" style={{ width: `${(found / of) * 100}%` }} />
      </div>
      <p className="text-sm leading-snug text-pretty">{label}</p>
    </div>
  );
}
