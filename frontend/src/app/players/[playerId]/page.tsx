import { Suspense } from "react";
import { LoadingBlock } from "@/components/kit/states";
import { PlayerProfileView } from "@/components/views/player-profile-view";

export default function PlayerPage({ params }: PageProps<"/players/[playerId]">) {
  return <Suspense fallback={<LoadingBlock rows={12} />}>{params.then(({ playerId }) => <PlayerProfileView id={decodeURIComponent(playerId)} />)}</Suspense>;
}
