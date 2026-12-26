import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { MapDetailView } from "@/components/views/map-detail-view";

export const metadata: Metadata = { title: "Map" };

export default function MapPage({ params }: PageProps<"/maps/[map]">) {
  return <Suspense fallback={<PageLoading title="Map" size="versus" left="attack" right="defense" />}>{params.then(({ map }) => <MapDetailView map={decodeURIComponent(map).toLowerCase()} />)}</Suspense>;
}
