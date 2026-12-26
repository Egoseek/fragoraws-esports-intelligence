import type { S } from "../api";
import type { FormPoint, RoundPoint, Who } from "./data";

/**
 * Where the points stand in every stage. A point is one real round of a team, a kill or a death of a player, or one
 * simulated match; it keeps its number from stage to stage, so the same points become the next chart. All lengths are
 * pixels.
 */
export type Box = { x: number; y: number; w: number; h: number };
export type Rgb = readonly [number, number, number];

export const US: Rgb = [0x2f / 255, 0x8b / 255, 1];
export const THEM: Rgb = [0xf2 / 255, 0x6a / 255, 0x1b / 255];
export const LIME: Rgb = [0xc8 / 255, 1, 0x2e / 255];
export const PAPER: Rgb = [0.9, 0.92, 0.9];
export const ATTACK: Rgb = [0xea / 255, 0x6c / 255, 0x5a / 255];
export const DEFENSE: Rgb = [0x12 / 255, 0xab / 255, 0xbd / 255];
const TEAM = [US, THEM] as const;
export const TONE: Record<Who, Rgb> = { us: US, them: THEM };

/** Room for texts above and below the points of a chart, in rem. The second pair is for a phone, the third one for a low window. */
export const AREAS = {
  wall: [6, 1.75, 6.5, 1.75],
  skyline: [6, 3, 6.5, 3.25],
  situations: [0, 1.6, 0, 1.6],
  profile: [0, 0, 0, 0],
  players: [2.7, 1.9, 4, 1.9],
  columns: [0, 1.75, 0, 4],
  form: [3, 1.75, 5, 1.75],
  hill: [6.5, 2, 7.5, 2],
  piles: [8.75, 2, 10, 2],
  board: [8.75, 11.75, 6.75, 25, 6.25, 10.75],
} as const;
export type Area = keyof typeof AREAS;

/** Narrower charts than this many rem have the layout of a phone. */
export const NARROW = 36;
/** And lower ones than this have smaller texts. */
export const LOW = 23;

export function inside(box: Box, key: Area, rem: number): Box {
  const room = AREAS[key];
  const [top, bottom] = room.slice(box.w < NARROW * rem ? 2 : box.h < LOW * rem && room.length > 4 ? 4 : 0).map((v) => v * rem);
  return { ...box, y: box.y + top, h: Math.max(1, box.h - top - bottom) };
}

/** Four numbers for each point: x, y, z and 1 when the place is in the turning cube of the core (then x, y, z go from -1 to 1). */
export type Cloud = { n: number; place: Numbers; /** Red, green, blue and strength. */ look: Numbers; size: Numbers; /** From 0, leaves first, to 1, leaves last. */ delay: Numbers };
type Numbers = Float32Array<ArrayBuffer>;

/** Every point waits invisibly in the core. */
export function cloud(n: number): Cloud {
  const place = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) place[i * 4 + 3] = 1;
  return { n, place, look: new Float32Array(n * 4), size: new Float32Array(n).fill(2), delay: new Float32Array(n) };
}

/** The same "random" number for the same point every time. */
export const chance = (i: number) => {
  const v = Math.sin(i * 12.9898 + 1) * 43758.5453;
  return v - Math.floor(v);
};

/** The points of a chart: how many there are, and if they move in a strict order, as in the calm look. */
type Crowd = { n: number; calm: boolean };

/** When a point leaves, from 0 to 1: first by the `order` in the chart, and then by chance. A calm crowd leaves nothing to chance, it has a second order. */
const turnOf = ({ calm }: Crowd, i: number, order: number, luck: number, second = order) => (1 - luck) * order + luck * (calm ? second : chance(i));

function put(c: Cloud, i: number, x: number, y: number, size: number, color: Rgb, strength: number, delay: number) {
  const k = i * 4;
  c.place[k] = x;
  c.place[k + 1] = y;
  c.place[k + 2] = c.place[k + 3] = 0;
  c.look[k] = color[0];
  c.look[k + 1] = color[1];
  c.look[k + 2] = color[2];
  c.look[k + 3] = strength;
  c.size[i] = size;
  c.delay[i] = delay;
}

