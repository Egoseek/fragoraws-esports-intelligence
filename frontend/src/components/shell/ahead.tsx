"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { loadAhead, loadOutlines } from "@/lib/ahead";

/** The mouse must rest on a link this long. On its way over a table it does not load every row. */
const REST = 70;

/** Loads the numbers of a page while the mouse is still on the link to it, so that the page opens complete. */
export function Ahead() {
  const client = useQueryClient();
  useEffect(() => {
    let timer = 0;
    let last: string | null = null;
    const onPoint = (e: Event) => {
      const link = e.target instanceof Element ? e.target.closest("a[href], [data-href]") : null;
      const href = link?.getAttribute("data-href") ?? link?.getAttribute("href") ?? null;
      const pressed = e.type === "pointerdown";
      if (href === last && !pressed) return;
      last = href;
      window.clearTimeout(timer);
      if (href?.startsWith("/")) timer = window.setTimeout(() => loadAhead(client, href), pressed ? 0 : REST);
    };
    // The first page goes first.
    const outlines = window.setTimeout(() => loadOutlines(client), 1200);
    const events = ["pointerover", "pointerdown", "focusin"];
    for (const name of events) document.addEventListener(name, onPoint, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(outlines);
      for (const name of events) document.removeEventListener(name, onPoint);
    };
  }, [client]);
  return null;
}
