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