/** The points as a cube inside the core, in layers from left to right. */
function fillCore(c: Cloud, points: number, size: number, look: (i: number) => readonly [Rgb, number]) {
  const side = Math.ceil(Math.cbrt(points));
  const at = (v: number) => ((v + 0.5) / side - 0.5) * 1.5;
  for (let i = 0; i < points; i++) {
    const [color, strength] = look(i);
    put(c, i, at(Math.floor(i / (side * side))), at(Math.floor(i / side) % side), size, color, strength, chance(i));
    c.place[i * 4 + 2] = at(i % side);
    c.place[i * 4 + 3] = 1;
  }
  return c;
}

/** The largest distance between points with which a pile of `most` points is at most `room` high. */
function pitchFor(most: number, width: number, room: number, largest: number): { pitch: number; across: number } {
  let pitch = largest;
  while (pitch > 1.6 && Math.ceil(most / Math.max(1, Math.floor(width / pitch))) * pitch > room) pitch -= 0.05;
  return { pitch, across: Math.max(1, Math.floor(width / pitch)) };
}

/* ───────────── before the start, and inside the core ───────────── */

/** A point at the start: at which of the two emblems it waits, and its color. */
export type Seed = { side: 0 | 1; color: Rgb };

/** Every point waits at its emblem. */
export function atEmblems(n: number, seeds: readonly Seed[], tips: readonly [Tip, Tip]): Cloud {
  const c = cloud(n);
  seeds.forEach(({ side, color }, i) => put(c, i, tips[side].x, tips[side].y, 2, color, 0, chance(i)));
  return c;
}
export type Tip = { x: number; y: number };

/** The points in the core, together never brighter than its frame. With two teams, each has one half of the cube. */
export const inCore = (n: number, seeds: readonly Seed[]) => fillCore(cloud(n), seeds.length, 2, (i) => [seeds[i].color, 0.36 * Math.min(1, 2200 / seeds.length)]);

/** The matches in the core, before they are simulated. */
export const waiting = (n: number, matches: number) => fillCore(cloud(n), matches, 1.4, () => [LIME, 0.13]);

/* ───────────── 1: every round, one column for each map ───────────── */

/** Rounds before the teams change sides. The column has a gap there. */
const HALF = 12;

export function wallOf(logs: readonly [S["RoundLog"], S["RoundLog"]], w: number, h: number) {
  const most = Math.max(1, ...logs.map((l) => l.maps.length));
  const rows = Math.min(32, Math.max(24, ...logs.flatMap((l) => l.maps.map((m) => m.rounds.length)))) + 1;
  const seam = 10;
  // Many maps do not fit into one row of columns.
  let best = { cell: 0, bands: 1 };
  for (let bands = 1; bands <= 5; bands++) {
    const cell = Math.min(12, (w / 2 - seam) / Math.ceil(most / bands), h / (bands * rows + (bands - 1) * 2));
    if (cell > best.cell * 1.02) best = { cell, bands };
  }
  return { ...best, rows, seam, perBand: Math.ceil(most / best.bands) };
}

export function wall(crowd: Crowd, rounds: RoundPoint[], logs: readonly [S["RoundLog"], S["RoundLog"]], box: Box): Cloud {
  const c = cloud(crowd.n);
  const g = wallOf(logs, box.w, box.h);
  const most = Math.max(1, ...logs.map((l) => l.maps.length));
  rounds.forEach((r, i) => {
    // The newest map stands next to the seam.
    const age = logs[r.who].maps.length - 1 - r.game;
    const x = g.seam + ((age % g.perBand) + 0.5) * g.cell;
    const y = Math.floor(age / g.perBand) * (g.rows + 2) + r.round + (r.round >= HALF ? 1 : 0) + 0.5;
    put(c, i, box.x + box.w / 2 + (r.who ? x : -x), box.y + box.h - y * g.cell, Math.max(1.5, g.cell * 0.84), TEAM[r.who], r.won ? 0.9 : 0.24, turnOf(crowd, i, 1 - age / most, 0.18, r.round / g.rows));
  });
  return c;
}

/* ───────────── piles in columns, above and below a name ───────────── */

/** Where a point stands: in which column, above or below the name, and bright (won) or dim (lost). */
export type Seat = { column: number; up: boolean; bright: boolean; color: Rgb };
type Pile = { bright: number; dim: number };
const sizeOf = (p: Pile) => p.bright + p.dim;

