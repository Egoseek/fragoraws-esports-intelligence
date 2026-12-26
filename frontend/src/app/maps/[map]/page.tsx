import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { MapDetailView } from "@/components/views/map-detail-view";

export const metadata: Metadata = { title: "Map" };

export default function MapPage() {
  return (
    <Page loading={<PageLoading title="Map" size="versus" left="attack" right="defense" />}>
      <MapDetailView />
    </Page>
  );
}
