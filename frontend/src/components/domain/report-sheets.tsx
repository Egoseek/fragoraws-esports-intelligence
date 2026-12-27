"use client";

import { useCallback } from "react";
import { SaveWindow } from "@/components/save/save-window";
import { useStatus } from "@/lib/queries";
import type { Grounding, Report, ReportMeta } from "@/lib/report";
import { reportSheets } from "@/lib/sheet/report";
import { useReportHalves } from "./report-halves";

/** A report with what is known about it. */
export type FinishedReport = { report: Report; meta: ReportMeta; grounding?: Grounding | null; kind: string; subjectId: string | null };

/** A report as a picture and on pages of paper. */
export default function ReportSheets({ report, meta, grounding, kind, subjectId }: FinishedReport) {
  const { type, left, right } = useReportHalves(kind, subjectId);
  const sample = !!useStatus().data?.sample_data;
  const { source, createdAt, scopeText, question } = meta;
  const make = useCallback(
    () => reportSheets({ report, meta: { source, createdAt, scopeText, question }, grounding, kind: kind === "compare" ? "Matchup report" : type, left, right, sample }),
    [report, source, createdAt, scopeText, question, grounding, kind, type, left, right, sample],
  );
  return <SaveWindow title="Save or print the report" make={make} />;
}
