import { Page } from "@/components/shell/page";
import { OverviewLoading, OverviewView } from "@/components/views/overview-view";

export default function OverviewPage() {
  return (
    <Page loading={<OverviewLoading />}>
      <OverviewView />
    </Page>
  );
}
