import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { TeamProfileView } from "@/components/views/team-profile-view";

export const metadata: Metadata = { title: "Team profile" };

export default function TeamPage() {
  return (
    <Page loading={<PageLoading title="Team profile" size="versus" left="plain" right="average" />}>
      <TeamProfileView />
    </Page>
  );
}
