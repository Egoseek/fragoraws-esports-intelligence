import type { Metadata } from "next";
import { PageLoading } from "@/components/shell/desk";
import { Page } from "@/components/shell/page";
import { MatchesView } from "@/components/views/matches-view";

export const metadata: Metadata = { title: "Match Analysis" };

export default function MatchesPage() {
  return (
    <Page loading={<PageLoading title="Matches" size="title" left={{ tone: "plain", name: "Matches" }} right="blank" />}>
      <MatchesView />
    </Page>
  );
}
