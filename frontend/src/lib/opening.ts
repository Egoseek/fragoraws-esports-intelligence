"use client";

import { useLayoutEffect, type RefObject } from "react";

/**
 * The parts of a page open when the reader gets to them.
 *
 * A part below the window waits unseen. One window before the reader reaches it, it is taken apart: its heading, the
 * rows of its lists and tables, its cards. Each of these pieces opens when a good part of it has come into the window,
 * in a small wave that starts at the seam. When the reader stops, everything in the window opens, so nothing stays
 * empty. What was jumped over is simply there, also while the page flies past it, and what has opened never closes again.
 *
 * Here are only the marks: `data-piece` is "wait", then "open" as long as the piece moves. What they look like is in
 * src/app/motion.css, only for screens and for readers who did not ask for less motion. Paper always has everything.
 */

/** Blocks taller than this share of the window do not open as a whole, but row by row. */
const TALL = 0.3;
/** A piece opens this far above the lower edge of the window (as a share of it), … */
const EDGE = 0.07;
/** … when this share of it is there, or at the latest when it takes this share of the window. */
const PART = 0.25;
const ENOUGH = 0.1;
/** The reader has stopped when nothing scrolled for this time, in milliseconds. */
const REST = 140;
/** The wave, in milliseconds: from the top of the window to its bottom, and from the seam to the sides. */
const DOWN = 240;
const ACROSS = 110;
/** After this time every movement is over, and the marks go. */
const OVER = 1600;
/** The page flies when it covers more than its window at more than this many windows per second. */
const RUSH = 3;
/** Pieces this far below the window are ready for that, as a share of it. */
const AHEAD = 0.5;

/** What can be taken apart, and what is worth it: rows, cards and columns. `data-pieces` says it for other blocks. */
const BOX = "div:not(.part-line), ul, ol, dl, table, tbody, section, fieldset";
const ROW = "li, tr, article, section, dt, [data-pieces]";

type Marked = HTMLElement | SVGElement;
type Piece = { el: Marked; at: DOMRectReadOnly };

/** Every element that opens by itself, so that the one around it leaves it alone. */
const parts = new WeakSet<Element>();
/** The ones that were taken apart. */
const begun = new WeakSet<Element>();

function piecesOf(el: Element): Piece[] {
  if (parts.has(el)) return [];
  const at = el.getBoundingClientRect();
  // Hidden, or only there for screen readers.
  if (at.height < 2) return [];
  const apart = at.height > window.innerHeight * TALL && (el.matches("[data-pieces]") || (el.matches(BOX) && el.querySelector(ROW)));
  return apart ? [...el.children].flatMap(piecesOf) : [{ el: el as Marked, at }];
}

const waits = (el: Element) => el.getAttribute("data-piece") === "wait";
const inWindow = ({ at }: Piece) => at.height > 0 && at.bottom > 0 && at.top < window.innerHeight;

function open(pieces: Piece[]) {
  const seen = pieces.filter(inWindow);
  const y = (p: Piece) => Math.max(0, p.at.top);
  const first = Math.min(...seen.map(y));
  const seam = window.innerWidth / 2;
  for (const p of pieces) p.el.removeAttribute("data-piece");
  for (const p of seen) {
    const aside = Math.min(1, Math.abs(p.at.left + p.at.width / 2 - seam) / seam);
    p.el.style.setProperty("--after", `${Math.round(((y(p) - first) / window.innerHeight) * DOWN + aside * ACROSS)}ms`);
    p.el.setAttribute("data-piece", "open");
  }
  window.setTimeout(() => {
    for (const { el } of seen) {
      el.removeAttribute("data-piece");
      el.style.removeProperty("--after");
    }
  }, OVER);
}

function takeApart(part: Element) {
  begun.add(part);
  const { door, inside } = watch();
  const pieces = [...part.children].flatMap(piecesOf);
  const below = (p: Piece) => p.at.top >= window.innerHeight;
  for (const { el } of pieces.filter(below)) {
    el.setAttribute("data-piece", "wait");
    door.observe(el);
    inside.observe(el);
  }
  part.removeAttribute("data-piece");
  open(pieces.filter((p) => !below(p)));
}

