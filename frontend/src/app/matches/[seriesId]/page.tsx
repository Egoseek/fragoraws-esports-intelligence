import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingBlock } from "@/components/kit/states";
import { SeriesView } from "@/components/views/series-view";

export const metadata: Metadata = { title: "Match" };

export default function SeriesPage({ params }: PageProps<"/matches/[seriesId]">) {
  return <Suspense fallback={<LoadingBlock rows={8} />}>{params.then(({ seriesId }) => <SeriesView id={decodeURIComponent(seriesId)} />)}</Suspense>;
}
