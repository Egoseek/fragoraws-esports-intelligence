import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { LoadingBlock } from "@/components/kit/states";
import { TeamsView } from "@/components/views/teams-view";

export const metadata: Metadata = { title: "Teams" };

export default function TeamsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Team scouting"
        title="Teams"
        description="Results, side balance and opening duels for every team in scope. Open a team for its full scouting profile, or compare two teams directly."
      />
      <Suspense fallback={<LoadingBlock rows={10} />}>
        <TeamsView />
      </Suspense>
    </>
  );
}
