"use client";

import { useMemo } from "react";
import type { S } from "./api";
import { useApi, useFilters } from "./queries";
import { useScope } from "./scope";
import { homeTeams, known, opponentsOf, whoIsMissing } from "./teams";

/** The two teams that the reader chose for an analysis ("us" and "them" in the address). Nobody is filled in. */
export function useChosenTeams() {
  const { searchParams, setParams } = useScope();
  const filters = useFilters();
  const { data, isPending } = filters;
  const us = known(searchParams.get("us"), data?.teams);
  const them = known(searchParams.get("them"), data?.teams);
  const missing = whoIsMissing(us, them);
  return {
    us,
    them,
    teams: data?.teams ?? [],
    /** What is still to choose, in words. */
    missing,
    /** Two different teams are chosen. */
    ready: !missing,
    /** The names are not known yet. */
    waiting: isPending,
    /** The request that failed, so that no team can be chosen. */
    failed: filters.error && !data ? filters : undefined,
    pickUs: (id: string | null) => setParams({ us: id }),
    pickThem: (id: string | null) => setParams({ them: id }),
  };
}

/** The two teams of a page: those in the address ("us" and "them"), otherwise our team and its latest opponent. */
export function useMatchup() {
  const { params, searchParams, setParams } = useScope();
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

  return {
    us,
    them,
    teams,
    homes,
    /** The teams that ours met, the latest first. */
    opponents,
    /** Two different teams are chosen. */
    ready: !!us && !!them && us !== them,
    /** The teams are not known yet. */
    waiting: filters.isPending || (!!us && !them && played.isFetching),
    /** The request that failed, so that the teams stay unknown. */
    failed: [filters, played].find((q) => q.error && !q.data),
    pickUs(id: string) {
      // An opponent from the other circuit makes no sense for the new team.
      const same = teams.find((t) => t.id === id)?.circuit === teams.find((t) => t.id === them)?.circuit;
      setParams({ us: id, them: same && them !== id ? (chosen ?? null) : null });
    },
    pickThem: (id: string) => setParams({ them: id }),
  };
}
