import { Suspense } from "react";
import { OverviewLoading, OverviewView } from "@/components/views/overview-view";

export default function OverviewPage() {
  return (
    <Suspense fallback={<OverviewLoading />}>
      <OverviewView />
    </Suspense>
  );
}
