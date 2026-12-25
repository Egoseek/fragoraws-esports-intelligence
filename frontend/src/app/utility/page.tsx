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
        description="How often each ability is used, when in the round, and from where. Choose a team, a player, an agent or a side. Every number counts the ability uses that GRID logged in its match feed."
      />
      <Suspense fallback={<LoadingBlock rows={12} />}>
        <UtilityView />
      </Suspense>
    </>
  );
}