/** What the columns leave free, in pixels. */
export type Stand = { /** The middle part, with the names. */ middle: number; /** For the figures at the end of a pile. */ ends: number; /** Between the middle and the points. */ gap: number; /** The part of a column that its points may use. */ fill: number; /** The largest distance between two points. */ pitch: number };

/** Points without a seat stay in the core. */
export type Seats = { columns: number; of: readonly (Seat | undefined)[] };

/** So many of these points take the same seat. */
export type Group = Seat & { from: readonly number[]; count: number };

/** Hands out the points one after another: each group gets the next ones of its list. */
export function seated(n: number, columns: number, groups: readonly Group[]): Seats {
  const of = new Array<Seat | undefined>(n).fill(undefined);
  const next = new Map<readonly number[], number>();
  for (const { from, count, ...seat } of groups) {
    const start = next.get(from) ?? 0;
    for (const i of from.slice(start, start + count)) of[i] = seat;
    next.set(from, start + count);
  }
  return { columns, of };
}

export function columnsOf({ columns, of }: Seats, w: number, h: number, { middle, ends, gap, fill, pitch }: Stand) {
  const piles = Array.from({ length: columns }, () => ({ up: { bright: 0, dim: 0 }, down: { bright: 0, dim: 0 } }));
  for (const s of of) if (s) piles[s.column][s.up ? "up" : "down"][s.bright ? "bright" : "dim"]++;
  const col = w / Math.max(1, columns);
  // Without points below them, the names stand at the bottom.
  const both = piles.some((p) => sizeOf(p.down));
  const top = both ? (h - middle) / 2 : h - middle;
  const pile = pitchFor(Math.max(1, ...piles.flatMap((p) => [sizeOf(p.up), sizeOf(p.down)])), col * fill, top - ends - gap, pitch);
  return { piles, both, col, top, bottom: top + middle, ...pile, /** The height of a pile, with the gap next to the middle. */ heightOf: (p: Pile) => gap + Math.ceil(sizeOf(p) / pile.across) * pile.pitch };
}

/** The bright points stand next to the name, so the bright part of a pile is the share that was won. */
export function inColumns(crowd: Crowd, seats: Seats, box: Box, stand: Stand): Cloud {
  const c = cloud(crowd.n);
  const g = columnsOf(seats, box.w, box.h, stand);
  const most = Math.max(1, ...g.piles.flatMap((p) => [sizeOf(p.up), sizeOf(p.down)]));
  const next = new Array<number>(seats.columns * 4).fill(0);
  seats.of.forEach((s, i) => {
    if (!s) return;
    const k = next[s.column * 4 + (s.up ? 2 : 0) + (s.bright ? 1 : 0)]++;
    const place = s.bright ? k : g.piles[s.column][s.up ? "up" : "down"].bright + k;
    const x = box.x + (s.column + 0.5) * g.col + ((place % g.across) - (g.across - 1) / 2) * g.pitch;
    const rise = (Math.floor(place / g.across) + 0.5) * g.pitch + stand.gap;
    put(c, i, x, box.y + (s.up ? g.top - rise : g.bottom + rise), Math.max(1.4, g.pitch * 0.82), s.color, s.bright ? 0.9 : 0.26, turnOf(crowd, i, s.column / seats.columns, 0.25, place / most));
  });
  return c;
}

/** Columns with a name, and with a picture above it. The figures stand at the ends of the piles. */
export function namedColumns(columns: number, pictures: boolean, w: number, h: number, rem: number): Stand & { picture: number; name: number } {
  const picture = pictures ? Math.min(5 * rem, (w / Math.max(1, columns)) * 0.66, h * 0.18) : 0;
  const name = (pictures ? 1.5 : 2.25) * rem;
  return { picture, name, middle: picture + name, ends: 3.25 * rem, gap: 7, fill: 0.78, pitch: 10 };
}

/** One narrow column for each map or match, with only a line between above and below. */
export const skyline = (rem: number): Stand => ({ middle: 3, ends: 0, gap: 2, fill: 0.84, pitch: rem });

/* ───────────── the points of a map become one spot in time ───────────── */

/** Which part of the values a time chart shows, for example 0.2 to 0.8. What lies outside stands on its edge. */
export type Range = readonly [low: number, high: number];

