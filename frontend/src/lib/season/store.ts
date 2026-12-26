"use client";

import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { isOn, SEASON_KEY } from "./names";

/** Is the season style on? It stands on <html data-season>, where src/app/season.css finds it, and in the browser's storage. */
let season: boolean | undefined;
const listeners = new Set<() => void>();

const get = () => (season ??= isOn(document.documentElement.dataset.season));

function set(on: boolean) {
  season = on;
  if (on) document.documentElement.dataset.season = "on";
  else delete document.documentElement.dataset.season;
  listeners.forEach((notify) => notify());
}

/** Another window of the app changed it. */
const fromStorage = (e: StorageEvent) => {
  if (e.key === SEASON_KEY) set(isOn(e.newValue));
};

function subscribe(notify: () => void) {
  if (!listeners.size) window.addEventListener("storage", fromStorage);
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (!listeners.size) window.removeEventListener("storage", fromStorage);
  };
}

export const useSeason = () => useSyncExternalStore(subscribe, get, () => false);

/** The last switch by hand: when it was, and from which point of the window the new look spreads. */
export type Switched = { at: number; x: number; y: number };
let switched: Switched | undefined;
export const lastSwitch = () => switched;

/** Turns the season on or off. The new look spreads over the page from the place of the click. */
export function turnSeason(on: boolean, from?: Element | null) {
  if (on === get()) return;
  const box = from?.getBoundingClientRect();
  const [x, y] = box?.width ? [box.left + box.width / 2, box.top + box.height / 2] : [window.innerWidth / 2, 0];
  switched = { at: performance.now(), x, y };
  try {
    if (on) localStorage.setItem(SEASON_KEY, "on");
    else localStorage.removeItem(SEASON_KEY);
  } catch {
    // A private window may not keep anything. The season then lasts until the page is closed.
  }
  const change = () => flushSync(() => set(on));
  if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
  const page = document.documentElement.style;
  page.setProperty("--from-x", `${Math.round(x)}px`);
  page.setProperty("--from-y", `${Math.round(y)}px`);
  page.setProperty("--reach", `${Math.ceil(Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)))}px`);
  document.startViewTransition({ update: change, types: ["season"] });
}
