import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { PlayerOperatorView } from "@/components/views/operator-player-view";

export const metadata: Metadata = { title: "Operator profile" };

export default function PlayerOperatorPage({ params }: PageProps<"/operator/[playerId]">) {
  return (
    <Suspense fallback={<PageLoading title="Operator profile" size="versus" left="plain" right="average" />}>
      {params.then(({ playerId }) => (
        <PlayerOperatorView id={decodeURIComponent(playerId)} />
      ))}
    </Suspense>
  );
}
