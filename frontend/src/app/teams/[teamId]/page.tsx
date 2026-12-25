import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingBlock } from "@/components/kit/states";
import { TeamProfileView } from "@/components/views/team-profile-view";

export const metadata: Metadata = { title: "Team profile" };

export default function TeamPage({ params }: PageProps<"/teams/[teamId]">) {
  return <Suspense fallback={<LoadingBlock rows={12} />}>{params.then(({ teamId }) => <TeamProfileView id={decodeURIComponent(teamId)} />)}</Suspense>;
}
