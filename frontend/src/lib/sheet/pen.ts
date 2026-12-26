import { familyOf, type Face } from "./faces";

export type Ink = {
  face: Face;
  size: number;
  /** #rrggbb */
  color: string;
  align?: "left" | "center" | "right";
  /** Room between the letters, in em. */
  track?: number;
};

/** Where a path stands, and how big its unit is. `mirror`: seen in a mirror. */
export type Spot = { x: number; y: number; scale?: number; mirror?: boolean };

/**
 * Draws a sheet: on a canvas for the picture and the preview, or into a PDF. Both count from the upper left corner, a
 * text stands on its line `y`, and a path has the letters of SVG, but only M, L, C and Z.
 */
export type Pen = {
  rect(x: number, y: number, w: number, h: number, color: string): void;
  fill(path: string, color: string, spot?: Spot): void;
  stroke(path: string, color: string, width: number, spot?: Spot): void;
  text(text: string, x: number, y: number, ink: Ink): void;
};

/* ───────────── measuring ───────────── */

const BIG = 1000;
let ruler: CanvasRenderingContext2D | undefined;

/** The width of a text of the size 1, with the kerning of its typeface. */
export function lengthOf(text: string, face: Face): number {
  ruler ??= document.createElement("canvas").getContext("2d")!;
  ruler.font = `${BIG}px "${familyOf(face)}"`;
  ruler.fontKerning = "normal";
  return ruler.measureText(text).width / BIG;
}

export const widthOf = (text: string, { face, size, track = 0 }: Pick<Ink, "face" | "size" | "track">) => (lengthOf(text, face) + Math.max(0, text.length - 1) * track) * size;

/** The first typeface with which a text fits. When it fits with none, the last one gets smaller. */
export function fit(text: string, faces: readonly Face[], size: number, room: number): { face: Face; size: number } {
  const face = faces.find((f) => lengthOf(text, f) * size <= room);
  if (face) return { face, size };
  const last = faces[faces.length - 1];
  return { face: last, size: room / lengthOf(text, last) };
}

/** A name in one line. When it would get much too small for that, in two lines of the size `two`. */
export function fitName(name: string, face: Face, size: number, two: number, room: number): { lines: string[]; size: number } {
  const one = Math.min(size, room / lengthOf(name, face));
  const words = name.split(" ");
  if (one >= size * 0.75 || words.length < 2) return { lines: [name], size: one };
  const ways = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  const longer = (lines: string[]) => Math.max(...lines.map((line) => lengthOf(line, face)));
  const lines = ways.sort((x, y) => longer(x) - longer(y))[0];
  return { lines, size: Math.min(two, room / longer(lines)) };
}

type Letters = Pick<Ink, "face" | "size" | "track">;

function filled(text: string, ink: Letters, room: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const line = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && widthOf(line, ink) <= room) lines[lines.length - 1] = line;
    else lines.push(word);
  }
  return lines;
}

/** Breaks a text into lines. What does not fit into the last one ends in "…". */
export function wrap(text: string, ink: Letters, room: number, most = 9): string[] {
  let lines = filled(text, ink, room);
  if (lines.length > most) {
    let last = lines.slice(most - 1).join(" ");
    while (last.length > 1 && widthOf(`${last}…`, ink) > room) last = last.slice(0, -1).trimEnd();
    return [...lines.slice(0, most - 1), `${last}…`];
  }
  // Shorter lines, when only a word or two are left for the last one.
  for (let share = 0.95; share > 0.7 && lines.length > 1 && widthOf(lines[lines.length - 1], ink) < room * 0.3; share -= 0.05) {
    const shorter = filled(text, ink, room * share);
    if (shorter.length > lines.length) break;
    lines = shorter;
  }
  return lines;
}

/* ───────────── on a canvas ───────────── */

export function canvasPen(c: CanvasRenderingContext2D): Pen {
  const at = (spot: Spot | undefined, draw: () => void) => {
    c.save();
    if (spot) {
      c.translate(spot.x, spot.y);
      c.scale((spot.mirror ? -1 : 1) * (spot.scale ?? 1), spot.scale ?? 1);
    }
    draw();
    c.restore();
  };
  return {
    rect(x, y, w, h, color) {
      c.fillStyle = color;
      c.fillRect(x, y, w, h);
    },
    fill(path, color, spot) {
      at(spot, () => {
        c.fillStyle = color;
        c.fill(new Path2D(path), "evenodd");
      });
    },
    stroke(path, color, width, spot) {
      at(spot, () => {
        c.strokeStyle = color;
        c.lineWidth = width / (spot?.scale ?? 1);
        c.lineJoin = "miter";
        c.stroke(new Path2D(path));
      });
    },
    text(text, x, y, ink) {
      c.font = `${ink.size}px "${familyOf(ink.face)}"`;
      c.fontKerning = "normal";
      c.textBaseline = "alphabetic";
      c.textAlign = "left";
      c.fillStyle = ink.color;
      if ("letterSpacing" in c) c.letterSpacing = `${(ink.track ?? 0) * ink.size}px`;
      if ("textRendering" in c) c.textRendering = "geometricPrecision";
      c.fillText(text, x - (ink.align === "right" ? 1 : ink.align === "center" ? 0.5 : 0) * widthOf(text, ink), y);
    },
  };
}
