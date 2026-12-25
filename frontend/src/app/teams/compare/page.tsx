import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { LoadingBlock } from "@/components/kit/states";
import { TeamCompareView } from "@/components/views/team-compare-view";

export const metadata: Metadata = { title: "Compare teams" };

export default function ComparePage() {
  return (
    <>
      <PageHeader eyebrow="Team scouting" title="Compare teams" description="Compares two teams round by round and map by map, and tests which differences are clear and which may be chance." />
      <Suspense fallback={<LoadingBlock rows={10} />}>
        <TeamCompareView />
      </Suspense>
    </>
  );
}
