import { BLUE, brand, INK, LIME, mono, NIGHT, ORANGE, PICTURE, sign, trail, type Half } from "./parts";
import { fitName, widthOf, type Pen } from "./pen";

/** What the dark pictures of a report and of a match prep have in common: their edges and the board. */

const { ground: GROUND, text: TEXT, soft: SOFT, faint: FAINT, line: LINE } = NIGHT;

export const [LEFT, RIGHT, SEAM] = [48, PICTURE.w - 48, PICTURE.w / 2];
/** The line above the words at the lower edge. */
export const FOOT = PICTURE.h - 70;
const BOARD = { y: 76, h: 184 };
/** Where the board ends. */
export const BELOW = BOARD.y + BOARD.h;

/** The upper edge, and the two halves below it. */
export function head(pen: Pen, kind: string, left: Half, right: Half) {
  pen.rect(0, 0, PICTURE.w, PICTURE.h, GROUND);
  brand(pen, LEFT, 45, 21, TEXT);
  trail(pen, ["VALORANT", kind.toUpperCase()], RIGHT, 44, mono(16, SOFT), FAINT, 20);
  half(pen, left, 0);
  half(pen, right, SEAM);
}

function half(pen: Pen, { tone, name }: Half, x: number) {
  const sided = tone === "us" || tone === "them";
  if (tone !== "blank") pen.rect(x, BOARD.y, SEAM, BOARD.h, tone === "us" ? BLUE : tone === "them" ? ORANGE : "#15171b");
  if (!sided) pen.rect(x, BELOW - 1, SEAM, 1, LINE);
  if (!name) return;
  const { lines, size } = fitName(name, "wide", 80, 54, SEAM - LEFT - 30);
  lines.forEach((line, i) => pen.text(line, x ? RIGHT : LEFT - 2, BELOW - 34 - (lines.length - 1 - i) * size * 0.95, { face: "wide", size, color: sided ? INK : TEXT, align: x ? "right" : "left" }));
}

/** The sign of what the data shows (solid), or of what it may mean (dashed). */
export function mark(pen: Pen, kind: "observation" | "hypothesis", x: number, y: number, size: number) {
  if (kind === "observation") pen.rect(x, y, size, size, "#d9dcda");
  else {
    const dash = size / 5;
    for (let i = 0; i < 3; i++) {
      const at = i * 2 * dash;
      for (const [dx, dy, w, h] of [
        [at, 0, dash, 1.8],
        [at, size - 1.8, dash, 1.8],
        [0, at, 1.8, dash],
        [size - 1.8, at, 1.8, dash],
      ])
        pen.rect(x + dx, y + dy, w, h, SOFT);
    }
  }
  sign(pen, kind, x + size * 0.17, y + size * 0.17, size * 0.66, kind === "observation" ? INK : TEXT, 0.1);
}

/** The lower edge: where it comes from on the left, who may see it on the right, and what there is room for between them. */
export function foot(pen: Pen, from: string, to: string[], { ai, middle }: { ai?: boolean; middle?: string } = {}) {
  const ink = mono(15.5, SOFT);
  pen.rect(LEFT, FOOT, RIGHT - LEFT, 1, LINE);
  pen.text(from.toUpperCase(), LEFT, FOOT + 41, { ...ink, color: ai ? LIME : SOFT });
  const end = trail(
    pen,
    to.map((word) => word.toUpperCase()),
    RIGHT,
    FOOT + 41,
    ink,
    FAINT,
    11,
  );
  if (middle) pen.text(middle.toUpperCase(), (LEFT + widthOf(from.toUpperCase(), ink) + end) / 2, FOOT + 41, { ...ink, align: "center" });
}
