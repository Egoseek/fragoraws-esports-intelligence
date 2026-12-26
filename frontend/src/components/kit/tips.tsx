"use client";

import { useEffect, useRef } from "react";

const GAP = 8;

/**
 * One tooltip for the whole app: any element with a `data-tip` text (see src/lib/tip.ts) shows it on hover and on
 * keyboard focus, a phone shows it on tap. Escape closes it.
 */
export function Tips() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    let owner: HTMLElement | null = null;

    const hide = () => {
      if (owner?.getAttribute("aria-describedby") === box.id) owner.removeAttribute("aria-describedby");
      owner = null;
      box.removeAttribute("data-on");
    };
    const place = (x: number) => {
      if (!owner) return;
      const at = owner.getBoundingClientRect();
      const { offsetWidth: w, offsetHeight: h } = box;
      const left = Math.max(GAP, Math.min(x - w / 2, document.documentElement.clientWidth - w - GAP));
      const above = at.top - h - GAP;
      box.style.transform = `translate(${Math.round(left)}px, ${Math.round(above >= GAP ? above : at.bottom + GAP)}px)`;
    };
    const show = (el: HTMLElement, x?: number) => {
      const text = el.dataset.tip;
      if (!text) return hide();
      if (owner !== el) {
        hide();
        owner = el;
        // An element whose name already is this text does not need it a second time.
        if (!el.hasAttribute("aria-describedby") && el.getAttribute("aria-label") !== text) el.setAttribute("aria-describedby", box.id);
      }
      box.textContent = text;
      box.setAttribute("data-on", "");
      const at = el.getBoundingClientRect();
      place(x ?? at.left + at.width / 2);
    };
    const tipOf = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>("[data-tip]") : null);

    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = tipOf(e);
      if (el) show(el, e.clientX);
      else if (owner && owner !== document.activeElement) hide();
    };
    const focus = (e: FocusEvent) => {
      const el = tipOf(e);
      if (el && (el.matches(":focus-visible") || el.getAttribute("role") === "img")) show(el);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    document.addEventListener("pointermove", over, { passive: true });
    document.addEventListener("pointerdown", hide);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", hide);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", hide, { passive: true, capture: true });
    return () => {
      document.removeEventListener("pointermove", over);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", hide, { capture: true });
    };
  }, []);

  return (
    <div
      ref={ref}
      id="tip"
      role="tooltip"
      className="no-print pointer-events-none invisible fixed top-0 left-0 z-60 w-max max-w-72 bg-foreground px-2.5 py-2 text-xs leading-snug font-medium text-pretty text-ink opacity-0 transition-opacity duration-100 data-on:visible data-on:opacity-100"
    />
  );
}
