"use client";

import { useMemo } from "react";
import type { S } from "./api";
import { useApi } from "./queries";

export type Outline = S["MapOutline"];

/** The outline of every map, by name. Drawn by the API from logged positions, so the filters do not change it. */
export function useOutlines(): Map<string, Outline> {
  const { data } = useApi<Outline[]>("/maps/outlines", undefined, { staleTime: Infinity });
  return useMemo(() => new Map((data ?? []).map((o) => [o.map, o])), [data]);
}