export function timeScale(forms: readonly FormPoint[][], range: Range, w: number, h: number, rem: number) {
  const times = forms.flat().map((p) => p.time);
  const from = Math.min(...times);
  const to = Math.max(...times, from + 1);
  const [top, bottom] = AREAS.form.slice(w < NARROW * rem ? 2 : 0).map((v) => v * rem);
  const pad = { top, right: (w < NARROW * rem ? 4 : 7.5) * rem, bottom, left: 2.75 * rem };
  return {
    pad,
    from,
    to,
    x: (time: number) => pad.left + ((time - from) / (to - from)) * (w - pad.left - pad.right),
    y: (value: number) => h - pad.bottom - ((Math.min(range[1], Math.max(range[0], value)) - range[0]) / (range[1] - range[0])) * (h - pad.top - pad.bottom),
  };
}

/** A point in a time chart: on which line, for which of its maps, and which one of the points of this map. */
export type Moment = { line: number; at: number; k: number; color: Rgb };

export function overTime(crowd: Crowd, moments: readonly (Moment | undefined)[], forms: readonly FormPoint[][], range: Range, box: Box, rem: number): Cloud {
  const c = cloud(crowd.n);
  const s = timeScale(forms, range, box.w, box.h, rem);
  moments.forEach((m, i) => {
    if (!m) return;
    const p = forms[m.line][m.at];
    // The maps of one match have the same time, so they stand a little apart.
    const same = m.at - forms[m.line].findIndex((x) => x.time === p.time);
    const angle = m.k * 2.399963;
    const away = Math.sqrt(m.k + 0.5) * 1.05;
    put(c, i, box.x + s.x(p.time) + same * 3 + Math.cos(angle) * away, box.y + s.y(p.value) + Math.sin(angle) * away, 1.7, m.color, p.won ? 0.6 : 0.26, turnOf(crowd, i, (p.time - s.from) / (s.to - s.from), 0.2));
  });
  return c;
}

/* ───────────── 7: simulated matches ───────────── */

/** Larger margins stand in the last column. */
export const FAR = 26;

/** Matches in each column, by our rounds minus theirs, from -FAR to FAR. */
export function marginCounts(margins: number[]): number[] {
  const counts = new Array<number>(FAR * 2 + 1).fill(0);
  for (const m of margins) counts[Math.max(-FAR, Math.min(FAR, m)) + FAR]++;
  return counts;
}

export function hillOf(margins: number[], w: number, h: number) {
  const bin = w / (FAR * 2 + 1);
  return { bin, ...pitchFor(Math.max(1, ...marginCounts(margins)), bin * 0.96, h, 5) };
}

const winner = (s: S["SimulationOut"], i: number): 0 | 1 => (s.results[Number(s.outcomes[i])].us > s.results[Number(s.outcomes[i])].them ? 0 : 1);

/** Every match falls on the column of its margin, in the order in which it was simulated. Ours is the left side. */
export function hill(crowd: Crowd, s: S["SimulationOut"], box: Box): Cloud {
  const c = cloud(crowd.n);
  const g = hillOf(s.margins, box.w, box.h);
  const height = new Array<number>(FAR * 2 + 1).fill(0);
  s.margins.forEach((margin, i) => {
    const m = Math.max(-FAR, Math.min(FAR, margin));
    const k = height[m + FAR]++;
    const x = box.x + box.w / 2 - m * g.bin + ((k % g.across) - (g.across - 1) / 2) * g.pitch;
    put(c, i, x, box.y + box.h - (Math.floor(k / g.across) + 0.5) * g.pitch, Math.max(1.2, g.pitch * 0.8), TEAM[winner(s, i)], 0.88, turnOf(crowd, i, i / s.margins.length, 0.06));
  });
  return c;
}

export function pilesOf(s: S["SimulationOut"], w: number, h: number) {
  const col = w / s.results.length;
  return { col, ...pitchFor(Math.max(1, ...s.results.map((r) => r.matches)), col * 0.86, h, 6) };
}

/**
 * The matches with each result, in the order in which they were simulated. In a calm crowd they go from the left side of
 * the hill to its right side: neighbors stay neighbors in the next charts.
 */
