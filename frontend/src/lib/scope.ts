"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo } from "react";
import { useWhere } from "./address";
import type { Params } from "./api";
import { date, mapName } from "./format";
import { circuitName } from "./teams";

/**
 * The global analysis scope lives in the URL so every view is shareable and the
 * browser back button works. Pages read it with useScope(); links carry it with
 * withScope().
 */
export const SCOPE_KEYS = ["circuit", "date_from", "date_to", "event", "map", "include_invalid"] as const;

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

/** The filters in words, for a page about two teams that does not show the filter strip (or for paper). */
export function describeScope(scope: Scope): string {
  const parts = [scope.circuit === "all" ? null : circuitName(scope.circuit), scope.event ?? null, scope.map ? `${mapName(scope.map)} only` : null];
  if (scope.date_from || scope.date_to) parts.push(`${scope.date_from ? `from ${date(scope.date_from)}` : ""}${scope.date_from && scope.date_to ? " " : ""}${scope.date_to ? `to ${date(scope.date_to)}` : ""}`);
  if (scope.include_invalid) parts.push("including maps that GRID marks invalid");
  return parts.filter(Boolean).join(", ") || "all matches of both teams in the data";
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

/** Adds the scope to an internal href. A filter that the href sets itself (e.g. "?map=haven") wins. */
export function mergeScope(href: string, scope: string): string {
  if (!scope) return href;
  const [rest, hash] = href.split("#");
  const [path, own] = rest.split("?");
  const merged = new URLSearchParams(scope);
  for (const [k, v] of new URLSearchParams(own ?? "")) merged.set(k, v);
  return `${path}?${merged}${hash ? `#${hash}` : ""}`;
}

export function useScope() {
  const { search: sp, path: pathname } = useWhere();
  const router = useRouter();
  const key = sp.toString();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scope = useMemo(() => readScope(sp), [key]);

  /** Update URL params (scope or page-local). null/"" removes a key. A new filter starts lists at page 1. */
  const setParams = useCallback(
    (patch: Record<string, string | number | boolean | null | undefined>, opts?: { push?: boolean }) => {
      const next = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined || v === "" || v === false) next.delete(k);
        else next.set(k, String(v));
      }
      if (!("page" in patch) && Object.keys(patch).some((k) => (SCOPE_KEYS as readonly string[]).includes(k))) next.delete("page");
      const q = next.toString();
      const url = q ? `${pathname}?${q}` : pathname;
      if (opts?.push) router.push(url, { scroll: false });
      else router.replace(url, { scroll: false });
    },
    [sp, router, pathname],
  );

  /** Append the current scope to an internal href. */
  const withScope = useCallback((href: string) => mergeScope(href, scopeQuery(sp)), [sp]);

  return { scope, params: scopeParams(scope), searchParams: sp, setParams, withScope };
}