/** Everything above the window counts as reached too, because a reader can jump over some parts. */
const ABOVE = "1000000px 0px";

type Watch = { near: IntersectionObserver; door: IntersectionObserver; inside: IntersectionObserver; pass: (els: Iterable<Element>) => void };
let watchers: Watch | undefined;
/** On the way to the place that goTo was asked for. */
let going = false;

function watch(): Watch {
  if (watchers) return watchers;

  /** Pieces that have come into the window, but not far enough to open by themselves, and the next ones below it. */
  const atDoor = new Set<Element>();
  let timer = 0;
  let last = { y: window.scrollY, t: 0 };
  /** How far the page went without getting slower. */
  let flown = 0;
  const flies = () => !going && flown > window.innerHeight;

  const leave = (el: Element) => {
    atDoor.delete(el);
    door.unobserve(el);
    inside.unobserve(el);
  };
  const enter = (pieces: Piece[]) => {
    for (const { el } of pieces) leave(el);
    if (pieces.length) open(pieces);
  };
  /** These are simply there. A part that nobody took apart yet stays whole. */
  const pass = (els: Iterable<Element>) => {
    for (const el of els) {
      leave(el);
      near.unobserve(el);
      if (parts.has(el)) begun.add(el);
      el.removeAttribute("data-piece");
    }
  };
  const stopped = () => {
    going = false;
    flown = 0;
    enter([...atDoor].filter(waits).map((el) => ({ el: el as Marked, at: el.getBoundingClientRect() })).filter(inWindow));
  };
  const rest = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(stopped, REST);
  };

  const near = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries)
        if (isIntersecting) {
          near.unobserve(target);
          takeApart(target);
        }
    },
    { rootMargin: `${ABOVE} 100%` },
  );
  const door = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries)
        if (isIntersecting) atDoor.add(target);
        else atDoor.delete(target);
      if (flies()) pass(atDoor);
      rest();
    },
    { rootMargin: `0px 0px ${AHEAD * 100}%` },
  );
  const inside = new IntersectionObserver(
    (entries) => {
      const there = entries.filter((e) => e.isIntersecting && waits(e.target) && e.intersectionRect.height >= Math.min(e.boundingClientRect.height * PART * 0.95, window.innerHeight * ENOUGH));
      enter(there.map((e) => ({ el: e.target as Marked, at: e.boundingClientRect })));
    },
    { rootMargin: `${ABOVE} -${EDGE * 100}%`, threshold: [0, 0.05, 0.1, 0.15, 0.2, PART] },
  );
  window.addEventListener(
    "scroll",
    ({ timeStamp: t }) => {
      const way = Math.abs(window.scrollY - last.y);
      const since = t - last.t;
      last = { y: window.scrollY, t };
      // While the page moves, an event comes with every picture. After a longer break it is a new movement.
      const fast = since < 100 && (way / since) * 1000 > window.innerHeight * RUSH;
      flown = fast ? flown + way : flown / 2;
      if (flies()) pass(atDoor);
      rest();
    },
    { passive: true },
  );
  return (watchers = { near, door, inside, pass });
}

/** Goes to a place on the page, for example from its menu. What lies between is simply there, and the place itself opens. */
export function goTo(place: Element) {
  const between = (el: Element) => el.compareDocumentPosition(place) & Node.DOCUMENT_POSITION_FOLLOWING && !el.contains(place);
  going = true;
  watch().pass([...document.querySelectorAll('[data-piece="wait"]')].filter(between));
  place.scrollIntoView({ block: "start" });
}

/** Lets the content of an element open when the reader gets to it. What is in the window already opens at once. */
export function useOpening(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const part = ref.current;
    if (!part) return;
    parts.add(part);
    if (begun.has(part) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (part.getBoundingClientRect().top < window.innerHeight) {
      takeApart(part);
      return;
    }
    part.setAttribute("data-piece", "wait");
    const { near } = watch();
    near.observe(part);
    return () => near.unobserve(part);
  }, [ref]);
}
