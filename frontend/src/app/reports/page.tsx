import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { LoadingBlock } from "@/components/kit/states";
import { ReportsView } from "@/components/views/reports-view";

export const metadata: Metadata = { title: "Reports & Settings" };

export default function ReportsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="Reports & Settings"
        description="Saved scouting reports, what the database holds, and how the AI assistant is configured."
      />
      <Suspense fallback={<LoadingBlock rows={10} />}>
        <ReportsView />
      </Suspense>
    </>
  );
}
