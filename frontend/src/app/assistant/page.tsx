import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { AssistantView } from "@/components/views/assistant-view";

export const metadata: Metadata = { title: "Scouting Desk" };

export default function AssistantPage() {
  return (
    <Page loading={<PageLoading title="Scouting Desk" size="title" left={{ tone: "plain", name: "Scouting Desk" }} right="blank" />}>
      <AssistantView />
    </Page>
  );
}
