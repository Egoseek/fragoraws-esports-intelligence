import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { ReportsView } from "@/components/views/reports-view";

export const metadata: Metadata = { title: "Reports & Settings" };

export default function ReportsPage() {
  return (
    <Suspense fallback={<PageLoading title="Reports & Settings" size="title" left="plain" right="blank" />}>
      <ReportsView />
    </Suspense>
  );
}
