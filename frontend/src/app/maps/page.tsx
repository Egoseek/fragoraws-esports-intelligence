import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { MapsView } from "@/components/views/maps-view";

export const metadata: Metadata = { title: "Maps" };

export default function MapsPage() {
  return (
    <Page loading={<PageLoading title="Maps" size="title" left={{ tone: "plain", name: "Maps" }} right="blank" />}>
      <MapsView />
    </Page>
  );
}
