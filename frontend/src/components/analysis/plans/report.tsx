"use client";

import { Check, X } from "lucide-react";
import { createContext, use, useState } from "react";
import { LETTERS, NARROW, sheetOf, THEM, US, writtenOn, type Rgb } from "@/lib/analysis/layouts";
import { WRITES_FROM } from "@/lib/analysis/script";
import type { Plan, Size, Stage } from "@/lib/analysis/show";
import type { Writer } from "@/lib/analysis/writer";
import { doingNow, type AssistantRun } from "@/lib/assistant-run";
import { num, plural } from "@/lib/format";
import { CUES } from "@/lib/robot/scene";
import { cn } from "@/lib/utils";
import { at } from "../chart-parts";
import { useFrame } from "../clock";
import { LEAGUE, leagueColors } from "./league";
import { MATCH } from "./match";
import { PLAYER, playerColors } from "./player";
import { TEAM, teamColors } from "./team";

/** The run of the assistant whose report is written in the last stage. */
export const ReportContext = createContext<{ run: AssistantRun; writer: Writer; word: Word } | null>(null);
type Word = "report" | "answer";
const useReport = () => use(ReportContext)!;

/* ───────────── what is written ───────────── */

type Part = { name: string; /** Findings, areas or gaps. */ count?: number };

/** The parts of the report that are there, in their order. */
function partsOf({ result, draft }: AssistantRun): Part[] {
  const after = (review: number | boolean, gaps: number | boolean): Part[] => [
    ...(review ? [{ name: "Suggested review areas", count: Number(review) || undefined }] : []),
    ...(gaps ? [{ name: "Data gaps and limits", count: Number(gaps) || undefined }] : []),
  ];
  const summary: Part = { name: "Summary" };
  if (result) {
    const { sections, review_areas, data_gaps } = result.report;
    return [summary, ...sections.map((s) => ({ name: s.heading, count: s.items.length })), ...after(review_areas.length, data_gaps.length)];
  }
  if (!draft) return [];
  const said = after(draft.step === "review" || draft.step === "gaps", draft.step === "gaps").map(({ name }) => ({ name }));
  return [summary, ...draft.sections.filter((s) => s.heading).map((s) => ({ name: s.heading, count: s.findings })), ...said];
}

type Page = "empty" | "writing" | "checking" | "over";
/** How far the page on the screen is. It is a little behind the run, because the letters appear one after another. */
function usePage(parts: number): { page: Page; /** So many parts of a report that came at once are on the page. */ shown: number } {
  const { run, writer } = useReport();
  const [now, setNow] = useState<{ page: Page; shown: number }>({ page: "empty", shown: 0 });
  useFrame(({ time }) => {
    const { written, check } = writer.get();
    const page = time < WRITES_FROM || !written ? "empty" : written < 1 || !run.result ? "writing" : check < 1 ? "checking" : "over";
    const shown = run.draft ? parts : Math.min(parts, Math.floor(written * (parts + 0.5)));
    if (page !== now.page || shown !== now.shown) setNow({ page, shown });
  });
  return now;
}

/* ───────────── the headline ───────────── */

export function ReportHead() {
  const { run, word } = useReport();
  const { page } = usePage(0);
  const reading = !run.result && !run.draft;
  const title = reading ? doingNow({ ...run, steps: run.steps.filter((s) => s.kind === "status") }, word) : page === "checking" ? "Checking the figures" : page === "over" ? `The ${word} is ready` : `Writing the ${word}`;
  const tool = run.steps.findLast((s) => s.kind === "tool" && s.status === "running") ?? run.steps.findLast((s) => s.kind === "tool");
  const live = reading ? tool?.label : page === "checking" ? "Each one is compared with the data" : page === "over" ? undefined : run.engine === "claude" ? "The figures are checked at the end" : "Put together by fixed rules";
  return (
    <header className="stage-head">
      <h2 key={title} className="type-wide chart-pop text-xl leading-tight wide:text-2xl">
        {title}
      </h2>
      {live && (
        <p className="stage-live" aria-hidden>
          <span className="truncate">{live}</span>
        </p>
      )}
    </header>
  );
}

/* ───────────── the page and the words next to it ───────────── */

/** The letters appear on the page in the order in which one reads. Next to it stands what they say. */
function ReportChart({ w, h, rem }: Size) {
  const { run } = useReport();
  const narrow = w < NARROW * rem;
  const sheet = sheetOf({ x: 0, y: 0, w, h }, rem);
  const words = narrow ? { left: 0, top: sheet.h + 1.125 * rem, width: w } : { left: sheet.w + 2.5 * rem, top: sheet.y, width: w - sheet.w - 2.5 * rem };
  const room = h - words.top;
  return (
    <>
      <div className="report-sheet" style={{ left: sheet.x, top: sheet.y, width: sheet.w, height: sheet.h }} aria-hidden />
      <div className="absolute flex flex-col" style={{ ...words, height: room }}>
        {run.result || run.draft ? <Written run={run} rem={rem} room={room} narrow={narrow} /> : <Reading run={run} rem={rem} room={room} />}
      </div>
    </>
  );
}

/** Before the first word: what the AI looks up. */
function Reading({ run, rem, room }: { run: AssistantRun; rem: number; room: number }) {
  const tools = run.steps.filter((s) => s.kind === "tool");
  const done = tools.filter((s) => s.status !== "running").length;
  const lines = Math.max(1, Math.floor((room / rem - 6.5) / 1.875));
  return (
    <>
      <p className="type-figure tabular text-[clamp(2.75rem,4.4vw,4.25rem)]">{num(done)}</p>
      <p className="mt-2.5 text-sm text-muted-foreground">{done === 1 ? "data request" : "data requests"} answered</p>
      <ul className="mt-5 text-sm">
        {tools.slice(-lines).map((s) => (
          <li key={s.key} className="report-line chart-pop">
            <span className="report-mark" data-state={s.status} aria-hidden>
              {s.status === "ok" ? <Check strokeWidth={3.5} /> : s.status === "error" ? <X strokeWidth={3.5} /> : null}
            </span>
            <span className="min-w-0 flex-1 truncate">{s.label}</span>
            {s.ms !== undefined && <span className="tabular text-xs text-faint">{(s.ms / 1000).toFixed(1)} s</span>}
          </li>
        ))}
      </ul>
    </>
  );
}

