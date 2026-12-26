"use client";

import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { isSeason, SEASON_KEY, type Season } from "./names";

/** The chosen season. It stands on <html data-season>, where src/app/season.css finds it, and in the browser's storage. */
let season: Season | undefined;
const listeners = new Set<() => void>();

const get = (): Season => {
  const early = document.documentElement.dataset.season;
  return (season ??= isSeason(early) ? early : "off");
};

function set(next: Season) {
  season = next;
  if (next === "off") delete document.documentElement.dataset.season;
  else document.documentElement.dataset.season = next;
  listeners.forEach((notify) => notify());
}

/** Another window of the app changed it. */
const fromStorage = (e: StorageEvent) => {
  if (e.key === SEASON_KEY) set(isSeason(e.newValue) ? e.newValue : "off");
};

function subscribe(notify: () => void) {
  if (!listeners.size) window.addEventListener("storage", fromStorage);
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (!listeners.size) window.removeEventListener("storage", fromStorage);
  };
}

export const useSeason = (): Season => useSyncExternalStore(subscribe, get, () => "off");

/** The last switch by hand: when it was, and from which point of the window the new look spreads. */
export type Switched = { at: number; x: number; y: number };
let switched: Switched | undefined;
export const lastSwitch = () => switched;

/** Changes the season. The new look spreads over the page from the place of the click. */
export function chooseSeason(next: Season, from?: Element | null) {
  if (next === get()) return;
  const box = from?.getBoundingClientRect();
  const [x, y] = box?.width ? [box.left + box.width / 2, box.top + box.height / 2] : [window.innerWidth / 2, 0];
  switched = { at: performance.now(), x, y };
  try {
    if (next === "off") localStorage.removeItem(SEASON_KEY);
    else localStorage.setItem(SEASON_KEY, next);
  } catch {
    // A private window may not keep anything. The season then lasts until the page is closed.
  }
  const change = () => flushSync(() => set(next));
  if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
  const page = document.documentElement.style;
  page.setProperty("--from-x", `${Math.round(x)}px`);
  page.setProperty("--from-y", `${Math.round(y)}px`);
  page.setProperty("--reach", `${Math.ceil(Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)))}px`);
  document.startViewTransition({ update: change, types: ["season"] });
}
