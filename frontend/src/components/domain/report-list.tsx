"use client";

import { DataTable } from "@/components/kit/data-table";
import type { S } from "@/lib/api";
import { KIND_LABEL, type ReportKind } from "@/lib/assistant";
import { DASH, localDate, num } from "@/lib/format";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { ScopedLink } from "./links";
import { GROUNDING_INFO, SourceBadge } from "./scouting-report";

export const useReports = () => useApi<S["ReportSummary"][]>("/reports", undefined, { staleTime: 0 });

const reportHref = (id: number) => `/reports?id=${id}`;

/** Saved reports, the latest first. */
export function ReportList({ rows, limit }: { rows: S["ReportSummary"][]; limit: number }) {
  const { withScope } = useScope();
  return (
    <DataTable
      caption="Saved reports"
      rows={rows}
      rowKey={(r) => String(r.id)}
      rowHref={(r) => withScope(reportHref(r.id))}
      defaultSort="created"
      limit={limit}
      unit="reports"
      columns={[
        {
          key: "title",
          header: "Report",
          className: "h-14 min-w-52 whitespace-normal",
          sort: (r) => r.title,
          cell: (r) => (
            <ScopedLink href={reportHref(r.id)} className="type-wide text-base leading-tight underline-offset-3 hover:underline">
              {r.title}
            </ScopedLink>
          ),
        },
        { key: "kind", header: "Type", sort: (r) => r.kind, cell: (r) => KIND_LABEL[r.kind as ReportKind] ?? r.kind },
        { key: "source", header: "Written by", sort: (r) => r.source, cell: (r) => <SourceBadge source={r.source} /> },
        {
          key: "check",
          header: "Figure check",
          align: "right",
          info: GROUNDING_INFO,
          sort: (r) => (r.figures_checked ? (r.figures_matched ?? 0) / r.figures_checked : null),
          cell: (r) =>
            r.figures_checked ? (
              <span className="inline-flex items-center gap-2">
                {r.figures_matched !== r.figures_checked && (
                  <span className="grid size-4 place-items-center bg-warn text-xs leading-none font-bold text-ink" aria-hidden>
                    !
                  </span>
                )}
                {num(r.figures_matched)} of {num(r.figures_checked)}
              </span>
            ) : (
              DASH
            ),
        },
        { key: "created", header: "Saved", align: "right", sort: (r) => r.created_at, cell: (r) => localDate(r.created_at) },
      ]}
    />
  );
}
