import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { AssistantView } from "@/components/views/assistant-view";

export const metadata: Metadata = { title: "AI Scouting Assistant" };

export default function AssistantPage() {
  return (
    <Suspense fallback={<PageLoading title="Scouting Assistant" size="title" left={{ tone: "plain", name: "Scouting Assistant" }} right="blank" />}>
      <AssistantView />
    </Suspense>
  );
}