function byResult(s: S["SimulationOut"], calm: boolean): number[][] {
  const groups = s.results.map((): number[] => []);
  for (let i = 0; i < s.outcomes.length; i++) groups[Number(s.outcomes[i])].push(i);
  if (calm) for (const group of groups) group.sort((a, b) => s.margins[b] - s.margins[a] || a - b);
  return groups;
}

/** The same matches, one pile for each result: 2–0, 2–1, 1–2 and 0–2. */
export function piles(crowd: Crowd, s: S["SimulationOut"], box: Box): Cloud {
  const c = cloud(crowd.n);
  const g = pilesOf(s, box.w, box.h);
  byResult(s, crowd.calm).forEach((group, result) => {
    const rows = Math.ceil(group.length / g.across);
    // The highest row is not full: only so many columns reach it.
    const high = group.length - g.across * (rows - 1);
    /** Row by row. A calm crowd stands column by column. */
    const seat = (k: number) => {
      if (!crowd.calm) return [k % g.across, Math.floor(k / g.across)];
      const rest = k - high * rows;
      return rest < 0 ? [Math.floor(k / rows), k % rows] : [high + Math.floor(rest / (rows - 1)), rest % (rows - 1)];
    };
    group.forEach((i, k) => {
      const [col, row] = seat(k);
      const x = box.x + (result + 0.5) * g.col + (col - (g.across - 1) / 2) * g.pitch;
      put(c, i, x, box.y + box.h - (row + 0.5) * g.pitch, Math.max(1.2, g.pitch * 0.8), TEAM[winner(s, i)], 0.88, turnOf(crowd, i, k / group.length, 1));
    });
  });
  return c;
}

/** Rows and columns for so many points in a rectangle: as square as possible, not higher than it, and with few empty places in the last column. */
function gridOf(points: number, w: number, h: number) {
  const even = Math.sqrt((points * h) / w);
  let best = { rows: 1, cols: points, miss: Infinity };
  for (let rows = Math.max(1, Math.floor(even * 0.7)); rows <= Math.ceil(even * 1.25); rows++) {
    const cols = Math.ceil(points / rows);
    const height = (w * rows) / cols;
    const miss = 0.5 * (cols - points / rows) + 3 * Math.abs(Math.log(height / h)) + (height > h * 1.03 ? 1 : 0);
    if (miss < best.miss) best = { rows, cols, miss };
  }
  return best;
}

export function boardOf(matches: number, w: number, h: number) {
  const { rows, cols } = gridOf(matches, w, h);
  const pitch = w / cols;
  return { rows, cols, pitch, height: pitch * rows };
}

/** Between the boards of two teams that cannot be simulated, in rem. */
export const APART = 1.5;

/* ───────────── the report ───────────── */

/** The sheet of paper in the place of the chart: upright on the left, and on a phone a low one above the text. */
export function sheetOf(chart: Box, rem: number): Box {
  if (chart.w < NARROW * rem) return { ...chart, h: 9 * rem };
  const h = chart.h - 1.5 * rem;
  return { x: chart.x, y: chart.y + 0.25 * rem, w: Math.min(h * 0.76, chart.w * 0.42), h };
}

type Letter = { x: number; y: number; kind: "head" | "word" | "figure"; /** Which word it belongs to. */ word: number };

/** So many letters a report has here. The real one has about five times as many, but nobody could see them. */
export const LETTERS = 2600;

/** Words made of squares, line by line: a title, then paragraphs with small headings. */
function lettersOf(w: number, h: number, pitch: number): Letter[] {
  const out: Letter[] = [];
  const across = Math.max(6, Math.floor(w / pitch));
  let y = pitch / 2;
  let word = 0;
  const line = (cells: number, kind: "head" | "word") => {
    for (let x = 0; x < cells; ) {
      const long = Math.min(cells - x, 2 + Math.floor(chance(word + 7) * 7));
      const figure = kind === "word" && chance(word + 400) < 0.16;
      for (let k = 0; k < long; k++) out.push({ x: (x + k + 0.5) * pitch, y, kind: figure ? "figure" : kind, word });
      x += long + 1;
      word++;
    }
    y += pitch * (kind === "head" ? 1 : 2.1);
  };
  const heading = (share: number) => {
    // Two rows without a gap look like bold letters.
    for (let row = 0; row < 2; row++) for (let x = 0; x < Math.round(across * share); x++) out.push({ x: (x + 0.5) * pitch, y: y + row * pitch, kind: "head", word });
    y += pitch * 3.4;
  };
  heading(0.72);
  for (let part = 0; y < h - pitch; part++) {
    if (part) heading(0.28 + 0.24 * chance(part + 900));
    const lines = 3 + Math.floor(chance(part + 50) * 4);
    for (let i = 0; i < lines && y < h - pitch / 2; i++) line(Math.round(across * (i < lines - 1 ? 0.93 + 0.07 * chance(word) : 0.3 + 0.5 * chance(word + 3))), "word");
    y += pitch * 1.4;
  }
  return out;
}

