/**
 * Heat maps: where many points lie close together. The points are counted on a fine grid, smoothed with a
 * bell curve and drawn in steps of one hue, like the height lines on a map.
 */
import { MAP } from "./palette";

export type XY = { x: number; y: number };

/** Smoothed counts on a grid of `cols` x `rows` cells, scaled so that the busiest cell is 1. Points are in cell units. */
export function density(points: XY[], cols: number, rows: number, sigma: number): Float32Array {
  let grid = new Float32Array(cols * rows);
  for (const { x, y } of points) {
    const c = Math.floor(x);
    const r = Math.floor(y);
    if (c >= 0 && r >= 0 && c < cols && r < rows) grid[r * cols + c] += 1;
  }
  const reach = Math.ceil(3 * sigma);
  const bell = Float32Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-0.5 * ((i - reach) / sigma) ** 2));
  // First along the rows, then along the columns: the same result as a round brush, in far fewer steps.
  for (const [step, size] of [
    [1, cols],
    [cols, rows],
  ]) {
    const next = new Float32Array(cols * rows);
    for (let i = 0; i < grid.length; i++) {
      if (!grid[i]) continue;
      const at = step === 1 ? i % cols : Math.floor(i / cols);
      for (let k = -Math.min(reach, at); k <= Math.min(reach, size - 1 - at); k++) next[i + k * step] += grid[i] * bell[k + reach];
    }
    grid = next;
  }
  let top = 0;
  for (const v of grid) if (v > top) top = v;
  return top ? grid.map((v) => v / top) : grid;
}

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const mix = (a: Rgb, b: Rgb, share: number): Rgb => a.map((v, i) => Math.round(v + (b[i] - v) * share)) as Rgb;

const STEPS = 7;

/** The steps of a heat map in one hue: from a dark tone near the floor over the color itself to a light one. */
export function heatColors(color: string): Rgb[] {
  const stops = [mix(rgb(MAP.floor), rgb(color), 0.3), rgb(color), mix(rgb(color), [255, 255, 255], 0.75)];
  return Array.from({ length: STEPS }, (_, i) => {
    const at = (i / (STEPS - 1)) * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(at));
    return mix(stops[k], stops[k + 1], at - k);
  });
}

const GRID = 170; // cells along the width: about 4 px each on a large screen
const FINE = 4; // picture pixels per cell, so that the edges of the steps are smooth
const SIGMA = 2.6; // smoothing in cells
const START = 0.06; // below this share of the peak nothing is drawn

/**
 * The heat map as a picture (data URL) for a drawing of `width` x `height` units. The square root keeps quiet
 * areas visible next to the busiest one. Only for the browser: it needs a canvas.
 */
export function heatPicture(points: XY[], width: number, height: number, color: string): string | null {
  if (!points.length || typeof document === "undefined") return null;
  const rows = Math.max(2, Math.round((GRID * height) / width));
  const cells = points.map((p) => ({ x: (p.x / width) * GRID, y: (p.y / height) * rows }));
  const field = density(cells, GRID, rows, SIGMA);
  const colors = heatColors(color);
  const canvas = document.createElement("canvas");
  canvas.width = GRID * FINE;
  canvas.height = rows * FINE;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const picture = context.createImageData(canvas.width, canvas.height);
  for (let py = 0; py < canvas.height; py++) {
    // Values belong to the middle of a cell; in between they are mixed.
    const y = Math.min(rows - 1, Math.max(0, (py + 0.5) / FINE - 0.5));
    const y0 = Math.min(rows - 2, Math.floor(y));
    for (let px = 0; px < canvas.width; px++) {
      const x = Math.min(GRID - 1, Math.max(0, (px + 0.5) / FINE - 0.5));
      const x0 = Math.min(GRID - 2, Math.floor(x));
      const i = y0 * GRID + x0;
      const upper = field[i] + (field[i + 1] - field[i]) * (x - x0);
      const lower = field[i + GRID] + (field[i + GRID + 1] - field[i + GRID]) * (x - x0);
      const v = Math.sqrt(upper + (lower - upper) * (y - y0));
      if (v < START) continue;
      const step = Math.min(STEPS - 1, Math.floor(((v - START) / (1 - START)) * STEPS));
      picture.data.set([...colors[step], 255], (py * canvas.width + px) * 4);
    }
  }
  context.putImageData(picture, 0, 0);
  return canvas.toDataURL();
}
