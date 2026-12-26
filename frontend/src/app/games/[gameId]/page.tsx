import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoading } from "@/components/shell/desk";
import { GameView } from "@/components/views/game-view";

export const metadata: Metadata = { title: "Map breakdown" };

export default function GamePage({ params }: PageProps<"/games/[gameId]">) {
  return <Suspense fallback={<PageLoading title="Map" size="duel" left="us" right="them" />}>{params.then(({ gameId }) => <GameView id={decodeURIComponent(gameId)} />)}</Suspense>;
}
