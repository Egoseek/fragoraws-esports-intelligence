import { BLUE, brand, INK, mono, ORANGE, PAGE, PAPER, sign, trail, type Half } from "./parts";
import { fit, widthOf, wrap, type Ink, type Pen } from "./pen";

/** Pages of paper: parts that stand below each other, on as many pages as they need. */

const { text: TEXT, soft: SOFT, faint: FAINT, line: LINE, plain: PLAIN } = PAGE;

/** The two halves of the app: what is said on the left, the figures behind it on the right. */
export const [LEFT, RIGHT, SEAM] = [40, PAPER.w - 40, PAPER.w / 2];
export const HALF = SEAM - 13 - LEFT;
export const FACTS = RIGHT - HALF;
/** The room of a page between its two edges. */
const [TOP, BOTTOM] = [72, PAPER.h - 58];

/** A part that is never cut: it stands on one page. */
export type Block = {
  h: number;
  /** Room before it. At the top of a page it is left out. */
  gap?: number;
  /** A heading: it stays with what comes next. */
  leads?: boolean;
  /** `first`: it is the first one of its page. Then the edge of the page is the line above it. */
  draw: (pen: Pen, y: number, first: boolean) => void;
};

/** What stands at the edges of every page. */
export type Edges = { /** "Team report" */ kind: string; title: string; mark: string; date: string };

export function pagesOf(blocks: Block[], about: Edges): ((pen: Pen) => void)[] {
  const pages: { block: Block; y: number }[][] = [[]];
  let y: number = TOP;
  blocks.forEach((block, i) => {
    let page = pages[pages.length - 1];
    let need = block.h;
    for (let k = i; blocks[k].leads && blocks[k + 1]; k++) need += blocks[k + 1].h + (blocks[k + 1].gap ?? 0);
    // More than a page: then it is cut somewhere.
    if (need > BOTTOM - TOP) need = block.h;
    if (page.length) {
      y += block.gap ?? 0;
      if (y + need > BOTTOM) {
        pages.push((page = []));
        y = TOP;
      }
    }
    page.push({ block, y });
    y += block.h;
  });
  return pages.map((page, i) => (pen) => {
    edges(pen, about, i + 1, pages.length);
    page.forEach(({ block, y }, k) => block.draw(pen, y, !k));
  });
}

function edges(pen: Pen, about: Edges, page: number, pages: number) {
  const kind = about.kind.toUpperCase();
  const title: Ink = { face: "bold", size: 8.6, color: SOFT, align: "right" };
  brand(pen, LEFT, 43, 11.5, TEXT);
  if (page === 1) trail(pen, ["VALORANT", kind], RIGHT, 42.5, mono(8, SOFT), FAINT, 11);
  else pen.text(wrap(about.title, title, RIGHT - LEFT - 230, 1)[0], RIGHT, 42.5, title);
  pen.rect(LEFT, 57, RIGHT - LEFT, 1, TEXT);

  const y = PAPER.h - 44;
  const foot = mono(7.4, SOFT);
  pen.rect(LEFT, y, RIGHT - LEFT, 0.8, TEXT);
  pen.text(kind, LEFT, y + 17, foot);
  trail(pen, [about.mark.toUpperCase(), about.date.toUpperCase(), `${page} OF ${pages}`], RIGHT, y + 17, foot, FAINT, 9);
}

/* ───────────── text in a column ───────────── */

export type Words = { h: number; draw: (pen: Pen, x: number, y: number) => void };

/** A text as single lines of the height `line`. */
export function linesOf(text: string, ink: Ink, room: number, line: number, most = 999): Words[] {
  const base = (line + ink.size * 0.72) / 2;
  return wrap(text, ink, room, most).map((l) => ({ h: line, draw: (pen, x, y) => pen.text(l, x, y + base, ink) }));
}

const highOf = (list: readonly { h: number }[]) => list.reduce((all, { h }) => all + h, 0);

/** Several texts below each other. `between` draws what separates them. */
export const stack = (list: readonly Words[], between?: Words["draw"]): Words => ({
  h: highOf(list),
  draw: (pen, x, y) =>
    list.forEach((l, i) => {
      const at = y + highOf(list.slice(0, i));
      if (i) between?.(pen, x, at);
      l.draw(pen, x, at);
    }),
});
export const words = (text: string, ink: Ink, room: number, line: number, most?: number) => stack(linesOf(text, ink, room, line, most));

/** Only room. */
export const air = (h: number): Words => ({ h, draw: () => {} });

/** Cuts a list where it gets higher than `most`. */
export function cut<T extends { h: number }>(list: readonly T[], most: number): T[][] {
  const parts: T[][] = [[]];
  for (const item of list) {
    const last = parts[parts.length - 1];
    if (last.length && highOf(last) + item.h > most) parts.push([item]);
    else last.push(item);
  }
  return parts;
}

export const small: Ink = { face: "text", size: 8.8, color: SOFT };

