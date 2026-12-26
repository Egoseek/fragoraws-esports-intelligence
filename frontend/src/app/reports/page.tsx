import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { ReportsView } from "@/components/views/reports-view";

export const metadata: Metadata = { title: "Reports & Settings" };

export default function ReportsPage() {
  return (
    <Page loading={<PageLoading title="Reports & Settings" size="title" left="plain" right="blank" />}>
      <ReportsView />
    </Page>
  );
}
