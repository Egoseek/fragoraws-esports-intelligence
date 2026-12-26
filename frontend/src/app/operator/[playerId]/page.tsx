import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { PlayerOperatorView } from "@/components/views/operator-player-view";

export const metadata: Metadata = { title: "Operator profile" };

export default function PlayerOperatorPage() {
  return (
    <Page loading={<PageLoading title="Operator profile" size="versus" left="plain" right="average" />}>
      <PlayerOperatorView />
    </Page>
  );
}
