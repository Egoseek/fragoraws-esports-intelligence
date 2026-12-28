import { chance, cloud, LIME, type Cloud } from "./layouts";
import { between, clamp, LIGHT, mix, smooth, wayOf, WHITE, type Hands, type Light, type Lines, type Look, type Move, type Place, type Scan } from "./look";
import { PACE } from "./script";

/**
 * The look for the fixed rules, without AI and without the robot: a ribbon of thin glowing lines runs from the emblems
 * through a ring between them. The points of a chart appear in their places, one after another, and go out there.
 */

/** Quick at first, then ever slower. */
const settle = (p: number) => 1 - (1 - clamp(p)) ** 3;

/* ───────────── the points ───────────── */

/** Points with less light than this are not there. */
const SEEN = 0.002;

/**
 * A point that is in both clouds goes from one place to the other. A new one appears a little above its place, and one
 * that is not in the next cloud goes out where it is. There are no hands here, so points in hands have no light.
 */
function prepare(from: Cloud, to: Cloud, rise: number): [Cloud, Cloud] {
  const { n } = to;
  const [start, end] = [cloud(n), cloud(n)];
  const lightOf = (c: Cloud, i: number) => (c.place[i * 4 + 3] ? 0 : c.look[i * 4 + 3]);
  for (let i = 0; i < n; i++) {
    const [before, after] = [lightOf(from, i), lightOf(to, i)];
    const [a, b] = [before < SEEN ? to : from, after < SEEN ? from : to];
    const k = i * 4;
    start.place.set([a.place[k], a.place[k + 1] - (before < SEEN ? rise : 0), 0, 0], k);
    end.place.set([b.place[k], b.place[k + 1], 0, 0], k);
    start.look.set([a.look[k], a.look[k + 1], a.look[k + 2], before], k);
    end.look.set([b.look[k], b.look[k + 1], b.look[k + 2], after], k);
    [start.size[i], end.size[i], end.delay[i]] = [a.size[i], b.size[i], to.delay[i]];
  }
  return [start, end];
}

function pointAt(m: Move, i: number, _: Hands, out: number[]) {
  const k = i * 4;
  const { from, to } = m;
  const p = wayOf(m, i);
  const soft = smooth(p);
  const [before, after] = [from.look[k + 3], to.look[k + 3]];
  const [comes, goes] = [before < SEEN, after < SEEN];
  const e = comes ? settle(p) : soft;
  out[0] = mix(from.place[k], to.place[k], e);
  out[1] = mix(from.place[k + 1], to.place[k + 1], e);
  // The letters of a report have the color of the light at first.
  const fresh = comes && m.driven ? 1 - soft : 0;
  for (let c = 0; c < 3; c++) out[2 + c] = mix(mix(from.look[k + c], to.look[k + c], soft), LIME[c], fresh);
  // On the way to another place, a point has less light.
  out[5] = (comes ? after * clamp(p * 1.6) : goes ? before * (1 - p) ** 2 : mix(before, after, p) * (1 - 0.5 * Math.sin(Math.PI * p))) * (1 + fresh);
  out[6] = mix(from.size[i], to.size[i], p);
}

const POINTS = `
void main() {
  float p = way();
  float soft = p * p * (3. - 2. * p);
  bool comes = aLookFrom.a < ${SEEN}, goes = aLookTo.a < ${SEEN};
  vec2 at = mix(aFrom.xy, aTo.xy, comes ? 1. - pow(1. - p, 3.) : soft);
  float fresh = comes ? uMove.w * (1. - soft) : 0.;
  vec3 color = mix(mix(aLookFrom.rgb, aLookTo.rgb, soft), ${LIGHT}, fresh);
  float strength = (comes ? aLookTo.a * min(1., p * 1.6) : goes ? aLookFrom.a * (1. - p) * (1. - p) : mix(aLookFrom.a, aLookTo.a, p) * (1. - .5 * sin(3.14159 * p))) * (1. + fresh);
  // In a chart the points keep the color of their team, so they glow only a little.
  float glow = .22 + .4 * fresh;
  if (isRead(at)) {
    float away = ahead(at);
    float unread = uScan.w * smoothstep(-10., 10., away) * step(.01, aLookTo.a);
    color = mix(color, GRAY, unread);
    strength = mix(strength, min(strength, .3), unread);
    float flash = exp(-abs(away) / 12.) * p * step(.01, strength);
    color = mix(color, ${LIGHT}, flash * .5);
    strength = mix(strength, 1., flash * .5);
    glow = max(glow, flash * .4);
  }
  show(at, mix(aSizeFrom, aSizeTo, p), color, strength, glow);
}`;

/* ───────────── the lines ───────────── */

/** A soft light: 1 in its middle, and nothing three times `wide` away from it. */
const spot = (away: number, wide: number) => Math.exp(-((away / wide) ** 2) / 2);

type Ring = NonNullable<Place["ring"]>;

