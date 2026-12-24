import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { LoadingBlock } from "@/components/kit/states";
import { MatchesView } from "@/components/views/matches-view";

export const metadata: Metadata = { title: "Match Analysis" };

export default function MatchesPage() {
  return (
    <>
      <PageHeader
        eyebrow="Match analysis"
        title="Matches"
        description="Every ingested series, filterable by team, opponent and the global scope (event, map, dates). Open a map for the round-by-round breakdown."
      />
      <Suspense fallback={<LoadingBlock rows={12} />}>
        <MatchesView />
      </Suspense>
    </>
  );
}
