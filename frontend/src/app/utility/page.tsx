import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { UtilityView } from "@/components/views/utility-view";

export const metadata: Metadata = { title: "Utility" };

export default function UtilityPage() {
  return (
    <Page loading={<PageLoading title="Utility" size="title" left={{ tone: "plain", name: "Utility" }} right="blank" />}>
      <UtilityView />
    </Page>
  );
}
