import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { TeamProfileView } from "@/components/views/team-profile-view";

export const metadata: Metadata = { title: "Team profile" };

export default function TeamPage({ params }: PageProps<"/teams/[teamId]">) {
  return (
    <Suspense fallback={<PageLoading title="Team profile" size="versus" left="plain" right="average" />}>
      {params.then(({ teamId }) => (
        <TeamProfileView id={decodeURIComponent(teamId)} />
      ))}
    </Suspense>
  );
}
