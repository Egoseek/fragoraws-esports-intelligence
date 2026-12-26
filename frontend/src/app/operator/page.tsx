import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { OperatorView } from "@/components/views/operator-view";

export const metadata: Metadata = { title: "Operator" };

export default function OperatorPage() {
  return (
    <Suspense fallback={<PageLoading title="Operator" size="title" left={{ tone: "plain", name: "Operator" }} right="blank" />}>
      <OperatorView />
    </Suspense>
  );
}