/** One item in each half of the page, both on the same line. */
export function pairs<T>(items: T[], make: (item: T, i: number) => Words, pad: number): Block[] {
  return Array.from({ length: Math.ceil(items.length / 2) }, (_, row) => {
    const both = items.slice(row * 2, row * 2 + 2).map((item, i) => make(item, row * 2 + i));
    return {
      h: Math.max(...both.map((b) => b.h)) + 2 * pad,
      draw: (pen, y, first) =>
        both.forEach((b, i) => {
          const x = i ? FACTS : LEFT;
          if (!first) pen.rect(x, y, HALF, 0.6, LINE);
          b.draw(pen, x, y + pad);
        }),
    };
  });
}

/* ───────────── parts of a page ───────────── */

export function heading(text: string, aside: string): Block {
  const title = words(text, { face: "wide", size: 14, color: TEXT }, HALF, 17.5, 4);
  const about = words(aside, { face: "text", size: 9.2, color: SOFT }, HALF, 13);
  return {
    gap: 20,
    leads: true,
    h: 9 + Math.max(title.h, 2.5 + about.h) + 9,
    draw: (pen, y, first) => {
      if (!first) pen.rect(LEFT, y, RIGHT - LEFT, 1, TEXT);
      title.draw(pen, LEFT, y + (first ? 0 : 9));
      about.draw(pen, FACTS, y + (first ? 2.5 : 11.5));
    },
  };
}

/** Whom the pages are about. */
export const board = (left: Half, right: Half): Block => ({
  h: 62,
  draw: (pen, y) => {
    const w = SEAM - LEFT;
    [left, right].forEach(({ tone, name }, i) => {
      const x = i ? SEAM : LEFT;
      pen.rect(x, y, w, 62, tone === "us" ? BLUE : tone === "them" ? ORANGE : PLAIN);
      if (name) pen.text(name, i ? RIGHT - 13 : LEFT + 13, y + 47, { ...fit(name, ["wide", "bold"], 25, w - 26), color: tone === "blank" ? FAINT : INK, align: i ? "right" : "left" });
    });
  },
});

/** The title over everything, and one line below it. `badge`: who wrote it. */
export function opening(title: string, about: string, badge?: { text: string; solid: boolean }): Block {
  const name = words(title, { face: "wide", size: 20, color: TEXT }, RIGHT - LEFT, 24.5, 4);
  const wide = badge ? widthOf(badge.text, { face: "bold", size: 8.4 }) + 9 : 0;
  const start = badge ? wide + 10 : 0;
  const line = words(about, { face: "text", size: 9.2, color: SOFT }, RIGHT - LEFT - start, 13, 3);
  return {
    gap: 20,
    h: name.h + 8 + line.h,
    draw: (pen, y) => {
      name.draw(pen, LEFT, y);
      const top = y + name.h + 8;
      if (badge) {
        if (badge.solid) pen.rect(LEFT, top - 0.4, wide, 13.8, INK);
        else frame(pen, LEFT, top - 0.4, wide, 13.8, 0.7, FAINT);
        pen.text(badge.text, LEFT + wide / 2, top + 9.5, { face: "bold", size: 8.4, color: badge.solid ? "#ffffff" : SOFT, align: "center" });
      }
      line.draw(pen, LEFT + start, top);
    },
  };
}

function frame(pen: Pen, x: number, y: number, w: number, h: number, line: number, color: string) {
  pen.rect(x, y, w, line, color);
  pen.rect(x, y + h - line, w, line, color);
  pen.rect(x, y, line, h, color);
  pen.rect(x + w - line, y, line, h, color);
}

/** The sign of what the data shows (solid), or of what it may mean (dashed), and its name. */
export function kindOf(pen: Pen, kind: "observation" | "hypothesis", x: number, y: number, more = "") {
  if (kind === "hypothesis") dashed(pen, x, y, 12);
  else pen.rect(x, y, 12, 12, "#d9dcda");
  sign(pen, kind, x + 2, y + 2, 8, INK, 0.1);
  pen.text(`${kind === "hypothesis" ? "Hypothesis" : "Observation"}${more}`, x + 17, y + 9.1, { face: "bold", size: 8.6, color: TEXT });
}

function dashed(pen: Pen, x: number, y: number, size: number) {
  const [dash, line] = [size / 5, 0.9];
  for (let i = 0; i < 3; i++) {
    const at = i * 2 * dash;
    pen.rect(x + at, y, dash, line, SOFT);
    pen.rect(x + at, y + size - line, dash, line, SOFT);
    pen.rect(x, y + at, line, dash, SOFT);
    pen.rect(x + size - line, y + at, line, dash, SOFT);
  }
}

/** A dashed line on the left, next to everything that is not proven. */
export function doubt(pen: Pen, x: number, from: number, to: number) {
  for (let at = from; at < to; at += 5) pen.rect(x, at, 1.1, 3, FAINT);
}
