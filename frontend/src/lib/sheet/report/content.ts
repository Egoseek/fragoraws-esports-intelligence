import { localDate } from "../../format";
import { checkOf, countText, lineOf, originOf, writerOf, type Check, type Finding, type Grounding, type Report, type ReportMeta } from "../../report";
import { markOf, type Half } from "../parts";

export type ReportInput = {
  report: Report;
  meta: ReportMeta;
  grounding?: Grounding | null;
  /** "Team report" */
  kind: string;
  /** Whom it is about, or what kind of report it is. */
  left: Half;
  right: Half;
  /** The matches in the database are invented. */
  sample: boolean;
};

/** Everything that stands on the saved report, in words. The paper shows all of it, the picture the most important part. */
export type Content = {
  kind: string;
  title: string;
  left: Half;
  right: Half;
  ai: boolean;
  writer: string;
  date: string;
  filters?: string;
  question?: string;
  summary: string;
  check?: Check;
  sections: { heading: string; count: string; findings: Finding[] }[];
  /** Evidence lines whose value and sample do not stand together in the data, as `lineOf` writes them. */
  doubtful: Set<string>;
  review: Report["review_areas"];
  gaps: string[];
  origin: string[];
  mark: string;
};

export const contentOf = ({ report, meta, grounding, kind, left, right, sample }: ReportInput): Content => ({
  kind,
  title: report.title,
  left,
  right,
  ai: meta.source === "ai",
  writer: writerOf(meta.source),
  date: localDate(meta.createdAt ?? new Date().toISOString()),
  filters: meta.scopeText ?? undefined,
  question: meta.question ?? undefined,
  summary: report.summary,
  check: grounding ? checkOf(grounding) : undefined,
  sections: report.sections.filter((s) => s.items.length).map((s) => ({ heading: s.heading, count: countText(s.items), findings: s.items })),
  doubtful: new Set(grounding?.evidence_unconfirmed),
  review: report.review_areas,
  gaps: report.data_gaps,
  origin: originOf(meta.source, sample),
  mark: markOf(sample),
});

export const isDoubtful = (content: Content, e: Finding["evidence"][number]) => content.doubtful.has(lineOf(e));
