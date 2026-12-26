import type { S } from "../api";
import type { FormPoint, RoundPoint } from "./data";

/**
 * Where the points stand in every stage. A point is one real round of a team, or one simulated match; it keeps its
 * number from stage to stage, so the same points become the next chart. All lengths are pixels.
 */
export type Box = { x: number; y: number; w: number; h: number };
type Rgb = readonly [number, number, number];

export const US: Rgb = [0x2f / 255, 0x8b / 255, 1];
export const THEM: Rgb = [0xf2 / 255, 0x6a / 255, 0x1b / 255];
export const LIME: Rgb = [0xc8 / 255, 1, 0x2e / 255];
const TEAM = [US, THEM] as const;

/** Room for texts above and below the points of a chart, in rem. The second pair is for a phone, the third one for a low window. */
export const AREAS = {
  wall: [6, 1.75, 6.5, 1.75],
  situations: [0, 1.6, 0, 1.6],
  profile: [0, 0, 0, 0],
  players: [2.7, 1.9, 4, 1.9],
  maps: [0, 1.75, 0, 4],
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

/** Every round waits at the emblem of its team. */
export function atEmblems(n: number, rounds: RoundPoint[], tips: readonly [Tip, Tip]): Cloud {
  const c = cloud(n);
  rounds.forEach((r, i) => put(c, i, tips[r.who].x, tips[r.who].y, 2, TEAM[r.who], 0, chance(i)));
  return c;
}
export type Tip = { x: number; y: number };

/** The rounds in the core: ours in one half of the cube, theirs in the other one. */
export const inCore = (n: number, rounds: RoundPoint[]) => fillCore(cloud(n), rounds.length, 2, (i) => [TEAM[rounds[i].who], 0.36]);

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

export function wall(n: number, rounds: RoundPoint[], logs: readonly [S["RoundLog"], S["RoundLog"]], box: Box): Cloud {
  const c = cloud(n);
  const g = wallOf(logs, box.w, box.h);
  const most = Math.max(1, ...logs.map((l) => l.maps.length));
  rounds.forEach((r, i) => {
    // The newest map stands next to the seam.
    const age = logs[r.who].maps.length - 1 - r.game;
    const x = g.seam + ((age % g.perBand) + 0.5) * g.cell;
    const y = Math.floor(age / g.perBand) * (g.rows + 2) + r.round + (r.round >= HALF ? 1 : 0) + 0.5;
    put(c, i, box.x + box.w / 2 + (r.who ? x : -x), box.y + box.h - y * g.cell, Math.max(1.5, g.cell * 0.84), TEAM[r.who], r.won ? 0.9 : 0.24, 0.82 * (1 - age / most) + 0.18 * chance(i));
  });
  return c;
}

/* ───────────── 5: the rounds on their maps ───────────── */

export function mapsOf(rows: S["PrepMap"][], w: number, h: number, rem: number) {
  const col = w / Math.max(1, rows.length);
  // The shape of the map and its name stand in the middle, the figures at the ends of the piles.
  const shape = Math.min(5 * rem, col * 0.66, h * 0.18);
  const name = 1.5 * rem;
  const figure = 3.25 * rem;
  const top = (h - shape - name) / 2;
  const most = Math.max(1, ...rows.flatMap((m) => [m.us?.rounds_played ?? 0, m.them?.rounds_played ?? 0]));
  const pile = pitchFor(most, col * 0.78, top - figure - GAP, 10);
  return { col, shape, name, top, bottom: top + shape + name, ...pile, /** Height of a pile of so many rounds, with the gap below it. */ heightOf: (rounds: number) => GAP + Math.ceil(rounds / pile.across) * pile.pitch };
}
/** Between the map and its piles. */
const GAP = 7;

export function onMaps(n: number, rounds: RoundPoint[], rows: S["PrepMap"][], box: Box, rem: number): Cloud {
  const c = cloud(n);
  const g = mapsOf(rows, box.w, box.h, rem);
  const at = new Map(rows.map((m, i) => [m.map, i]));
  // The won rounds stand next to the map, so the bright part of a pile is the share that was won.
  const won = new Map<string, number>();
  const key = (r: RoundPoint) => `${r.who}${r.map}`;
  for (const r of rounds) if (r.won) won.set(key(r), (won.get(key(r)) ?? 0) + 1);
  const next = new Map<string, number>();
  rounds.forEach((r, i) => {
    const column = at.get(r.map);
    if (column === undefined) return;
    const pile = `${key(r)}${r.won}`;
    const k = next.get(pile) ?? 0;
    next.set(pile, k + 1);
    const place = r.won ? k : (won.get(key(r)) ?? 0) + k;
    const x = box.x + (column + 0.5) * g.col + ((place % g.across) - (g.across - 1) / 2) * g.pitch;
    const rise = (Math.floor(place / g.across) + 0.5) * g.pitch + GAP;
    put(c, i, x, box.y + (r.who ? g.bottom + rise : g.top - rise), Math.max(1.4, g.pitch * 0.82), TEAM[r.who], r.won ? 0.9 : 0.26, (0.75 * column) / rows.length + 0.25 * chance(i));
  });
  return c;
}

/* ───────────── 6: the rounds of a map become one spot in time ───────────── */

/** The chart shows this part: nearly every map lies in it, the others stand on its edge. */
const SHARES = [0.2, 0.8] as const;

export function formScale(forms: readonly [FormPoint[], FormPoint[]], w: number, h: number, rem: number) {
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
    y: (share: number) => h - pad.bottom - ((Math.min(SHARES[1], Math.max(SHARES[0], share)) - SHARES[0]) / (SHARES[1] - SHARES[0])) * (h - pad.top - pad.bottom),
  };
}

