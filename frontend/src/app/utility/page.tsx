import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { UtilityView } from "@/components/views/utility-view";

export const metadata: Metadata = { title: "Utility" };

export default function UtilityPage() {
  return (
    <Suspense fallback={<PageLoading title="Utility" size="title" left={{ tone: "plain", name: "Utility" }} right="blank" />}>
      <UtilityView />
    </Suspense>
  );
}
