import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingBlock } from "@/components/kit/states";
import { PlayerOperatorView } from "@/components/views/operator-view";

export const metadata: Metadata = { title: "Operator profile" };

export default function PlayerOperatorPage({ params }: PageProps<"/operator/[playerId]">) {
  return (
    <Suspense fallback={<LoadingBlock rows={12} />}>
      {params.then(({ playerId }) => <PlayerOperatorView id={decodeURIComponent(playerId)} />)}
    </Suspense>
  );
}
