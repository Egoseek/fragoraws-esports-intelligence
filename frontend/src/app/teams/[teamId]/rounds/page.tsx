import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { TeamRoundsView } from "@/components/views/team-rounds-view";

export const metadata: Metadata = { title: "Rounds behind a number" };

export default function TeamRoundsPage({ params }: PageProps<"/teams/[teamId]/rounds">) {
  return (
    <Suspense fallback={<PageLoading title="Rounds behind a number" size="versus" left="plain" right="average" />}>
      {params.then(({ teamId }) => (
        <TeamRoundsView id={decodeURIComponent(teamId)} />
      ))}
    </Suspense>
  );
}
