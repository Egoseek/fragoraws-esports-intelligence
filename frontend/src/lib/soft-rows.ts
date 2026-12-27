"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";

/** A little shorter than the change of the map next to the rows (lib/map-change.ts), in milliseconds. */
const GLIDE = 480;
/** New numbers come up in this time, each row this much after the one above it, and none later than this row. */
const UP = 320;
const STEP = 20;
const LAST = 14;
/** A table never goes empty: its new rows are there at once, but dimmed. */
const DIM = 0.16;
/** The landing of everything that moves (--land in src/app/motion.css). */
const LAND = "cubic-bezier(0.16, 1, 0.3, 1)";

const barsOf = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>("[data-grow] > *")];

/**
 * The rows next to a map change together with it. New numbers come up one after the other, from the top. A row with a
 * bar that was there before goes to its new place, and its bar to the new length. `change` is what the rows show.
 * Nothing moves when they appear for the first time, because then the part of the page opens, and with less motion.
 */
export function useSoftRows<T extends HTMLElement>(change: unknown): RefObject<T | null> {
  const box = useRef<T>(null);
  const last = useRef<{ change: unknown; rows: Map<HTMLElement, { place: number; bars: string[] }> }>(null);

  useLayoutEffect(() => {
    const rows = [...(box.current?.querySelectorAll<HTMLElement>("tbody > tr, li") ?? [])];
    const before = last.current;
    last.current = { change, rows: new Map(rows.map((row, place) => [row, { place, bars: barsOf(row).map((bar) => bar.style.width) }])) };
    if (!before || before.change === change || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const height = rows.length > 1 ? rows[1].offsetTop - rows[0].offsetTop : 0;
    rows.forEach((row, i) => {
      const old = before.rows.get(row);
      const bars = barsOf(row);
      if (!old || !bars.length) {
        row.animate({ opacity: [bars.length ? 0 : DIM, 1], transform: ["translateY(0.5rem)", "none"] }, { duration: UP, delay: Math.min(i, LAST) * STEP, easing: LAND, fill: "backwards" });
        return;
      }
      // Whoever changes again while the last change still runs sees it go on from there.
      const ahead = new DOMMatrix(getComputedStyle(row).transform).m42;
      row.animate({ transform: [`translateY(${(old.place - i) * height + ahead}px)`, "none"] }, { duration: GLIDE, easing: LAND });
      bars.forEach((bar, k) => {
        const from = bar.getAnimations().length ? getComputedStyle(bar).width : old.bars[k];
        bar.animate({ width: [from, bar.style.width] }, { duration: GLIDE, easing: LAND });
      });
    });
  }, [change]);

  return box;
}
