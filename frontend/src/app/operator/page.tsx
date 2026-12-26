import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { OperatorView } from "@/components/views/operator-view";

export const metadata: Metadata = { title: "Operator" };

export default function OperatorPage() {
  return (
    <Page loading={<PageLoading title="Operator" size="title" left={{ tone: "plain", name: "Operator" }} right="blank" />}>
      <OperatorView />
    </Page>
  );
}