function Written({ run, rem, room, narrow }: { run: AssistantRun; rem: number; room: number; narrow: boolean }) {
  const parts = partsOf(run);
  const { page, shown } = usePage(parts.length);
  const title = run.result?.report.title ?? run.draft?.title ?? "";
  const full = !!run.result && page !== "writing" && page !== "empty";
  // The newest parts stay when there is no room for all of them.
  const lines = Math.max(2, Math.floor((room / rem - (narrow ? 9 : 12.5)) / 1.875));
  const visible = parts.slice(0, shown);
  return (
    <>
      <h3 className={cn("type-wide leading-tight text-pretty", narrow ? "line-clamp-2 text-base" : "line-clamp-3 text-2xl")}>{title}</h3>
      <ol className="mt-3 border-b border-border text-sm phone:mt-2">
        {visible.slice(-lines).map((p, i, all) => {
          const now = !full && i === all.length - 1;
          return (
            <li key={`${visible.length - all.length + i}`} className="report-line chart-pop border-t border-border">
              <span className="report-mark" data-state={now ? "running" : "ok"} aria-hidden>
                {!now && <Check strokeWidth={3.5} />}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
              {!!p.count && <span className="type-figure tabular text-lg">{p.count}</span>}
            </li>
          );
        })}
      </ol>
      {full ? <Checked run={run} over={page === "over"} /> : run.draft && <Sentence draft={run.draft} />}
    </>
  );
}

const KIND = { observation: "Observation", hypothesis: "Hypothesis" };
const STEP = { summary: "Summary", sections: "Finding", review: "Review area", gaps: "Data gap" };

/** The sentence that the AI writes at this moment. */
function Sentence({ draft }: { draft: NonNullable<AssistantRun["draft"]> }) {
  return (
    <div className="report-now" aria-hidden>
      <span className="text-xs text-faint">{draft.kind ? KIND[draft.kind] : STEP[draft.step]}</span>
      {/* A long text shows its end. */}
      <div>
        <p>
          {draft.text}
          <i />
        </p>
      </div>
    </div>
  );
}

/** So many figures of the report were found in the data. */
function Checked({ run, over }: { run: AssistantRun; over: boolean }) {
  const { writer } = useReport();
  const { figures_checked: all, figures_matched: found } = run.result!.grounding;
  const [count, setCount] = useState(0);
  useFrame(() => {
    const next = Math.round(writer.get().check * found);
    if (next !== count) setCount(next);
  });
  if (!all) return <p className="mt-4 text-sm text-muted-foreground">This report has no figures to compare.</p>;
  return (
    <div className="mt-4 flex items-baseline gap-3 phone:mt-3">
      <p className="type-figure tabular text-[clamp(2.25rem,3.6vw,3.25rem)] whitespace-nowrap">
        {num(over ? found : count)}
        <span className="text-faint"> / {num(all)}</span>
      </p>
      <p className="text-sm text-pretty text-muted-foreground">
        {plural(all, "figure").replace(/^\S+ /, "")} found in the data
        {over && found < all && <span className="chart-pop block text-faint" style={at(0)}>The report lists the others.</span>}
      </p>
    </div>
  );
}

/* ───────────── the plans that end with a report ───────────── */

/** `D` without numbers: there is only the report. */
function reportStage<D>(word: Word, seeds: (a: D) => number, colors: (a: D) => readonly Rgb[]): Stage<D> {
  return {
    key: "report",
    timing: "report",
    title: word === "report" ? "Report" : "Answer",
    doing: `Reading and writing`,
    soon: "Written from the data",
    done: "Ready to read",
    ms: 14_000,
    Head: ReportHead,
    Chart: ReportChart,
    // What happens in it depends on the run of the report (components/analysis/report-run.tsx).
    cue: CUES.reading,
    cloud: (a, { n, rem, chart }) => writtenOn(n, seeds(a), sheetOf(chart, rem), rem, colors(a)),
  };
}

function withReport<D>(plan: Plan<D>, word: Word, colors: (a: D) => readonly Rgb[], stages = plan.stages): Plan<D> {
  return {
    ...plan,
    points(a) {
      const { n, seeds } = plan.points(a);
      return { n: Math.max(n, LETTERS), seeds };
    },
    stages: [...stages, reportStage(word, (a) => plan.points(a).seeds.length, colors)],
  };
}

const NOTHING: Plan<null> = { loading: "Starting", points: () => ({ n: 0, seeds: [] }), stages: [] };

/** For every kind of report, and for an answer to a question. */
export const REPORTS = {
  // The result of the match is not a part of the report.
  match: withReport(MATCH, "report", () => [US, THEM], MATCH.stages.slice(0, -1)),
  team: withReport(TEAM, "report", teamColors),
  player: withReport(PLAYER, "report", playerColors),
  only: withReport(NOTHING, "report", () => [US, THEM]),
};
export const ANSWERS = {
  team: withReport(TEAM, "answer", teamColors),
  player: withReport(PLAYER, "answer", playerColors),
  league: withReport(LEAGUE, "answer", leagueColors),
  only: withReport(NOTHING, "answer", () => [US, THEM]),
};
