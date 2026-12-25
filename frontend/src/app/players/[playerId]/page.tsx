import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingBlock } from "@/components/kit/states";
import { PlayerProfileView } from "@/components/views/player-profile-view";

export const metadata: Metadata = { title: "Player profile" };

export default function PlayerPage({ params }: PageProps<"/players/[playerId]">) {
  return <Suspense fallback={<LoadingBlock rows={12} />}>{params.then(({ playerId }) => <PlayerProfileView id={decodeURIComponent(playerId)} />)}</Suspense>;
}
