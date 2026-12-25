import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { LoadingBlock } from "@/components/kit/states";
import { PrepView } from "@/components/views/prep-view";

export const metadata: Metadata = { title: "Match Prep" };

export default function PrepPage() {
  return (
    <>
      <PageHeader
        eyebrow="Match prep"
        title="Prepare the next match"
        description="One page for the meeting before a match: what stands out about the opponent, where the two teams meet, which maps separate them, and which rounds to watch."
      />
      <Suspense fallback={<LoadingBlock rows={12} />}>
        <PrepView />
      </Suspense>
    </>
  );
}
