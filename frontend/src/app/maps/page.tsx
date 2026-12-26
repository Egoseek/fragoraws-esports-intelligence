import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { MapsView } from "@/components/views/maps-view";

export const metadata: Metadata = { title: "Maps" };

export default function MapsPage() {
  return (
    <Suspense fallback={<PageLoading title="Maps" size="title" left={{ tone: "plain", name: "Maps" }} right="blank" />}>
      <MapsView />
    </Suspense>
  );
}
