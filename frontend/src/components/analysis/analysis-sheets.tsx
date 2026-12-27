"use client";

import { useCallback } from "react";
import { SaveWindow } from "@/components/save/save-window";
import type { Analysis } from "@/lib/analysis/data";
import { useOutlines } from "@/lib/outlines";
import { useStatus } from "@/lib/queries";
import { describeScope, useScope } from "@/lib/scope";
import { analysisSheets } from "@/lib/sheet/analysis";

/** The result of the match analysis as a picture and on one page of paper. */
export default function AnalysisSheets({ a }: { a: Analysis }) {
  const { scope } = useScope();
  const outlines = useOutlines();
  const data = describeScope(scope);
  const sample = !!useStatus().data?.sample_data;
  const make = useCallback(() => analysisSheets(a, outlines, data, sample), [a, outlines, data, sample]);
  return <SaveWindow title="Save or print the result" make={make} />;
}
