import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { TeamCompareView } from "@/components/views/team-compare-view";

export const metadata: Metadata = { title: "Compare teams" };

export default function ComparePage() {
  return (
    <Page loading={<PageLoading title="Compare teams" size="versus" left="us" right="them" />}>
      <TeamCompareView />
    </Page>
  );
}
