import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { LoadingBlock } from "@/components/kit/states";
import { PlayersView } from "@/components/views/players-view";

export const metadata: Metadata = { title: "Players" };

export default function PlayersPage() {
  return (
    <>
      <PageHeader
        eyebrow="Player intelligence"
        title="Players"
        description="Individual output, opening duels and trading for every player in the current filters. Players with fewer than 100 rounds stay hidden until you search for them or lower the minimum."
      />
      <Suspense fallback={<LoadingBlock rows={12} />}>
        <PlayersView />
      </Suspense>
    </>
  );
}
