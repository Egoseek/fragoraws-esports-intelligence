import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { PrepView } from "@/components/views/prep-view";

export const metadata: Metadata = { title: "Match Prep" };

export default function PrepPage() {
  return (
    <Suspense fallback={<PageLoading title="Match prep" left="us" right="them" />}>
      <PrepView />
    </Suspense>
  );
}
