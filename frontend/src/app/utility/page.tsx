import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { LoadingBlock } from "@/components/kit/states";
import { UtilityView } from "@/components/views/utility-view";

export const metadata: Metadata = { title: "Utility Analytics" };

export default function UtilityPage() {
  return (
    <>
      <PageHeader
        eyebrow="Utility analytics"
        title="Utility"
        description="Ability usage rates, timing, set-up positions and recurring opening sequences. Filter to a team, player, agent or side; everything is computed from ability-use events in the GRID feed."
      />
      <Suspense fallback={<LoadingBlock rows={12} />}>
        <UtilityView />
      </Suspense>
    </>
  );
}
