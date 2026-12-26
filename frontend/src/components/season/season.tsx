"use client";

import { usePathname } from "next/navigation";
import { lazy, Suspense } from "react";
import { useHydrated } from "@/lib/queries";
import { newYear } from "@/lib/season/clock";
import { useSeason } from "@/lib/season/store";

/**
 * The season style: winter, Christmas and New Year in one look, turned on and off by the reader (see switch.tsx). While
 * it is off, nothing of it is loaded. It rests on the AI match analysis, where every point of light is a round.
 */
const loadDecor = () => import("./decor");
const loadLandscape = () => import("./landscape");
const Decor = lazy(loadDecor);
const Landscape = lazy(loadLandscape);

/** Called when somebody is about to turn it on, so that it is there with the click. */
export function prepareSeason() {
  void loadDecor();
  void loadLandscape();
  void import("@/lib/season/warm").then((m) => m.warmUp());
}

const useShown = () => {
  const on = useSeason();
  const path = usePathname();
  return on && path !== "/analysis";
};

/** Stands behind the menu bar, so that the snow lies exactly on the edge of the board. */
export function SeasonDecor() {
  return useShown() ? (
    <Suspense>
      <Decor />
    </Suspense>
  ) : null;
}

/** The landscape at the end of every page. Its place is kept free while it loads. */
export function SeasonEnd() {
  const shown = useShown();
  const here = useHydrated();
  if (!shown || !here) return null;
  return (
    <div className="season-scene no-print" aria-hidden>
      <Suspense>
        <Landscape year={newYear(new Date()).year} />
      </Suspense>
    </div>
  );
}
