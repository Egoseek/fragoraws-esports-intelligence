"use client";

import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { api, type Params, type S } from "./api";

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

export const useStatus = () => useApi<S["StatusOut"]>("/status", undefined, { staleTime: 30_000 });
export const useFilters = () => useApi<S["FiltersOut"]>("/filters", undefined, { staleTime: 30 * 60_000 });
