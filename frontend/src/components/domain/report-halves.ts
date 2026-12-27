"use client";

import { useMemo } from "react";
import { KIND_LABEL, type ReportKind } from "@/lib/assistant";
import { useFilters, useOurs } from "@/lib/queries";
import type { Half } from "@/lib/sheet/parts";

type ReportHalf = Half & { href?: string };

/**
 * Whom a report is about, as the two halves of a board: two teams, or one team or player with the type of the report
 * next to it. The board over a saved report and the sheets that are saved from it show the same.
 */
export function useReportHalves(kind: string | undefined, subjectId: string | null | undefined): { type: string; left: ReportHalf; right: ReportHalf } {
  const { data } = useFilters();
  const ours = useOurs();
  return useMemo(() => {
    const type = kind ? (KIND_LABEL[kind as ReportKind] ?? "Report") : "";
    const team = (id: string | null | undefined, tone?: "us" | "them"): ReportHalf | undefined => {
      const t = data?.teams.find((x) => x.id === id);
      return t && { tone: tone ?? (ours.has(t.id) ? "us" : "them"), name: t.name, href: `/teams/${encodeURIComponent(t.id)}` };
    };
    if (kind === "compare") {
      const [a, b] = (subjectId ?? "").split(":");
      const [left, right] = [team(a, "us"), team(b, "them")];
      if (left && right) return { type, left, right };
    }
    const player = kind && kind !== "team" ? data?.players.find((p) => p.id === subjectId) : undefined;
    const about: ReportHalf | undefined = player ? { tone: ours.has(player.team_id ?? "") ? "us" : "them", name: player.name, href: `/players/${encodeURIComponent(player.id)}` } : kind !== "player" ? team(subjectId) : undefined;
    return { type, left: about ?? { tone: "plain", name: type }, right: { tone: "blank", name: about && type } };
  }, [data, ours, kind, subjectId]);
}
