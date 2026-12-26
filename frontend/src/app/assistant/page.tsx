import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { AssistantView } from "@/components/views/assistant-view";

export const metadata: Metadata = { title: "AI Scouting Assistant" };

export default function AssistantPage() {
  return (
    <Page loading={<PageLoading title="Scouting Assistant" size="title" left={{ tone: "plain", name: "Scouting Assistant" }} right="blank" />}>
      <AssistantView />
    </Page>
  );
}