/** So many lines make the ribbon. Their waves are a little apart, so together they look like a turning band. */
const THREADS = 7;
const TWIST = 2;
/** The ribbon is so high where it passes the ring, in pixels. */
const WAIST = 2;

/** At the start, everything is drawn once, in milliseconds of the first stage: the lines run to the ring, the ring closes, the way out follows. */
const DRAWN = { lines: [0, 1100], ring: [350, 1200], wave: [800, 800], out: [1300, 1100] } as const;
const drawn = (part: keyof typeof DRAWN, age: number) => settle((age - DRAWN[part][0]) / DRAWN[part][1]);

/** The lines from the emblems to the ring, or out of it, and their slow wave inside. `flow` moves them, `age` is how long they are there. */
function drawRibbon(l: Lines, { tips, tip: half, ends }: Place, ring: Ring, light: Light, flow: number, age: number) {
  const { r } = ring;
  // Two teams: their waves meet in the ring. Otherwise one wave goes through it.
  const meet = !ends.some((e) => e.takes);
  for (let i = 0; i < THREADS; i++) {
    const v = i / (THREADS - 1) - 0.5;
    /** The lines in the middle of the band are the brightest. */
    const near = 1 - 1.25 * Math.abs(v);

    tips.forEach((tip, side) => {
      const { color, takes } = ends[side];
      const dir = side ? -1 : 1;
      const [from, to] = [tip.x + dir * 5, ring.x - dir * r];
      const long = (to - from) * dir;
      if (long < 12) return;
      const power = clamp((takes ? light.out : light.flow) * 1.65);
      const swing = Math.min(half * 0.36, long * 0.09);
      const wide = Math.min(64, long * 0.24);
      // One light runs along each line. It starts and ends outside, so that it never appears at once.
      const edge = (3 * wide) / long;
      const id = side * 20 + i;
      const part = (flow * (0.2 + 0.07 * chance(id)) + chance(id + 40)) % 1;
      const head = mix(-edge, 1 + edge, takes ? 1 - part : part);
      const reach = drawn(takes ? "out" : "lines", age);
      l.curve(
        Math.min(56, Math.max(14, Math.round(long / 12))),
        1,
        (t) => between(color, LIME, t * t * 0.85),
        (t) => {
          const wave = Math.sin(t * 5.4 + (takes ? 1 : -1) * flow * 1.5 + v * TWIST + side * 1.9);
          const seen = clamp((reach * 1.12 - (takes ? 1 - t : t)) * 8) * clamp((t * long) / 26);
          return [mix(from, to, t), mix(tip.y, ring.y, smooth(t)) + v * WAIST * smooth(t) + swing * Math.sin(Math.PI * t) ** 2 * wave, seen * ((0.09 + 0.09 * power) * (0.45 + near) + power * 0.85 * (0.45 + 0.55 * near) * spot((t - head) * long, wide))];
        },
      );
    });

    const high = r * (0.06 + 0.42 * light.work);
    const seen = drawn("wave", age);
    l.curve(
      Math.min(48, Math.max(20, Math.round(r / 2))),
      1.15,
      (t) => (meet ? between(LIME, ends[t < 0.5 ? 0 : 1].color, (2 * t - 1) ** 2 * 0.5) : LIME),
      (t) => {
        const u = 2 * t - 1;
        const phase = u * 2.5 + v * TWIST;
        const wave = meet ? 0.95 * Math.sin(phase - flow * 1.9) + 0.5 * Math.sin(phase * 0.8 + flow * 1.5 + 1) : Math.sin(phase - flow * 1.9) + 0.22 * Math.sin(u * 5 - flow * 2.7 + v * 3);
        return [ring.x + u * r, ring.y + v * WAIST + high * (1 - u * u) ** 1.6 * wave, seen * (0.14 + 0.5 * light.work) * (0.28 + 0.72 * near)];
      },
    );
  }
}

/** What is left of the ring of the last stage: the part that was lit, and how long ago. */
type Echo = { part: number; age: number };
const ECHO = 1100;

/** A thin ring: it closes once in every stage, so it shows how far the stage is. */
function drawRing(l: Lines, { x, y, r }: Ring, lit: number, age: number, echo: Echo) {
  const parts = Math.max(48, Math.round(r * 1.3));
  const arc = (radius: number, from: number, to: number, width: number, color: readonly number[], strength: (t: number) => number) => {
    if (to - from <= 0) return;
    const angle = (t: number) => (mix(from, to, t) - 0.25) * Math.PI * 2;
    l.curve(Math.max(1, Math.ceil(parts * (to - from))), width, () => color, (t) => [x + Math.cos(angle(t)) * radius, y + Math.sin(angle(t)) * radius, strength(t)]);
  };
  const there = drawn("ring", age);
  arc(r, 0, there, 1, WHITE, () => 0.15);
  // The newest part is the brightest. When the ring is closed, all of it is.
  const whole = clamp((lit - 0.94) / 0.06);
  arc(r, 0, lit, 1.5, LIME, (t) => there * mix(0.28 + 0.62 * t * t, 0.9, whole));
  if (lit > 0 && whole < 1) {
    const tip = 7 / (2 * Math.PI * r);
    arc(r, Math.max(0, lit - tip), lit, 2.4, [0.95, 1, 0.8], (t) => t * (1 - whole) * there);
  }
  if (echo.age < ECHO) {
    const p = echo.age / ECHO;
    arc(r * (1 + 0.16 * settle(p)), 0, echo.part, 1.2, LIME, () => 0.75 * (1 - p) ** 2);
  }
}

