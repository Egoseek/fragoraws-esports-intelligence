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
        description="Find a series by team, opponent, event, map or date. Open one of its maps to go through the rounds: buys, first kills, plants and every kill on the map."
      />
      <Suspense fallback={<LoadingBlock rows={12} />}>
        <MatchesView />
      </Suspense>
    </>
  );
}
