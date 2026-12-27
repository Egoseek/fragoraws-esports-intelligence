"use client";

import { notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, type ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import { watchForReturn } from "@/lib/comeback";
import { keepClicks, opening } from "@/lib/flight";

/**
 * Numbers that arrive while a page is opening wait until it stands, a part of a second. The browser ends the movement
 * at once when one of the moving parts is replaced, for example an empty board by the real one.
 */
if (typeof document !== "undefined") {
  notifyManager.setScheduler((flush) => {
    const way = opening();
    if (way) void way.finished.then(flush, flush);
    else setTimeout(flush, 0);
  });
  keepClicks();
}

let browserQueryClient: QueryClient | undefined;

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        // Do not hammer the API on 4xx: those are answers, not glitches.
        retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      },
    },
  });
}

function getQueryClient() {
  if (typeof window === "undefined") return makeClient();
  browserQueryClient ??= makeClient();
  return browserQueryClient;
}

export function Providers({ children }: { children: ReactNode }) {
  const client = getQueryClient();
  useEffect(() => watchForReturn(client, () => api.get("/status")), [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
