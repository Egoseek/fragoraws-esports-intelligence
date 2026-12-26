import type { Who } from "../analysis/data";
import { BLUE_WING, MARK, WHITE_WING, WING_BLUE } from "../brand";
import type { Row, Sign } from "./content";
import { fit, lengthOf, widthOf, type Ink, type Pen } from "./pen";

/** The parts that both sheets have in common. */

export const APP = "Cloud9 Esports Intelligence";
export const BLUE = "#2f8bff";
export const ORANGE = "#f26a1b";
export const INK = "#0b0c0f";

/** Mixes two colors: 0 is the first one, 1 the second one. */
export function mix(a: string, b: string, share: number): string {
  return `#${[1, 3, 5]
    .map((i) => {
      const [x, y] = [a, b].map((c) => parseInt(c.slice(i, i + 2), 16));
      return Math.round(x + (y - x) * share)
        .toString(16)
        .padStart(2, "0");
    })
    .join("")}`;
}

/** The mark and the name of the app. The second wing has the color of the text, white or ink. */
export function brand(pen: Pen, x: number, y: number, size: number, color: string) {
  const spot = { x, y: y - size * 0.86, scale: (size * 0.98) / MARK.h };
  pen.fill(BLUE_WING, WING_BLUE, spot);
  pen.fill(WHITE_WING, color, spot);
  pen.text(APP, x + MARK.w * spot.scale + size * 0.5, y, { face: "wide", size: size * 0.92, color });
}

/** Short words in one line, with a slash between them. It ends at `right`. */
export function trail(pen: Pen, words: string[], right: number, y: number, ink: Ink, slash: string, gap = ink.size * 1.5) {
  const between = widthOf("/", ink) + 2 * gap;
  // Drawn from left to right, so that the PDF is also read in this order.
  let x = right - words.reduce((sum, word) => sum + widthOf(word, ink), 0) - (words.length - 1) * between;
  words.forEach((word, i) => {
    if (i) pen.text("/", x - gap, y, { ...ink, color: slash, align: "right" });
    pen.text(word, x, y, ink);
    x += widthOf(word, ink) + between;
  });
}

/** The emblem of a team, as on the analysis screen: a plate that points at the other team. `x` is its outer edge. */
export function plate(pen: Pen, who: Who, letters: string, x: number, y: number, h: number) {
  const scale = h / 100;
  const color = who === "us" ? BLUE : ORANGE;
  pen.fill("M0 0L104 0L132 50L104 100L0 100Z M112 0L124 0L152 50L124 100L112 100L140 50Z", color, { x, y, scale, mirror: who === "them" });
  const { face, size } = fit(letters, ["wide", "bold", "figure"], h * 0.42, h * 0.98);
  pen.text(letters, x + (who === "us" ? 1 : -1) * h * 0.57, y + h * 0.5 + size * 0.355, { face, size, color: INK, align: "center" });
}
export const plateWidth = (h: number) => h * 1.52;

/** A percentage with a small sign: "45%". It starts at `x`, or ends there. */
export function percent(pen: Pen, text: string, x: number, y: number, ink: Ink, small = 0.6) {
  const [digits, sign] = text.endsWith("%") ? [text.slice(0, -1), "%"] : [text, ""];
  const wide = widthOf(digits, ink);
  const [gap, end] = sign ? [ink.size * 0.03, lengthOf(sign, ink.face) * ink.size * small] : [0, 0];
  const left = ink.align === "right" ? x - wide - gap - end : x;
  pen.text(digits, left, y, { ...ink, align: "left" });
  if (sign) pen.text(sign, left + wide + gap, y, { ...ink, size: ink.size * small, align: "left" });
}

export type RowLook = { left: number; right: number; bar: number; gap: number; h: number; track: string; us: string; them: string; value: Ink; label: Ink; empty?: string };

/** One comparison: the bars start in the middle of the sheet and grow towards their team. `y` is the line of the text. */
export function row(pen: Pen, r: Row, y: number, look: RowLook) {
  const { left, right, bar, gap, h, value, label } = look;
  const middle = (left + right) / 2;
  const top = y - value.size * 0.355 - h / 2;
  pen.text(r.us.text, left, y, value);
  const { size } = fit(r.label, [label.face], label.size, 2 * gap - label.size);
  pen.text(r.label, middle, y, { ...label, size, align: "center" });
  pen.text(r.them.text, right, y, { ...value, align: "right" });
  for (const who of ["us", "them"] as const) {
    const n = r.parts?.[who] ?? 1;
    const between = n > 1 ? h * 0.26 : 0;
    const part = (bar - (n - 1) * between) / n;
    const full = (r[who].share ?? 0) * n;
    for (let i = 0; i < n; i++) {
      const from = gap + i * (part + between);
      const draw = (share: number, color: string) => pen.rect(who === "us" ? middle - from - part * share : middle + from, top, part * share, h, color);
      draw(1, look.track);
      const filled = Math.min(1, Math.max(0, full - i));
      if (filled > 0.001) draw(filled, who === "us" ? look.us : look.them);
    }
  }
}

/** A square in the color of each team and its name, from the right edge on. */
export function legend(pen: Pen, names: Record<Who, string>, right: number, y: number, ink: Ink, colors: Record<Who, string>) {
  const [square, between] = [ink.size * 1.05, ink.size * 1.6];
  let x = right - widthOf(names.us, ink) - widthOf(names.them, ink) - 2 * square - between;
  for (const who of ["us", "them"] as const) {
    pen.rect(x, y - ink.size * 0.68, ink.size * 0.64, ink.size * 0.64, colors[who]);
    pen.text(names[who], x + square, y, ink);
    x += square + widthOf(names[who], ink) + between;
  }
}

/* ───────────── signs ───────────── */

const circle = (x: number, y: number, r: number) => {
  const k = r * 0.5523;
  return `M${x + r} ${y}C${x + r} ${y + k} ${x + k} ${y + r} ${x} ${y + r}C${x - k} ${y + r} ${x - r} ${y + k} ${x - r} ${y}C${x - r} ${y - k} ${x - k} ${y - r} ${x} ${y - r}C${x + k} ${y - r} ${x + r} ${y - k} ${x + r} ${y}Z`;
};
/** Lines in a field of 24 × 24. */
const SIGNS: Record<Sign, string> = {
  player: `${circle(12, 12, 8)}M12 1L12 7M12 17L12 23M1 12L7 12M17 12L23 12M11 12L13 12`,
  attack: "M3.5 4L11.5 12L3.5 20M12.5 4L20.5 12L12.5 20",
  defense: "M12 1.8L20.5 5L20.5 12C20.5 17 17 20.4 12 22.4C7 20.4 3.5 17 3.5 12L3.5 5ZM12 8L12 16",
  round: "M12 1.8L22.2 12L12 22.2L1.8 12ZM12 8.6L15.4 12L12 15.4L8.6 12Z",
};
export const sign = (pen: Pen, name: Sign, x: number, y: number, size: number, color: string) => pen.stroke(SIGNS[name], color, size * 0.085, { x, y, scale: size / 24 });
