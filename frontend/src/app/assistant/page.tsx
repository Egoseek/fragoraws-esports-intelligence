import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { LoadingBlock } from "@/components/kit/states";
import { AssistantView } from "@/components/views/assistant-view";

export const metadata: Metadata = { title: "AI Scouting Assistant" };

export default function AssistantPage() {
  return (
    <>
      <div className="no-print">
        <PageHeader
          eyebrow="AI scouting assistant"
          title="Scouting Assistant"
          description="Reports on a team, a player or a matchup, and answers to your own questions, built from the statistics in this app. Every finding is marked as an observation or a hypothesis. Figures are compared with the data, except whole numbers up to 10, and any that do not match are listed."
        />
      </div>
      <Suspense fallback={<LoadingBlock rows={10} />}>
        <AssistantView />
      </Suspense>
    </>
  );
}
