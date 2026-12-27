"use client";

import { keepPreviousData, useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useMemo, useState, useSyncExternalStore } from "react";
import { api, type Params, type S } from "./api";
import { homeTeams } from "./teams";

const noopSubscribe = () => () => {};

/** false on the server and during the hydration render, true afterwards and on client navigations. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

/** What useQuery reports on the server: no data yet, fetch pending (queries never run there). */
function serverResult<T>(enabled: boolean): UseQueryResult<T, Error> {
  return {
    data: undefined,
    error: null,
    status: "pending",
    fetchStatus: enabled ? "fetching" : "idle",
    isPending: true,
    isLoading: enabled,
    isFetching: enabled,
    isSuccess: false,
    isError: false,
    isPlaceholderData: false,
  } as unknown as UseQueryResult<T, Error>;
}

/**
 * Thin typed hooks over the REST API. keepPreviousData holds the last render
 * while a filter change refetches, so charts dim instead of flashing skeletons.
 *
 * Hydration: shared queries (/filters, /status) are fetched by the app shell, which hydrates
 * before a page's Suspense boundary. Reading that cache while the page hydrates would render
 * different markup from the server's loading state, so the hydration render returns the
 * server's result and the cached data appears on the next render.
 */
export function useApi<T>(path: string | null, params?: Params, opts?: { staleTime?: number }) {
  const query = useQuery<T, Error>({
    queryKey: [path, params ?? {}],
    queryFn: ({ signal }) => api.get<T>(path as string, params, signal),
    enabled: path !== null,
    placeholderData: keepPreviousData,
    staleTime: opts?.staleTime ?? 5 * 60_000,
  });
  return useHydrated() ? query : serverResult<T>(path !== null);
}

/** The choice that the answer on the screen belongs to. While the next answer is loading, that is still the last one. */
export function useSettled<T>(choice: T, { isPlaceholderData: loading }: { isPlaceholderData: boolean }): T {
  const [settled, settle] = useState(choice);
  if (!loading && settled !== choice) settle(choice);
  return loading ? settled : choice;
}

/** Several maps at once, for example all maps of a match. Opening one of them later is instant. */
export function useGames(ids: string[]): UseQueryResult<S["GameDetail"], Error>[] {
  const queries = useQueries({
    queries: ids.map((id) => {
      const path = `/games/${encodeURIComponent(id)}`;
      return { queryKey: [path, {}], queryFn: ({ signal }: { signal: AbortSignal }) => api.get<S["GameDetail"]>(path, undefined, signal), staleTime: 5 * 60_000 };
    }),
  });
  return useHydrated() ? queries : ids.map(() => serverResult<S["GameDetail"]>(true));
}

export const useStatus = () => useApi<S["StatusOut"]>("/status", undefined, { staleTime: 30_000 });
export const useFilters = () => useApi<S["FiltersOut"]>("/filters", undefined, { staleTime: 30 * 60_000 });

/** The ids of the teams this app is made for. They stand on the left and are blue on every page. */
export function useOurs(): ReadonlySet<string> {
  const { data } = useFilters();
  return useMemo(() => new Set(homeTeams(data?.teams ?? []).map((t) => t.id)), [data]);
}
