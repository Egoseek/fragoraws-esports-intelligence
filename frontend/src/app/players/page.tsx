import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { PlayersView } from "@/components/views/players-view";

export const metadata: Metadata = { title: "Players" };

export default function PlayersPage() {
  return (
    <Suspense fallback={<PageLoading title="Players" size="title" left={{ tone: "plain", name: "Players" }} right="blank" />}>
      <PlayersView />
    </Suspense>
  );
}
