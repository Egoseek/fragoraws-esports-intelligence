"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import type { Params } from "./api";

/**
 * The global analysis scope lives in the URL so every view is shareable and the
 * browser back button works. Pages read it with useScope(); links carry it with
 * withScope().
 */
export const SCOPE_KEYS = ["circuit", "date_from", "date_to", "event", "map", "include_invalid"] as const;
export type ScopeKey = (typeof SCOPE_KEYS)[number];

export type Scope = {
  circuit: "all" | "vct" | "gc";
  date_from?: string;
  date_to?: string;
  event?: string;
  map?: string;
  include_invalid?: boolean;
};

export function readScope(sp: URLSearchParams | ReadonlyURLSearchParamsLike): Scope {
  const circuit = sp.get("circuit");
  return {
    circuit: circuit === "vct" || circuit === "gc" ? circuit : "all",
    date_from: sp.get("date_from") ?? undefined,
    date_to: sp.get("date_to") ?? undefined,
    event: sp.get("event") ?? undefined,
    map: sp.get("map") ?? undefined,
    include_invalid: sp.get("include_invalid") === "true" || undefined,
  };
}

type ReadonlyURLSearchParamsLike = { get(name: string): string | null; toString(): string };

export function scopeParams(scope: Scope): Params {
  return {
    circuit: scope.circuit === "all" ? undefined : scope.circuit,
    date_from: scope.date_from,
    date_to: scope.date_to,
    event: scope.event,
    map: scope.map,
    include_invalid: scope.include_invalid,
  };
}

export function scopeIsDefault(scope: Scope) {
  return scope.circuit === "all" && !scope.date_from && !scope.date_to && !scope.event && !scope.map && !scope.include_invalid;
}

/** Only the scope part of a query string, for carrying scope across links. */
export function scopeQuery(sp: ReadonlyURLSearchParamsLike): string {
  const out = new URLSearchParams();
  for (const k of SCOPE_KEYS) {
    const v = sp.get(k);
    if (v) out.set(k, v);
  }
  return out.toString();
}

export function useScope() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const key = sp.toString();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scope = useMemo(() => readScope(sp), [key]);

  /** Update URL params (scope or page-local). null/"" removes a key. */
  const setParams = useCallback(
    (patch: Record<string, string | number | boolean | null | undefined>, opts?: { push?: boolean }) => {
      const next = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined || v === "" || v === false) next.delete(k);
        else next.set(k, String(v));
      }
      const q = next.toString();
      const url = q ? `${pathname}?${q}` : pathname;
      if (opts?.push) router.push(url, { scroll: false });
      else router.replace(url, { scroll: false });
    },
    [sp, router, pathname],
  );

  /** Append the current scope to an internal href. */
  const withScope = useCallback(
    (href: string) => {
      const q = scopeQuery(sp);
      if (!q) return href;
      return href.includes("?") ? `${href}&${q}` : `${href}?${q}`;
    },
    [sp],
  );

  return { scope, params: scopeParams(scope), searchParams: sp, setParams, withScope };
}
