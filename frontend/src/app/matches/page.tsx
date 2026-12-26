import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { MatchesView } from "@/components/views/matches-view";

export const metadata: Metadata = { title: "Match Analysis" };

export default function MatchesPage() {
  return (
    <Suspense fallback={<PageLoading title="Matches" size="title" left={{ tone: "plain", name: "Matches" }} right="blank" />}>
      <MatchesView />
    </Suspense>
  );
}
