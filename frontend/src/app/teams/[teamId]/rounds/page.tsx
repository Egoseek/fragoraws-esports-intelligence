import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { TeamRoundsView } from "@/components/views/team-rounds-view";

export const metadata: Metadata = { title: "Rounds behind a number" };

export default function TeamRoundsPage() {
  return (
    <Page loading={<PageLoading title="Rounds behind a number" size="versus" left="plain" right="average" />}>
      <TeamRoundsView />
    </Page>
  );
}
