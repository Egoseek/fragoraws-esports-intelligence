import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { PlayersView } from "@/components/views/players-view";

export const metadata: Metadata = { title: "Players" };

export default function PlayersPage() {
  return (
    <Page loading={<PageLoading title="Players" size="title" left={{ tone: "plain", name: "Players" }} right="blank" />}>
      <PlayersView />
    </Page>
  );
}
