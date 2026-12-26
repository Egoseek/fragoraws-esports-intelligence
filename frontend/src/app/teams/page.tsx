import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { TeamsView } from "@/components/views/teams-view";

export const metadata: Metadata = { title: "Teams" };

export default function TeamsPage() {
  return (
    <Page loading={<PageLoading title="Teams" size="title" left={{ tone: "plain", name: "Teams" }} right="blank" />}>
      <TeamsView />
    </Page>
  );
}