export function overTime(n: number, rounds: RoundPoint[], forms: readonly [FormPoint[], FormPoint[]], box: Box, rem: number): Cloud {
  const c = cloud(n);
  const s = formScale(forms, box.w, box.h, rem);
  rounds.forEach((r, i) => {
    const p = forms[r.who][r.game];
    // The maps of one match have the same time, so they stand a little apart.
    const same = r.game - forms[r.who].findIndex((x) => x.time === p.time);
    const angle = r.round * 2.399963;
    const away = Math.sqrt(r.round + 0.5) * 1.05;
    put(c, i, box.x + s.x(p.time) + same * 3 + Math.cos(angle) * away, box.y + s.y(p.share) + Math.sin(angle) * away, 1.7, TEAM[r.who], p.won ? 0.6 : 0.26, 0.8 * ((p.time - s.from) / (s.to - s.from)) + 0.2 * chance(i));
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
export function hill(n: number, s: S["SimulationOut"], box: Box): Cloud {
  const c = cloud(n);
  const g = hillOf(s.margins, box.w, box.h);
  const height = new Array<number>(FAR * 2 + 1).fill(0);
  s.margins.forEach((margin, i) => {
    const m = Math.max(-FAR, Math.min(FAR, margin));
    const k = height[m + FAR]++;
    const x = box.x + box.w / 2 - m * g.bin + ((k % g.across) - (g.across - 1) / 2) * g.pitch;
    put(c, i, x, box.y + box.h - (Math.floor(k / g.across) + 0.5) * g.pitch, Math.max(1.2, g.pitch * 0.8), TEAM[winner(s, i)], 0.88, (0.94 * i) / s.margins.length + 0.06 * chance(i));
  });
  return c;
}

export function pilesOf(s: S["SimulationOut"], w: number, h: number) {
  const col = w / s.results.length;
  return { col, ...pitchFor(Math.max(1, ...s.results.map((r) => r.matches)), col * 0.86, h, 6) };
}

/** The same matches, one pile for each result: 2–0, 2–1, 1–2 and 0–2. */
export function piles(n: number, s: S["SimulationOut"], box: Box): Cloud {
  const c = cloud(n);
  const g = pilesOf(s, box.w, box.h);
  const height = new Array<number>(s.results.length).fill(0);
  for (let i = 0; i < s.outcomes.length; i++) {
    const result = Number(s.outcomes[i]);
    const k = height[result]++;
    const x = box.x + (result + 0.5) * g.col + ((k % g.across) - (g.across - 1) / 2) * g.pitch;
    put(c, i, x, box.y + box.h - (Math.floor(k / g.across) + 0.5) * g.pitch, Math.max(1.2, g.pitch * 0.8), TEAM[winner(s, i)], 0.88, chance(i));
  }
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

/** Without a simulation each team has a board with all its rounds. The won ones start at its outer edge. */
export function boards(n: number, rounds: RoundPoint[], box: Box, rem: number): Cloud {
  const c = cloud(n);
  const w = (box.w - APART * rem) / 2;
  for (const who of [0, 1] as const) {
    const own = rounds.flatMap((r, i) => (r.who === who ? [i] : []));
    const order = [...own.filter((i) => rounds[i].won), ...own.filter((i) => !rounds[i].won)];
    const { rows, cols } = gridOf(order.length, w, box.h);
    order.forEach((i, at) => {
      const x = ((Math.floor(at / rows) + 0.5) / cols) * w;
      const y = (((at % rows) + 0.5) / rows) * box.h;
      put(c, i, box.x + (who ? box.w - x : x), box.y + y, Math.min(w / cols, box.h / rows) * 0.84, TEAM[who], rounds[i].won ? 0.9 : 0.24, (0.6 * at) / order.length + 0.4 * chance(i));
    });
  }
  return c;
}

/** All matches as one board: the seam between the two colors is the chance. */
export function board(n: number, s: S["SimulationOut"], box: Box): Cloud {
  const c = cloud(n);
  const g = boardOf(s.matches, box.w, box.h);
  const start = s.results.map((_, k) => s.results.slice(0, k).reduce((sum, r) => sum + r.matches, 0));
  for (let i = 0; i < s.outcomes.length; i++) {
    const result = Number(s.outcomes[i]);
    const at = start[result]++;
    const { us, them } = s.results[result];
    const col = Math.floor(at / g.rows);
    // A win without a lost map is the stronger color.
    put(c, i, box.x + (col + 0.5) * g.pitch, box.y + ((at % g.rows) + 0.5) * g.pitch, g.pitch * 0.86, TEAM[us > them ? 0 : 1], Math.min(us, them) ? 0.55 : 0.88, 0.6 * Math.abs(col / g.cols - 0.5) * 2 + 0.4 * chance(i));
  }
  return c;
}
