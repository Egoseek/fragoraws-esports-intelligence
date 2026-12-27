import { useMemo } from "react";
import type { S } from "../api";
import { useApi } from "../queries";
import { useScope } from "../scope";
import type { Analysis, Who } from "./data";
import type { PlayerNumbers, TeamNumbers } from "./subjects";

/** While the choice changes, the hooks still hand out the numbers of the old one. */
const own = <T>(q: { isPlaceholderData: boolean; data: T | undefined }, wanted: boolean): T | undefined => (q.isPlaceholderData || !wanted ? undefined : q.data);

/** The numbers of both teams for one analysis. Every query has its own part of the screen to wait for, so they are loaded side by side. */
export function useMatchNumbers(us: string | undefined, them: string | undefined, ready: boolean) {
  const { params } = useScope();
  const both = { ...params, us, them };
  const prep = useApi<S["PrepOut"]>(ready ? "/prep" : null, both);
  const ours = useApi<S["RoundLog"]>(ready ? `/teams/${encodeURIComponent(us!)}/log` : null, params);
  const theirs = useApi<S["RoundLog"]>(ready ? `/teams/${encodeURIComponent(them!)}/log` : null, params);
  const simulation = useApi<S["SimulationOut"]>(ready ? "/simulation" : null, both);
  const check = useApi<S["SimulationCheck"]>(ready ? "/simulation/check" : null, undefined, { staleTime: Infinity });

  const [p, o, t, s] = [own(prep, ready), own(ours, ready), own(theirs, ready), own(simulation, ready)];
  const a = useMemo<Analysis | undefined>(() => (p && o && t ? { prep: p, logs: [o, t], simulation: s, check: check.data } : undefined), [p, o, t, s, check.data]);
  const lost = [prep, ours, theirs, simulation].filter((q) => q.error && !q.data);
  return { a, failed: lost.length ? { error: lost[0].error, refetch: () => lost.forEach((q) => void q.refetch()) } : undefined };
}

/** One team, with every round that it played. */
export function useTeamNumbers(id: string, who: Who) {
  const { params } = useScope();
  const path = `/teams/${encodeURIComponent(id)}`;
  const profile = useApi<S["TeamProfile"]>(path, params);
  const log = useApi<S["RoundLog"]>(`${path}/log`, params);
  const [p, l] = [own(profile, true), own(log, true)];
  const a = useMemo<TeamNumbers | undefined>(() => (p && l ? { who, profile: p, log: l } : undefined), [who, p, l]);
  return { a, failed: [profile, log].some((q) => q.error && !q.data), empty: !!a && !a.log.maps.length };
}

export function usePlayerNumbers(id: string, who: Who) {
  const { params } = useScope();
  const profile = useApi<S["PlayerProfile"]>(`/players/${encodeURIComponent(id)}`, params);
  const p = own(profile, true);
  const a = useMemo<PlayerNumbers | undefined>(() => p && { who, profile: p }, [who, p]);
  return { a, failed: !!profile.error && !profile.data, empty: !!a && !a.profile.trend.length };
}

/** All matches of the filters. */
export function useLeagueNumbers() {
  const { params } = useScope();
  const query = useApi<S["OverviewOut"]>("/overview", params);
  const a = own(query, true);
  return { a, failed: !!query.error && !query.data, empty: !!a && !a.kpis.rounds };
}
