import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { LoadingBlock } from "@/components/kit/states";
import { MapsView } from "@/components/views/maps-view";

export const metadata: Metadata = { title: "Map Analytics" };

export default function MapsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Map analytics"
        title="Map pool"
        description="Which side each map favors, how often the spike goes down and how rounds end, with the current filters. Open a map for its fight zones, sites, teams and agent picks."
      />
      <Suspense fallback={<LoadingBlock rows={10} />}>
        <MapsView />
      </Suspense>
    </>
  );
}
