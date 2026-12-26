import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { PrepView } from "@/components/views/prep-view";

export const metadata: Metadata = { title: "Match Prep" };

export default function PrepPage() {
  return (
    <Page loading={<PageLoading title="Match prep" left="us" right="them" />}>
      <PrepView />
    </Page>
  );
}
