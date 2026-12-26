import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { GameView } from "@/components/views/game-view";

export const metadata: Metadata = { title: "Map breakdown" };

export default function GamePage() {
  return (
    <Page loading={<PageLoading title="Map" size="duel" left="us" right="them" />}>
      <GameView />
    </Page>
  );
}
