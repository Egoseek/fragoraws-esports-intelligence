import type { Metadata } from "next";
import { Page } from "@/components/shell/page";
import { AnalysisView } from "@/components/views/analysis-view";

export const metadata: Metadata = { title: "AI match analysis" };

export default function AnalysisPage() {
  return (
    <Page name="analysis" loading={<div className="analysis" aria-busy="true" />}>
      <AnalysisView />
    </Page>
  );
}
