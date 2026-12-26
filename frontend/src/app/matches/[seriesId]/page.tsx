import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { SeriesView } from "@/components/views/series-view";

export const metadata: Metadata = { title: "Match" };

export default function SeriesPage({ params }: PageProps<"/matches/[seriesId]">) {
  return <Suspense fallback={<PageLoading title="Match" size="duel" left="us" right="them" />}>{params.then(({ seriesId }) => <SeriesView id={decodeURIComponent(seriesId)} />)}</Suspense>;
}
