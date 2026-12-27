import type { S } from "./api";
import { num, plural } from "./format";

/** The words around a scouting report. The page, the picture and the PDF of a report take them from here. */

export type Report = S["ScoutingReport"];
export type Finding = S["Finding"];
export type Evidence = S["Evidence"];
export type Grounding = S["Grounding"];

export type ReportMeta = {
  source: "ai" | "template" | string;
  createdAt?: string | null;
  scopeText?: string | null;
  /** The coach's question, or the focus given for a team, player or matchup report. */
  question?: string | null;
};

/** The engine that works without AI, by the same name everywhere. */
const OFFLINE_RULES = "Offline rules (no AI)";

/** Who wrote a report. The README names the AI service, the app does not. */
export const writerOf = (source: string) => (source === "ai" ? "AI" : OFFLINE_RULES);

/** The same words as in the list of the figure check, see `check_evidence` in the backend. */
export const lineOf = (e: Evidence) => `${e.label}: ${e.value} (${e.sample})`;

/** "3 observations, 1 hypothesis" */
export function countText(items: Finding[]): string {
  const seen = items.filter((f) => f.kind === "observation").length;
  const open = items.length - seen;
  return [seen && plural(seen, "observation"), open && plural(open, "hypothesis", "hypotheses")].filter(Boolean).join(", ");
}

export type Check = {
  /** How many of the figures and of the evidence lines were confirmed. Without anything to count there is a `note`. */
  counts: ({ found: number; of: number; label: string } | { note: string })[];
  /** What the reader has to look at, with the lines it is about. */
  warnings: { text: string; lines?: string[] }[];
  sum: string;
};

/** What the figure check found: figures that exist in the data, and evidence values that stand next to their sample. */
export function checkOf(g: Grounding): Check {
  const counts: Check["counts"] = [g.figures_checked > 0 ? { found: g.figures_matched, of: g.figures_checked, label: "figures were found in the data" } : { note: "This report has no figures to compare." }];
  if (g.evidence_checked > 0) counts.push({ found: g.evidence_confirmed, of: g.evidence_checked, label: "evidence lines have the right sample" });
  else if (g.evidence_items > 0) counts.push({ note: "The evidence lines of this report were not checked." });

  const warnings: Check["warnings"] = [];
  if (g.unmatched.length) warnings.push({ text: `Not found in the data: ${g.unmatched.join(", ")}. Check these figures before you use the report.` });
  if (g.evidence_unconfirmed.length) warnings.push({ text: "Value and sample do not stand together in the data. Marked with “!” below:", lines: g.evidence_unconfirmed });
  if (g.observations_without_evidence) warnings.push({ text: `${plural(g.observations_without_evidence, "observation")} without evidence` });
  return {
    counts,
    warnings,
    sum: `${plural(g.observations, "observation")}, ${plural(g.hypotheses, "hypothesis", "hypotheses")}, ${plural(g.evidence_items, "evidence line")}. The check compares numbers. Whether a sentence draws the right conclusion is for you to judge.`,
  };
}

/** "171 of 171" */
export const ofText = ({ found, of }: { found: number; of: number }) => `${num(found)} of ${num(of)}`;

/** Who wrote the report and what it may be used for. `sample` is undefined until the app knows which data it has. */
export function originOf(source: string, sample: boolean | undefined): string[] {
  return [
    `${source === "ai" ? "Written by AI from the statistics in this app." : "Put together by fixed rules from the statistics in this app. No AI was used."} A hypothesis is an interpretation to check on video.`,
    ...(sample === undefined ? [] : [sample ? "Teams, players and results are fictional sample data." : "Contains figures from GRID match data, licensed for the hackathon only. Keep this report inside the team."]),
  ];
}
