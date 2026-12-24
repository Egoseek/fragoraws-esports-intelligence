import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { LoadingBlock } from "@/components/kit/states";
import { AssistantView } from "@/components/views/assistant-view";

export const metadata: Metadata = { title: "AI Scouting Assistant" };

export default function AssistantPage() {
  return (
    <>
      <PageHeader
        eyebrow="AI scouting assistant"
        title="Scouting Assistant"
        description="Opponent reports, player tendencies, matchups and free-form questions, written from the platform's own statistics. Every finding is marked as an observation or a hypothesis, and every figure is checked against the data."
      />
      <Suspense fallback={<LoadingBlock rows={10} />}>
        <AssistantView />
      </Suspense>
    </>
  );
}
