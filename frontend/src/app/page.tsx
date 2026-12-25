import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { OverviewFallback, OverviewView } from "@/components/views/overview-view";

export default function OverviewPage() {
  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title="Scouting and match prep for VALORANT coaches"
        description="Pick the next opponent and get one page for the team meeting: what stands out, which maps separate the teams and which rounds to watch. Rates come with the number of rounds or maps behind them."
      />
      <Suspense fallback={<OverviewFallback />}>
        <OverviewView />
      </Suspense>
    </>
  );
}
