import type { Evidence, Finding } from "../../report";
import { BELOW, FOOT, foot, head, LEFT, mark, RIGHT, SEAM } from "../night";
import { NIGHT, percent } from "../parts";
import { canvasPen, fit, oneLine, widthOf, wrap, type Ink, type Pen } from "../pen";
import { isDoubtful, type Content } from "./content";

const { text: TEXT, soft: SOFT, line: LINE } = NIGHT;

const HALF = SEAM - 18 - LEFT;
const FACTS = RIGHT - HALF;

const heading: Ink = { face: "wide", size: 25, color: TEXT };
const summary: Ink = { face: "text", size: 23, color: TEXT };
const claim: Ink = { face: "text", size: 21, color: TEXT };
const LINES = { summary: 31.5, claim: 28 };
const FACT = 55;

/** The report as a picture: whom it is about, its summary, the main findings with their figures, and what to watch. */
export function drawPicture(c: CanvasRenderingContext2D, content: Content) {
  const pen = canvasPen(c);
  head(pen, content.kind, content.left, content.right);

  const title = isOnBoard(content) ? [] : wrap(content.title, { ...heading, size: 37 }, RIGHT - LEFT, 2);
  const about = [content.question && `Asked: ${content.question}`, content.filters && `Filters: ${content.filters}`].filter((l) => !!l).map((l) => wrap(l!, { ...claim, size: 20 }, RIGHT - LEFT, 1)[0]);
  const text = sentences(content.summary, summary, RIGHT - LEFT, 8);
  const top = BELOW + 58 + title.length * 43 + about.length * 28 + text.length * LINES.summary;

  /* ── what fits below it ── */
  const all = rowsOf(content);
  let room = FOOT - top - 78;
  let watch = Math.min(2, content.review.length);
  if (watch) room -= 64 + watch * 33;
  const rows: Row[] = [];
  for (const r of all) {
    if (r.h > room) continue;
    rows.push(r);
    room -= r.h;
  }
  while (watch < content.review.length && watch < 4 && room >= 70) {
    watch++;
    room -= 33;
  }
  rows.sort((a, b) => a.place - b.place);
  /** What is left goes between the parts. */
  const air = Math.min(30, Math.max(0, room / (rows.length + 4)));

  let y = BELOW + 57 + air * 0.8;
  title.forEach((line, i) => pen.text(line, LEFT - 1, y + i * 43, { ...heading, size: 37 }));
  y += (title.length - 1) * 43 + (title.length ? 0 : 4);
  about.forEach((line) => pen.text(line, LEFT, (y += 31), { ...claim, size: 20, color: SOFT }));
  y += 42 + air * 0.5;
  text.forEach((line, i) => pen.text(line, LEFT, y + i * LINES.summary, summary));
  y += (text.length - 1) * LINES.summary + 28 + air;

  if (rows.length) {
    pen.rect(LEFT, y, RIGHT - LEFT, 1, LINE);
    y += 45;
    pen.text(rows.length < all.length ? "Main findings" : "Findings", LEFT, y, heading);
    legend(pen, rows, y);
    y += 21;
    for (const r of rows) {
      row(pen, r, y, air);
      y += r.h + air;
    }
  }
  if (watch) {
    pen.rect(LEFT, y, RIGHT - LEFT, 1, LINE);
    y += 45 + air / 2;
    pen.text("Watch on video", LEFT, y, heading);
    y += 7;
    content.review.slice(0, watch).forEach((r, i) => {
      y += 33;
      pen.text(String(i + 1), LEFT, y + 1, { face: "figure", size: 26, color: TEXT });
      oneLine(pen, r.focus, LEFT + 27, y, { ...claim, color: SOFT }, "figure", RIGHT - LEFT - 27);
    });
  }

  const count = content.check?.counts[0];
  foot(pen, content.ai ? "Written by AI" : content.writer, [content.mark, content.date], { ai: content.ai, middle: count && "of" in count ? `${count.found} of ${count.of} figures found in the data` : undefined });
}

/** The board already says "47Star" and "Player report", so the picture does not need the title "Player report: 47Star". */
function isOnBoard({ title, left, right }: Content): boolean {
  const words = (text = "") => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const board = new Set([...words(left.name), ...words(right.name)]);
  return words(title).every((w) => board.has(w));
}


/** Whole sentences from the beginning of a text, as many as fit. Only when the first one is too long, it is cut. */
function sentences(text: string, ink: Ink, room: number, most: number): string[] {
  const parts = text.trim().split(/(?<=[.!?])(?<!\bvs\.)\s+(?=[\p{Lu}\d“"(])/u);
  let lines = wrap(parts[0], ink, room, most);
  for (let i = 2; i <= parts.length; i++) {
    const more = wrap(parts.slice(0, i).join(" "), ink, room);
    if (more.length > most) break;
    lines = more;
  }
  return lines;
}

/* ───────────── a finding ───────────── */

type Row = { f: Finding; /** Where it stands in the report. */ place: number; lines: string[]; facts: Evidence[]; h: number };

const INDENT = 44;

/** All findings, the first one of every part before the second ones: a report starts with what matters most. */
function rowsOf(content: Content): Row[] {
  let place = 0;
  return content.sections
    .flatMap((s) => s.findings.map((f, i) => ({ f, i, place: place++ })))
    .sort((a, b) => a.i - b.i || a.place - b.place)
    .map(({ f, place }) => {
      const lines = sentences(f.text, claim, HALF - INDENT, 4);
      const facts = f.evidence.filter((e) => !isDoubtful(content, e)).slice(0, 2);
      return { f, place, lines, facts, h: Math.max(lines.length * LINES.claim, facts.length * FACT - 8) + 38 };
    });
}


/** What the signs mean, for those that are there. */
function legend(pen: Pen, rows: Row[], y: number) {
  const ink: Ink = { face: "bold", size: 19, color: SOFT };
  let x = RIGHT;
  for (const kind of ["hypothesis", "observation"] as const) {
    if (!rows.some((r) => r.f.kind === kind)) continue;
    const word = kind === "hypothesis" ? "Hypothesis" : "Observation";
    pen.text(word, x, y - 1, { ...ink, align: "right" });
    x -= widthOf(word, ink) + 31;
    mark(pen, kind, x, y - 18, 22);
    x -= 24;
  }
}

/** The claim on the left and its figures on the right, like on the page of the report. */
function row(pen: Pen, { f, lines, facts }: Row, y: number, air: number) {
  pen.rect(LEFT, y, RIGHT - LEFT, 1, LINE);
  const top = y + 19 + air / 2;
  mark(pen, f.kind, LEFT, top + 1, 27);
  lines.forEach((line, i) => pen.text(line, LEFT + INDENT, top + 21 + i * LINES.claim, claim));
  facts.forEach((e, i) => {
    const at = top + i * FACT;
    percent(pen, e.value, FACTS, at + 36, { ...fit(e.value, ["figure"], 46, 112), color: TEXT }, 0.64);
    const room = HALF - 128;
    oneLine(pen, e.label, FACTS + 128, at + 18, { face: "bold", size: 20, color: TEXT }, "figure", room);
    oneLine(pen, e.sample, FACTS + 128, at + 40, { face: "text", size: 18, color: SOFT }, "figure", room);
  });
}
