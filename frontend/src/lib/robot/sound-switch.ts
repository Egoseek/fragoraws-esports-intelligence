"use client";

import { useSyncExternalStore } from "react";

/** Is the sound of the analyses on? The browser remembers when somebody turns it off. */
const KEY = "analysis-sound";
let on: boolean | undefined;
const listeners = new Set<() => void>();

function read() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export const soundIsOn = (): boolean => (on ??= read());

function set(next: boolean) {
  on = next;
  listeners.forEach((notify) => notify());
}

/** Another window of the app changed it. */
const fromStorage = (e: StorageEvent) => {
  if (e.key === KEY) set(e.newValue !== "off");
};

function subscribe(notify: () => void) {
  if (!listeners.size) window.addEventListener("storage", fromStorage);
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (!listeners.size) window.removeEventListener("storage", fromStorage);
  };
}

export const useSoundOn = (): boolean => useSyncExternalStore(subscribe, soundIsOn, () => true);

export function turnSound(next: boolean) {
  try {
    if (next) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "off");
  } catch {
    // A private window may not keep anything. The choice then lasts until the page is closed.
  }
  set(next);
}
