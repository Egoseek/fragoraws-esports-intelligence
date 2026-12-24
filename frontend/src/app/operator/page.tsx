import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/kit/page-header";
import { LoadingBlock } from "@/components/kit/states";
import { OperatorView } from "@/components/views/operator-view";

export const metadata: Metadata = { title: "Operator Profiler" };

export default function OperatorPage() {
  return (
    <>
      <PageHeader
        eyebrow="Operator profiler"
        title="Operator"
        description="Who buys the Operator, on which maps, how often it converts into kills and opening picks, and where those kills are taken from."
      />
      <Suspense fallback={<LoadingBlock rows={12} />}>
        <OperatorView />
      </Suspense>
    </>
  );
}
