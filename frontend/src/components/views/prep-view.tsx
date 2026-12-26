"use client";

import { useMemo } from "react";
import { MapBoard } from "@/components/domain/map-board";
import { PrepBoard } from "@/components/domain/prep-board";
import { Lineups, Meetings, ShortVersion, Situations } from "@/components/domain/prep-sections";
import { Sections } from "@/components/kit/sections";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Desk, PageBody } from "@/components/shell/desk";
import type { S } from "@/lib/api";
import { date, mapName } from "@/lib/format";
import { usePageTitle } from "@/lib/page-title";
import { useApi, useFilters } from "@/lib/queries";
import { useScope, type Scope } from "@/lib/scope";
import { circuitName, homeTeams, opponentsOf } from "@/lib/teams";

/** The current filters in words, because the filter strip is not printed. */
function describe(scope: Scope): string {
  const parts = [scope.circuit === "all" ? null : circuitName(scope.circuit), scope.event ?? null, scope.map ? `${mapName(scope.map)} only` : null];
  if (scope.date_from || scope.date_to) parts.push(`${scope.date_from ? `from ${date(scope.date_from)}` : ""}${scope.date_from && scope.date_to ? " " : ""}${scope.date_to ? `to ${date(scope.date_to)}` : ""}`);
  if (scope.include_invalid) parts.push("including maps that GRID marks invalid");
  const text = parts.filter(Boolean).join(", ");
  return text || "all matches of both teams in the data";
}

export function PrepView() {
  const { scope, params, searchParams, setParams } = useScope();
  const filters = useFilters();
  const teams = useMemo(() => filters.data?.teams ?? [], [filters.data]);
  const homes = useMemo(() => homeTeams(teams), [teams]);
  const chosen = searchParams.get("them") ?? undefined;
  // Without a choice: our team that plays in the opponent's circuit, otherwise our first team.
  const circuit = teams.find((t) => t.id === chosen)?.circuit;
  const others = homes.filter((t) => t.id !== chosen);
  const us = searchParams.get("us") ?? (others.find((t) => t.circuit === circuit) ?? others[0])?.id;

  const played = useApi<S["MatchPage"]>(us ? "/matches" : null, { ...params, team: us, limit: 100 });
  const opponents = useMemo(() => opponentsOf(us, played.isPlaceholderData ? [] : (played.data?.items ?? [])), [us, played.data, played.isPlaceholderData]);
  const them = chosen ?? opponents[0]?.id;
  const ready = !!us && !!them && us !== them;
  const prep = useApi<S["PrepOut"]>(ready ? "/prep" : null, { ...params, us, them });
  const reliability = useApi<S["ReliabilityOut"]>("/reliability", undefined, { staleTime: 60 * 60_000 });
  usePageTitle(ready && prep.data ? `${prep.data.us.name} vs ${prep.data.them.name}` : null);

  const pickUs = (id: string) => {
    // An opponent from the other circuit makes no sense for the new team.
    const same = teams.find((t) => t.id === id)?.circuit === teams.find((t) => t.id === them)?.circuit;
    setParams({ us: id, them: same && them !== id ? (chosen ?? null) : null });
  };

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
        onThem={(id) => setParams({ them: id })}
      />
      <Desk />
      <PageBody>
        {ready ? (
          <QueryView query={prep} loading={<LoadingBlock rows={14} className="mt-10" />} className={prep.data ? undefined : "mt-10"}>
            {(d) => <Prep d={d} filters={describe(scope)} reliability={reliability.data} />}
          </QueryView>
        ) : filters.isPending || (us && !them && played.isFetching) ? (
          <LoadingBlock rows={14} className="mt-10" />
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
      <ShortVersion d={d} filters={filters} />
      <Situations d={d} reliability={reliability} />
      <MapBoard d={d} />
      <Lineups d={d} />
      <Meetings d={d} />
    </>
  );
}
