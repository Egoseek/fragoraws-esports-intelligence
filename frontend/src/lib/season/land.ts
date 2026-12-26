import { between, hills, seeded } from "./random";

/**
 * The shapes of the landscapes at the end of a page. They are built from triangles and boxes like the rest of the app,
 * on a sheet of 1600 by 260. The middle, 800, stands on the seam: a phone shows only the part around it.
 */
export const WIDE = 1600;
export const HIGH = 260;

type Point = readonly [x: number, y: number];
const n = (v: number) => String(Math.round(v * 10) / 10);
export const shape = (...points: Point[]) => `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}Z`;
export const box = (x: number, y: number, w: number, h: number) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`;

/** Ground up to the lower edge, with a soft upper line around `y`. */
export function ground(seed: number, y: number, rise: number, long: number) {
  const line = hills(seed);
  const points: Point[] = [];
  for (let x = 0; x <= WIDE; x += 16) points.push([x, y - rise * line(x / long)]);
  return shape([0, HIGH], ...points, [WIDE, HIGH]);
}

export type Mountain = { lit: string; shade: string; snowLit: string; snowShade: string };

/** Mountains with a bright and a dark side, the high ones at the back. */
export function mountains(seed: number, count: number, base: number, low: number, high: number): Mountain[] {
  const chance = seeded(seed);
  return Array.from({ length: count }, (_, i) => ({ x: ((i + 0.5 + (chance() - 0.5) * 0.7) / count) * (WIDE + 240) - 120, h: between(low, high, chance()), l: between(1.05, 1.6, chance()), r: between(1.05, 1.6, chance()), s: between(0.3, 0.44, chance()) }))
    .sort((a, b) => b.h - a.h)
    .map(({ x, h, l, r, s }) => {
      const top = base - h;
      const ridge: Point[] = [
        [x + h * 0.07, top + h * 0.26],
        [x - h * 0.06, top + h * 0.58],
        [x + h * 0.1, base],
      ];
      const [left, right] = [h * l, h * r];
      const cap = (side: number): Point[] => [
        [x, top],
        ridge[0],
        [x + h * 0.02, top + h * (s + 0.06)],
        [x + side * s * 0.34, top + h * (s - 0.08)],
        [x + side * s * 0.62, top + h * (s + 0.07)],
        [x + side * s * 0.8, top + h * (s - 0.06)],
        [x + side * s, top + h * s],
      ];
      return { lit: shape([x, top], ...ridge, [x - left, base]), shade: shape([x, top], ...ridge, [x + right, base]), snowLit: shape(...cap(-left)), snowShade: shape(...cap(right)) };
    });
}

/** Trees far away: one dark shape. */
export function forest(seed: number, count: number, base: number, low: number, high: number) {
  const chance = seeded(seed);
  const line = hills(seed + 1);
  return Array.from({ length: count }, (_, i) => {
    const x = ((i + chance()) / count) * WIDE;
    const h = between(low, high, chance());
    const y = base - 10 * line(x / 180);
    return shape([x, y - h], [x + h * 0.15, y - h * 0.6], [x + h * 0.09, y - h * 0.6], [x + h * 0.24, y - h * 0.26], [x + h * 0.15, y - h * 0.26], [x + h * 0.31, y + 4], [x - h * 0.31, y + 4], [x - h * 0.15, y - h * 0.26], [x - h * 0.24, y - h * 0.26], [x - h * 0.09, y - h * 0.6], [x - h * 0.15, y - h * 0.6]);
  }).join("");
}

export type Layer = { left: string; right: string; snow: string };

/** A fir tree on a sheet of 100 by 100, from its lowest branches to the top. Its two halves meet in the middle. */
export function fir(layers: number, wide: number): Layer[] {
  return Array.from({ length: layers }, (_, i) => {
    const up = layers - 1 - i;
    const long = 100 / (layers * 0.62 + 0.5);
    const top = (up * (94 - long)) / Math.max(1, layers - 1);
    const end = top + long;
    const w = wide * between(0.42, 1, up / Math.max(1, layers - 1));
    const at = (side: number, share: number): Point => [50 + side * w * share, top + (end - top) * share];
    return {
      left: shape([50, top], at(-1, 1), [50 - w * 0.62, end - long * 0.1], [50 - w * 0.36, end + long * 0.05], [50, end - long * 0.08]),
      right: shape([50, top], at(1, 1), [50 + w * 0.62, end - long * 0.1], [50 + w * 0.36, end + long * 0.05], [50, end - long * 0.08]),
      snow: shape([50, top], at(-1, 0.66), [50 - w * 0.42, top + long * 0.54], [50 - w * 0.22, top + long * 0.72], [50, top + long * 0.5], [50 + w * 0.2, top + long * 0.66], [50 + w * 0.36, top + long * 0.5], at(1, 0.62)),
    };
  });
}

export type Spot = { x: number; y: number; h: number; kind: number };

/** Places for trees in groups at both sides, the far ones first. */
export function grove(seed: number, areas: readonly (readonly [from: number, to: number, count: number, low: number, high: number, base: number])[]): Spot[] {
  const chance = seeded(seed);
  return areas
    .flatMap(([from, to, count, low, high, base]) => Array.from({ length: count }, (_, i) => ({ x: between(from, to, (i + chance()) / count), y: base + chance() * 12, h: between(low, high, chance()), kind: (chance() * 3) | 0 })))
    .sort((a, b) => a.y - b.y);
}

export type House = { x: number; wall: string; roof: string; chimney?: { stone: string; snow: string }; windows: string; bars: string; door: string; color: number };

export function house(x: number, base: number, w: number, wall: number, roof: number, color: number, smokes = false): House {
  const [l, r, eaves, top] = [x - w / 2, x + w / 2, base - wall, base - wall - roof];
  const over = 9;
  const slope = roof / (w / 2);
  const down = (px: number) => top + Math.abs(px - x) * slope;
  const thick = 9;
  const edge: Point[] = [];
  // The snow on the roof hangs down a little, in soft waves.
  for (let i = 0; i <= 12; i++) {
    const px = r + over - ((w + over * 2) * i) / 12;
    edge.push([px, down(px) + thick * (i % 2 ? 1.05 : 0.62) - (Math.abs(px - x) < 4 ? 2 : 0)]);
  }
  const cx = x + w * 0.27;
  const pane = w * 0.17;
  const wy = eaves + wall * 0.22;
  const windows = [x - w * 0.36, x + w * 0.19].map((px) => box(px, wy, pane, pane * 1.15)).join("") + box(x - pane * 0.4, eaves - roof * 0.42, pane * 0.8, pane * 0.9);
  const bars = [x - w * 0.36, x + w * 0.19].map((px) => box(px + pane / 2 - 0.7, wy, 1.4, pane * 1.15) + box(px, wy + pane * 0.5, pane, 1.4)).join("");
  return {
    x,
    color,
    wall: shape([l, base + 6], [l, eaves], [x, top], [r, eaves], [r, base + 6]),
    roof: shape([l - over, down(l - over) - 3], [x, top - 8], [r + over, down(r + over) - 3], ...edge),
    chimney: smokes ? { stone: box(cx - 6, down(cx) - 20, 12, 26), snow: box(cx - 8, down(cx) - 24, 16, 5.5) } : undefined,
    windows,
    bars,
    door: box(x - w * 0.085, base - wall * 0.56, w * 0.17, wall * 0.56 + 6),
  };
}

export type City = { walls: string; roofs: string; windows: string[] };

/** Towers next to each other. Their windows come in groups, so that some can go on and off. */
export function city(seed: number, count: number, base: number, low: number, high: number, chanceOfLight: number, groups: number, free = 0): City {
  const chance = seeded(seed);
  const walls: string[] = [];
  const roofs: string[] = [];
  const windows: string[][] = Array.from({ length: groups }, () => []);
  const step = WIDE / count;
  for (let i = 0; i < count; i++) {
    const w = step * between(0.72, 1.12, chance());
    const x = i * step + (step - w) * chance();
    // Lower towards the middle, where the tree and the year stand.
    const low2 = Math.min(1, 0.52 + Math.abs(x + w / 2 - WIDE / 2) / 640);
    const h = between(low, high, chance() ** 1.3) * low2;
    const top = base - h;
    walls.push(box(x, top, w, h + 40));
    const kind = chance();
    if (kind < 0.22) walls.push(box(x + w * 0.46, top - 22, w * 0.08, 24));
    else if (kind < 0.42) walls.push(shape([x + w * 0.18, top], [x + w * 0.5, top - 20], [x + w * 0.82, top]));
    else if (kind < 0.6) walls.push(box(x + w * 0.2, top - 9, w * 0.6, 10));
    if (kind >= 0.6) roofs.push(box(x - 1.5, top - 3.5, w + 3, 5));
    if (Math.abs(x + w / 2 - WIDE / 2) < free) continue;
    const [sx, sy] = [9.5, 12];
    for (let wx = x + 6; wx < x + w - 8; wx += sx) for (let wy = top + 9; wy < base - 4; wy += sy) if (chance() < chanceOfLight) windows[(chance() * groups) | 0].push(box(wx, wy, 4.6, 6));
  }
  return { walls: walls.join(""), roofs: roofs.join(""), windows: windows.map((g) => g.join("")) };
}

/** Lights on the big tree: along a curve on every layer. */
export function treeLights(layers: readonly Layer[], x: number, y: number, size: number, wide: number): { x: number; y: number; kind: number }[] {
  const count = layers.length;
  const long = 100 / (count * 0.62 + 0.5);
  return layers.flatMap((_, i) => {
    const up = count - 1 - i;
    const end = (up * (94 - long)) / Math.max(1, count - 1) + long;
    const w = wide * between(0.42, 1, up / Math.max(1, count - 1)) * 0.8;
    const amount = 3 + up;
    return Array.from({ length: amount }, (_, k) => {
      const p = (k + 0.5) / amount;
      return { x: x + (((p - 0.5) * 2 * w) / 100) * size, y: y + ((end - long * (0.34 - 0.16 * Math.sin(p * Math.PI) + 0.1 * p)) / 100) * size, kind: (k + i) % 4 };
    });
  });
}

/** Stars in the upper part. */
export function stars(seed: number, count: number, low: number) {
  const chance = seeded(seed);
  return Array.from({ length: count }, () => ({ x: chance() * WIDE, y: chance() ** 1.4 * low, r: between(0.6, 1.5, chance()) }));
}
