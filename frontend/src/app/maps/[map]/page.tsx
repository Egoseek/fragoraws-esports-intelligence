import { Suspense } from "react";
import { LoadingBlock } from "@/components/kit/states";
import { MapDetailView } from "@/components/views/map-detail-view";

export default function MapPage({ params }: PageProps<"/maps/[map]">) {
  return (
    <Suspense fallback={<LoadingBlock rows={14} />}>
      {params.then(({ map }) => <MapDetailView map={decodeURIComponent(map).toLowerCase()} />)}
    </Suspense>
  );
}
