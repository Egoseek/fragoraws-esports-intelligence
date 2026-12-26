"use client";

import { useSyncExternalStore } from "react";

/** The search and the menu open from several places: the bar at the top, the closed board, the keyboard. */
function createOverlay() {
  let open = false;
  let opener: HTMLElement | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => open,
    set(next: boolean) {
      if (next && !open) opener = document.activeElement as HTMLElement | null;
      open = next;
      listeners.forEach((notify) => notify());
    },
    /** Gives the focus back to the button that opened it. */
    restoreFocus(e: Event) {
      e.preventDefault();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    },
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => void listeners.delete(notify);
    },
  };
}

type Overlay = ReturnType<typeof createOverlay>;

export const searchOverlay = createOverlay();
export const menuOverlay = createOverlay();

export function useOverlay(overlay: Overlay): boolean {
  return useSyncExternalStore(overlay.subscribe, overlay.get, () => false);
}