/**
 * The points become the letters of the report. They leave the core in the order in which one reads. The first `seeds`
 * points stand for data, so they are spread over the whole page: when it is full, the core is empty.
 */
export function writtenOn(n: number, seeds: number, box: Box, rem: number, colors: readonly Rgb[]): Cloud {
  const c = cloud(n);
  const room = 1.25 * rem;
  const [w, h] = [Math.max(1, box.w - room * 2), Math.max(1, box.h - room * 2)];
  // Smaller letters than this would only be a gray area.
  const wanted = Math.min(LETTERS, Math.round((w * h) / 27));
  let pitch = Math.sqrt((w * h) / wanted);
  let letters = lettersOf(w, h, pitch);
  while (letters.length < wanted && pitch > 1) letters = lettersOf(w, h, (pitch *= 0.97));
  const all = letters.length;
  const taken = new Uint8Array(all);
  const write = (i: number, k: number, strength: number) => {
    const { x, y, kind, word } = letters[k];
    taken[k] = 1;
    put(c, i, box.x + room + x, box.y + room + y, Math.max(1.1, pitch * 0.8), kind === "figure" ? colors[Math.floor(chance(word + 70) * colors.length)] : PAPER, (kind === "word" ? 0.42 : 0.95) * strength, k / all);
  };
  // With more data than letters, some points share one.
  for (let i = 0; i < seeds; i++) write(i, Math.floor((i * all) / seeds), Math.min(1, all / seeds));
  for (let k = 0, i = seeds; k < all && i < n; k++) if (!taken[k]) write(i++, k, 1);
  return c;
}

/** Without a simulation each team has a board with all its rounds. The won ones start at its outer edge. */
export function boards(crowd: Crowd, rounds: RoundPoint[], box: Box, rem: number): Cloud {
  const c = cloud(crowd.n);
  const w = (box.w - APART * rem) / 2;
  for (const who of [0, 1] as const) {
    const own = rounds.flatMap((r, i) => (r.who === who ? [i] : []));
    const order = [...own.filter((i) => rounds[i].won), ...own.filter((i) => !rounds[i].won)];
    const { rows, cols } = gridOf(order.length, w, box.h);
    order.forEach((i, at) => {
      const x = ((Math.floor(at / rows) + 0.5) / cols) * w;
      const y = (((at % rows) + 0.5) / rows) * box.h;
      put(c, i, box.x + (who ? box.w - x : x), box.y + y, Math.min(w / cols, box.h / rows) * 0.84, TEAM[who], rounds[i].won ? 0.9 : 0.24, turnOf(crowd, i, at / order.length, 0.4));
    });
  }
  return c;
}

/** All matches as one board: the seam between the two colors is the chance. */
export function board(crowd: Crowd, s: S["SimulationOut"], box: Box): Cloud {
  const c = cloud(crowd.n);
  const g = boardOf(s.matches, box.w, box.h);
  byResult(s, crowd.calm)
    .flatMap((group, result) => group.map((i) => ({ i, ...s.results[result] })))
    .forEach(({ i, us, them }, at) => {
      const [col, down] = [Math.floor(at / g.rows), at % g.rows];
      // The piles before it grew upwards, and so does the board of a calm crowd.
      const row = crowd.calm ? g.rows - 1 - down : down;
      // A win without a lost map is the stronger color.
      put(c, i, box.x + (col + 0.5) * g.pitch, box.y + (row + 0.5) * g.pitch, g.pitch * 0.86, TEAM[us > them ? 0 : 1], Math.min(us, them) ? 0.55 : 0.88, turnOf(crowd, i, Math.abs(col / g.cols - 0.5) * 2, 0.4));
    });
  return c;
}
