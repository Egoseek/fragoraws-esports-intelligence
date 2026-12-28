"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { api, isRefused, type S } from "./api";

/**
 * The AI of the public demo opens with an access code, because every AI report costs money (see
 * backend/app/assistant/gate.py). This browser remembers the code, so a visitor enters it once.
 */
const KEY = "ai-access-code";
const PATH = "/assistant/access";

/** The code in use. Without one, `problem` can say why the last one did not open the AI. */
type Access = { code?: string; problem?: string };
const NONE: Access = {};
let access: Access | undefined;
const listeners = new Set<() => void>();

function stored(): Access {
  try {
    return { code: localStorage.getItem(KEY) ?? undefined };
  } catch {
    return NONE;
  }
}

export const currentAccess = (): Access => (access ??= stored());

function set(next: Access) {
  access = next;
  listeners.forEach((notify) => notify());
}

/** Another window of the app changed it. */
const fromStorage = (e: StorageEvent) => {
  if (e.key === KEY) set(stored());
};

function subscribe(notify: () => void) {
  if (!listeners.size) window.addEventListener("storage", fromStorage);
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (!listeners.size) window.removeEventListener("storage", fromStorage);
  };
}

function change(next: Access) {
  try {
    if (next.code) localStorage.setItem(KEY, next.code);
    else localStorage.removeItem(KEY);
  } catch {
    // A private window may not keep anything. The code then works until the page is closed.
  }
  set(next);
}

/** Takes a code that was entered, or that came with a link. The demo itself says whether it is right. */
export const rememberCode = (code: string) => change({ code });

/** The demo does not accept the code. */
export const refuseCode = (problem: string) => change({ problem });

/** The code on its way to the API. A header takes only plain letters, and an owner may choose others. */
export const withCode = (code: string | undefined): Record<string, string> => (code ? { "Access-Code": encodeURIComponent(code) } : {});

/** How many AI reports are left. This also tells whether the code is right: a wrong one is forgotten. */
export async function reportsLeft(code: string): Promise<number> {
  try {
    return (await api.post<S["AccessOut"]>(PATH, undefined, withCode(code))).reports_left;
  } catch (e) {
    if (isRefused(e)) refuseCode(e.message);
    throw e;
  }
}

/** The lock in front of the AI, for this visitor. It only exists in the public demo: `needed` comes from its API. */
export function useGate(needed: boolean) {
  const { code, problem } = useSyncExternalStore(subscribe, currentAccess, () => NONE);
  const client = useQueryClient();
  const { data: left } = useQuery({ queryKey: [PATH, code], queryFn: () => reportsLeft(code!), enabled: needed && !!code, staleTime: 30_000 });
  const unlock = useMutation({
    mutationFn: reportsLeft,
    onSuccess: (count, entered) => {
      client.setQueryData([PATH, entered], count);
      rememberCode(entered);
    },
  });
  return {
    needed,
    code: needed ? code : undefined,
    /** There is no code yet. One that is still on its way to the demo counts, until the demo refuses it. */
    locked: needed && !code,
    /** Missing until the demo has told it. */
    left: needed && code ? left : undefined,
    problem: problem ?? unlock.error?.message,
    checking: unlock.isPending,
    unlock: (entered: string, onOpen: () => void) => unlock.mutate(entered, { onSuccess: onOpen }),
    /** A report was made or stopped, so the number can be another one. */
    countAgain: () => client.invalidateQueries({ queryKey: [PATH] }),
  };
}

export type Gate = ReturnType<typeof useGate>;
