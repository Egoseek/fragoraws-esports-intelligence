import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { TeamCompareView } from "@/components/views/team-compare-view";

export const metadata: Metadata = { title: "Compare teams" };

export default function ComparePage() {
  return (
    <Suspense fallback={<PageLoading title="Compare teams" size="versus" left="us" right="them" />}>
      <TeamCompareView />
    </Suspense>
  );
}
