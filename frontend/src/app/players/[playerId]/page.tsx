import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { PlayerProfileView } from "@/components/views/player-profile-view";

export const metadata: Metadata = { title: "Player profile" };

export default function PlayerPage() {
  return (
    <Page loading={<PageLoading title="Player profile" size="versus" left="plain" right="average" />}>
      <PlayerProfileView />
    </Page>
  );
}
