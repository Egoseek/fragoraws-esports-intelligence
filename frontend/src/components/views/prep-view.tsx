"use client";

import { MapBoard } from "@/components/domain/map-board";
import { PrepBoard } from "@/components/domain/prep-board";
import { Lineups, Meetings, ShortVersion, Situations } from "@/components/domain/prep-sections";
import { Sections } from "@/components/kit/sections";
import { EmptyState, ErrorState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Desk, PageBody } from "@/components/shell/desk";
import type { S } from "@/lib/api";
import { useMatchup } from "@/lib/matchup";
import { usePageTitle } from "@/lib/page-title";
import { useApi } from "@/lib/queries";
import { describeScope, useScope } from "@/lib/scope";

export function PrepView() {
  const { scope, params } = useScope();
  const { us, them, teams, homes, opponents, ready, waiting, failed, pickUs, pickThem } = useMatchup();
  const prep = useApi<S["PrepOut"]>(ready ? "/prep" : null, { ...params, us, them });
  const reliability = useApi<S["ReliabilityOut"]>("/reliability", undefined, { staleTime: 60 * 60_000 });
  usePageTitle(ready && prep.data ? `${prep.data.us.name} vs ${prep.data.them.name}` : null);

  return (
    <Sections>
      <PrepBoard
        us={teams.find((t) => t.id === us)}
        them={teams.find((t) => t.id === them)}
        homes={homes}
        opponents={opponents}
        d={ready && !prep.isPlaceholderData ? prep.data : undefined}
        narrowed={!!(scope.event || scope.map || scope.date_from || scope.date_to)}
        onUs={pickUs}
        onThem={pickThem}
      />
      <Desk />
      <PageBody>
        {ready ? (
          <QueryView query={prep} loading={<LoadingBlock rows={14} className="mt-10" />} className={prep.data ? undefined : "mt-10"}>
            {(d) => <Prep d={d} filters={describeScope(scope)} reliability={reliability.data} />}
          </QueryView>
        ) : waiting ? (
          <LoadingBlock rows={14} className="mt-10" />
        ) : failed ? (
          <ErrorState error={failed.error!} onRetry={() => void failed.refetch()} className="mt-10" />
        ) : us && us === them ? (
          <EmptyState title="Pick two different teams" className="mt-10">
            Our team and the opponent are the same.
          </EmptyState>
        ) : (
          <EmptyState title="Pick the opponent" className="mt-10">
            {us ? "Our team has no matches in the current filters, so there is no latest opponent to start with. Choose one with the search sign on the orange half, or widen the filters." : "Choose our team and the opponent at the top."}
          </EmptyState>
        )}
      </PageBody>
    </Sections>
  );
}

function Prep({ d, filters, reliability }: { d: S["PrepOut"]; filters: string; reliability: S["ReliabilityOut"] | undefined }) {
  const missing = [d.us, d.them].filter((t) => t.maps === 0);
  if (missing.length)
    return (
      <EmptyState title={`No maps for ${missing.map((t) => t.name).join(" and ")}`} className="mt-10">
        The current filters leave nothing to compare. Reset or widen the filters in the strip above.
      </EmptyState>
    );
  return (
    <>
      <ShortVersion d={d} filters={filters} reliability={reliability} />
      <Situations d={d} reliability={reliability} />
      <MapBoard d={d} />
      <Lineups d={d} />
      <Meetings d={d} />
    </>
  );
}
