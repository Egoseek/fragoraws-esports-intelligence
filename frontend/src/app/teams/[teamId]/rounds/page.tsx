import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingBlock } from "@/components/kit/states";
import { TeamRoundsView } from "@/components/views/team-rounds-view";

export const metadata: Metadata = { title: "Rounds behind a number" };

export default function TeamRoundsPage({ params }: PageProps<"/teams/[teamId]/rounds">) {
  return <Suspense fallback={<LoadingBlock rows={12} />}>{params.then(({ teamId }) => <TeamRoundsView id={decodeURIComponent(teamId)} />)}</Suspense>;
}
