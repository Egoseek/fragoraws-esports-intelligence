"use client";

import { usePathname } from "next/navigation";
import { lazy, Suspense } from "react";
import { useHydrated } from "@/lib/queries";
import { newYear } from "@/lib/season/clock";
import { useSeason } from "@/lib/season/store";

/**
 * The season style: winter, Christmas or New Year, turned on and off by the reader (see switch.tsx). While it is off,
 * nothing of it is loaded. It rests on the AI match analysis, where every point of light is a round.
 */
const loadDecor = () => import("./decor");
const loadLandscape = () => import("./landscape");
const Decor = lazy(loadDecor);
const Landscape = lazy(loadLandscape);

/** Called when somebody looks at the choices, so that a style is there with the click. */
export function prepareSeason(shown: boolean) {
  void loadDecor();
  void loadLandscape();
  if (shown) void import("@/lib/season/warm").then((m) => m.warmUp());
}

const useStyle = () => {
  const season = useSeason();
  const path = usePathname();
  return season === "off" || path === "/analysis" ? undefined : season;
};

/** Stands behind the menu bar, so that the snow lies exactly on the edge of the board. */
export function SeasonDecor() {
  const style = useStyle();
  return style ? (
    <Suspense>
      <Decor style={style} />
    </Suspense>
  ) : null;
}

/** The landscape at the end of every page. Its place is kept free while it loads. */
export function SeasonEnd() {
  const style = useStyle();
  const here = useHydrated();
  if (!style || !here) return null;
  const now = newYear(new Date());
  return (
    <div className="season-scene no-print" aria-hidden>
      <Suspense>
        <Landscape key={style} style={style} year={now.year} />
      </Suspense>
    </div>
  );
}
