"use client";

import { useCallback } from "react";
import { SaveWindow } from "@/components/save/save-window";
import { useAgents } from "@/lib/agents";
import type { S } from "@/lib/api";
import { trustNote } from "@/lib/prep";
import { useStatus } from "@/lib/queries";
import { prepSheets } from "@/lib/sheet/prep";

/** The page of a match prep as a picture and on pages of paper. */
export default function PrepSheets({ d, filters, reliability }: { d: S["PrepOut"]; filters: string; reliability: S["ReliabilityOut"] | undefined }) {
  const agent = useAgents().name;
  const sample = !!useStatus().data?.sample_data;
  const trust = trustNote(reliability);
  const make = useCallback(() => prepSheets({ d, trust, filters, agent, sample }), [d, trust, filters, agent, sample]);
  return <SaveWindow title="Save or print the match prep" make={make} />;
}
