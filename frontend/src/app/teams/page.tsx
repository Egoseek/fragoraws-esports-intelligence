import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { TeamsView } from "@/components/views/teams-view";

export const metadata: Metadata = { title: "Teams" };

export default function TeamsPage() {
  return (
    <Suspense fallback={<PageLoading title="Teams" size="title" left={{ tone: "plain", name: "Teams" }} right="blank" />}>
      <TeamsView />
    </Suspense>
  );
}
