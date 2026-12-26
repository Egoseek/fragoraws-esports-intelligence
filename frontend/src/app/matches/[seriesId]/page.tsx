import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { SeriesView } from "@/components/views/series-view";

export const metadata: Metadata = { title: "Match" };

export default function SeriesPage() {
  return (
    <Page loading={<PageLoading title="Match" size="duel" left="us" right="them" />}>
      <SeriesView />
    </Page>
  );
}