/** A light that falls from the ring to the chart, on a line that is only there for it. */
function drawDrop(l: Lines, { chart }: Place, ring: Ring, at: number) {
  const [from, to] = [ring.y + ring.r, chart.y];
  if (to - from < 8) return;
  const wide = (to - from) * 0.16;
  const head = mix(from - wide * 2, to + wide * 2, at);
  const there = Math.sin(Math.PI * at);
  l.curve(24, 1.2, (t) => between(LIME, WHITE, t * 0.4), (t) => [ring.x, mix(from, to, t), there * (1 - t ** 4) * (0.1 + 0.8 * spot(mix(from, to, t) - head, wide))]);
}

/** The light behind the line that reads a chart is so long, in pixels. */
const TRAIL = 84;

/** The line that reads the chart: thin, soft at its ends, with a little light behind it. */
function drawScan(l: Lines, { way, at, box: c }: Scan) {
  if (at <= 0 || at >= 1) return;
  // It comes and goes softly.
  const strength = smooth(clamp(at * 9)) * smooth(clamp((1 - at) * 9));
  if (way === "round") {
    const [x, y, radius] = [c.x + c.w / 2, c.y + c.h / 2, Math.min(c.w, c.h) / 2];
    const LINES = 30;
    for (let k = 0; k <= LINES; k++) {
      const angle = at * Math.PI * 2 - Math.PI / 2 - k * 0.016;
      const s = strength * (k ? 0.05 * (1 - k / LINES) ** 2 : 0.8);
      l.add(x, y, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, k ? 4 : 1.4, LIME, s * 0.1, s);
    }
    return;
  }
  const across = way === "down";
  const [a, b] = across ? [c.x, c.x + c.w] : [c.y, c.y + c.h];
  const add = (p0: number, q0: number, p1: number, q1: number, width: number, s0: number, s1: number) => (across ? l.add(p0, q0, p1, q1, width, LIME, s0, s1) : l.add(q0, p0, q1, p1, width, LIME, s0, s1));
  const line = (v: number, back: number) => {
    const ENDS = [0, 0.12, 0.88, 1].map((t) => mix(a, b, t));
    for (let k = 0; k < 3; k++) add(ENDS[k], v, ENDS[k + 1], v, 1.4, k ? 0.8 * strength : 0, k < 2 ? 0.8 * strength : 0);
    // The light behind it: one wide line.
    const middle = (a + b) / 2;
    if (across) l.add(middle, v + back * TRAIL, middle, v, b - a, LIME, 0, 0.055 * strength);
    else l.add(v + back * TRAIL, middle, v, middle, b - a, LIME, 0, 0.055 * strength);
  };
  if (way === "down") line(c.y + at * c.h, -1);
  else if (way === "right") line(c.x + at * c.w, -1);
  else {
    line(c.x + (at * c.w) / 2, -1);
    line(c.x + c.w - (at * c.w) / 2, 1);
  }
}

export const CALM: Look = {
  points: POINTS,
  pointAt,
  unread: (strength) => Math.min(strength, 0.3),
  flies: false,
  prepare,
  ease: 420,
  glow: [0.5, 0.55],
  halo: "exp(-d * .9)",
  start() {
    let [flow, age, lit] = [0, 0, 0];
    const echo: Echo = { part: 0, age: ECHO };
    return (l, { place, light, dt, still }) => {
      if (!place.ring) return 0;
      if (still) [age, echo.age] = [Infinity, ECHO];
      else {
        age += dt * PACE;
        echo.age += dt * PACE;
        flow += (dt / 1000) * (0.55 + light.work * 0.6);
        // The stage is over, or the reader went to another one: the ring goes out while the next one begins.
        if (light.ring >= 1 ? lit < 1 : light.ring < lit - 0.02) Object.assign(echo, { part: lit < 1 && light.ring >= 1 ? 1 : lit, age: 0 });
      }
      lit = light.ring;
      drawRibbon(l, place, place.ring, light, flow, age);
      drawRing(l, place.ring, lit, age, echo);
      if (light.drop !== undefined && !still) drawDrop(l, place, place.ring, light.drop);
      if (light.scan) drawScan(l, light.scan);
      return drawn("ring", age) * (0.02 + 0.05 * light.work);
    };
  },
};
