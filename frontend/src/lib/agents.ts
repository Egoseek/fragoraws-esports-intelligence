"use client";

import { useMemo } from "react";
import { prettyId } from "./format";
import { useFilters } from "./queries";

/** Agent id -> display name / role, from /filters (falls back to a prettified id). */
export function useAgents() {
  const { data } = useFilters();
  return useMemo(() => {
    const byId = new Map((data?.agents ?? []).map((a) => [a.id, a]));
    return {
      name: (id: string | null | undefined) => (id ? (byId.get(id)?.name ?? prettyId(id)) : "–"),
      role: (id: string | null | undefined) => (id ? (byId.get(id)?.role ?? null) : null),
      list: data?.agents ?? [],
    };
  }, [data]);
}

export const ROLE_ORDER = ["Duelist", "Initiator", "Controller", "Sentinel"] as const;

/** Sorts by role: duelists first, then initiators, controllers and sentinels. */
export function byRole(a: string | null, b: string | null): number {
  const rank = (role: string | null) => {
    const at = (ROLE_ORDER as readonly (string | null)[]).indexOf(role);
    return at < 0 ? ROLE_ORDER.length : at;
  };
  return rank(a) - rank(b);
}
