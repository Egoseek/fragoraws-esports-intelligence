import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { LoadingBlock } from "@/components/kit/states";
import { OverviewView } from "@/components/views/overview-view";

export default function OverviewPage() {
  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title="Scouting dashboard"
        description="League-wide picture for the selected scope: activity, the map pool, standout players and side balance. Every number is computed from ingested GRID match data."
      />
      <Suspense fallback={<LoadingBlock rows={8} />}>
        <OverviewView />
      </Suspense>
    </>
  );
}
