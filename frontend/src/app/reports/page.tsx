import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { LoadingBlock } from "@/components/kit/states";
import { ReportsView } from "@/components/views/reports-view";

export const metadata: Metadata = { title: "Reports & Settings" };

export default function ReportsPage() {
  return (
    <>
      <div className="no-print">
        <PageHeader
          eyebrow="Workspace"
          title="Reports & Settings"
          description="Your saved scouting reports, which matches the numbers come from, how the app's own rules were tested, and how the assistant is set up."
        />
      </div>
      <Suspense fallback={<LoadingBlock rows={10} />}>
        <ReportsView />
      </Suspense>
    </>
  );
}
