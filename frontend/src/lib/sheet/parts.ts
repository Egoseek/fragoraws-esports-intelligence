import { BLUE_WING, GREEN_WINGS, MARK, WHITE_WING } from "../brand";
import { lengthOf, widthOf, type Ink, type Pen } from "./pen";

/** The parts that all sheets have in common. */

/** A picture for a chat or a phone, 4 to 5. */
export const PICTURE = { w: 1080, h: 1350 } as const;
/** A page of paper: A4 in points. */
export const PAPER = { w: 595.28, h: 841.89 } as const;

export const APP = "Cloud9 Esports Intelligence";
/** Who may see a sheet: the license of the real match data allows only the team. */
export const markOf = (sample: boolean) => (sample ? "Fictional sample" : "Team use only");
export const BLUE = "#2f8bff";
export const ORANGE = "#f26a1b";
export const INK = "#0b0c0f";
/** Only for what the machine did. */
export const LIME = "#c8ff2e";
/** The green of the mark on white paper, where the bright one can hardly be seen. */
const LEAF = "#8fcc00";
/** The grays of a white page, and of the dark picture. */
export const PAGE = { text: "#111418", soft: "#454c56", faint: "#6b727c", line: "#d3d7dc", track: "#e6e9ec", plain: "#f0f2f4" } as const;
export const NIGHT = { ground: "#08090b", text: "#f3f4f2", soft: "#b9bec6", faint: "#8b929c", line: "#262a31", track: "#22262d" } as const;

/** One half of the board on a sheet: a team or a player in the color of its side, or only words. */
export type Half = { tone: "us" | "them" | "plain" | "blank"; name?: string };

/** Small words in capital letters, at the edges of a sheet. */
export const mono = (size: number, color: string): Ink => ({ face: "mono", size, color, track: 0.06 });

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
  const spot = { x, y: y - size * 0.97, scale: (size * 1.3) / MARK.h };
  pen.fill(BLUE_WING, BLUE, spot);
  pen.fill(WHITE_WING, color, spot);
  pen.fill(GREEN_WINGS, color === NIGHT.text ? LIME : LEAF, spot);
  pen.text(APP, x + MARK.w * spot.scale + size * 0.5, y, { face: "wide", size: size * 0.92, color });
}

/** Short words in one line, with a slash between them. It ends at `right`, and says where it begins. */
export function trail(pen: Pen, words: string[], right: number, y: number, ink: Ink, slash: string, gap = ink.size * 1.5): number {
  const between = widthOf("/", ink) + 2 * gap;
  // Drawn from left to right, so that the PDF is also read in this order.
  const left = right - words.reduce((sum, word) => sum + widthOf(word, ink), 0) - (words.length - 1) * between;
  let x = left;
  words.forEach((word, i) => {
    if (i) pen.text("/", x - gap, y, { ...ink, color: slash, align: "right" });
    pen.text(word, x, y, ink);
    x += widthOf(word, ink) + between;
  });
  return left;
}

/** A percentage with a small sign: "45%". It starts at `x`, or ends there. When it is wider than `room`, it gets smaller. */
export function percent(pen: Pen, text: string, x: number, y: number, full: Ink, small = 0.6, room = Infinity) {
  const [digits, sign] = text.endsWith("%") ? [text.slice(0, -1), "%"] : [text, ""];
  const ink = { ...full, size: Math.min(full.size, room / (lengthOf(digits, full.face) + (sign ? 0.03 + lengthOf(sign, full.face) * small : 0))) };
  const wide = widthOf(digits, ink);
  const [gap, end] = sign ? [ink.size * 0.03, lengthOf(sign, ink.face) * ink.size * small] : [0, 0];
  const left = ink.align === "right" ? x - wide - gap - end : x;
  pen.text(digits, left, y, { ...ink, align: "left" });
  if (sign) pen.text(sign, left + wide + gap, y, { ...ink, size: ink.size * small, align: "left" });
}

/* ───────────── signs ───────────── */

const circle = (x: number, y: number, r: number) => {
  const k = r * 0.5523;
  return `M${x + r} ${y}C${x + r} ${y + k} ${x + k} ${y + r} ${x} ${y + r}C${x - k} ${y + r} ${x - r} ${y + k} ${x - r} ${y}C${x - r} ${y - k} ${x - k} ${y - r} ${x} ${y - r}C${x + k} ${y - r} ${x + r} ${y - k} ${x + r} ${y}Z`;
};
/** Lines in a field of 24 × 24. */
const SIGNS = {
  player: `${circle(12, 12, 8)}M12 1L12 7M12 17L12 23M1 12L7 12M17 12L23 12M11 12L13 12`,
  attack: "M3.5 4L11.5 12L3.5 20M12.5 4L20.5 12L12.5 20",
  defense: "M12 1.8L20.5 5L20.5 12C20.5 17 17 20.4 12 22.4C7 20.4 3.5 17 3.5 12L3.5 5ZM12 8L12 16",
  round: "M12 1.8L22.2 12L12 22.2L1.8 12ZM12 8.6L15.4 12L12 15.4L8.6 12Z",
  /** What the data shows, and what it may mean: the same two signs as in the app. */
  observation: `M2 12C4.6 7.2 8 5 12 5C16 5 19.4 7.2 22 12C19.4 16.8 16 19 12 19C8 19 4.6 16.8 2 12Z${circle(12, 12, 3)}`,
  hypothesis: "M8.5 2.5L15.5 2.5M10 2.5L10 9L4.6 18.6C3.7 20.2 4.7 21.8 6.4 21.8L17.6 21.8C19.3 21.8 20.3 20.2 19.4 18.6L14 9L14 2.5M7 15L17 15",
  check: "M4 12.5L9.5 18L20 7",
  caution: "M12 5L12 14M12 17.5L12 19.5",
} as const;
export type Sign = keyof typeof SIGNS;
export const sign = (pen: Pen, name: Sign, x: number, y: number, size: number, color: string, width = 0.085) => pen.stroke(SIGNS[name], color, size * width, { x, y, scale: size / 24 });
