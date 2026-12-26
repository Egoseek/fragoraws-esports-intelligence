import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { PlayerProfileView } from "@/components/views/player-profile-view";

export const metadata: Metadata = { title: "Player profile" };

export default function PlayerPage({ params }: PageProps<"/players/[playerId]">) {
  return (
    <Suspense fallback={<PageLoading title="Player profile" size="versus" left="plain" right="average" />}>
      {params.then(({ playerId }) => (
        <PlayerProfileView id={decodeURIComponent(playerId)} />
      ))}
    </Suspense>
  );
}
