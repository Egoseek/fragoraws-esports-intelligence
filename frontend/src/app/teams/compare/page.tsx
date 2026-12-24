import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { LoadingBlock } from "@/components/kit/states";
import { TeamCompareView } from "@/components/views/team-compare-view";

export const metadata: Metadata = { title: "Compare teams" };

export default function ComparePage() {
  return (
    <>
      <PageHeader eyebrow="Team scouting" title="Compare teams" description="Two teams side by side within the current scope. Sample sizes are shown next to every rate." />
      <Suspense fallback={<LoadingBlock rows={10} />}>
        <TeamCompareView />
      </Suspense>
    </>
  );
}
