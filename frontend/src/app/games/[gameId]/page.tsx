import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingBlock } from "@/components/kit/states";
import { GameView } from "@/components/views/game-view";

export const metadata: Metadata = { title: "Map breakdown" };

export default function GamePage({ params }: PageProps<"/games/[gameId]">) {
  return <Suspense fallback={<LoadingBlock rows={12} />}>{params.then(({ gameId }) => <GameView id={decodeURIComponent(gameId)} />)}</Suspense>;
}
