import { cloud, LIME, type Cloud } from "./layouts";
import { between, clamp, LIGHT, mix, smooth, wayOf, WHITE, type Hands, type Lines, type Look, type Move, type Place, type Scan } from "./look";

/**
 * The look for the fixed rules, without AI: the points of a chart appear in their places, one after another, and go out
 * there. Now and then one light falls from the hands of the robot into the chart.
 */

/** Quick at first, then ever slower. */
const settle = (p: number) => 1 - (1 - clamp(p)) ** 3;

/* ───────────── the points ───────────── */

/** Points with less light than this are not there. */
const SEEN = 0.002;

/**
 * A point that is in both clouds goes from one place to the other. A new one appears a little above its place, and one
 * that is not in the next cloud goes out where it is. Points in the hands of the robot have no light.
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

/** A light that falls from each hand to the chart, on a line that is only there for it. */
function drawDrop(l: Lines, { chart }: Place, { at: hands, grip }: Hands, at: number) {
  // When both hands are at the same place, it is one light.
  const both = Math.abs(hands[0].x - hands[1].x) > grip;
  for (const hand of both ? hands : hands.slice(0, 1)) {
    const [from, to] = [hand.y + grip, chart.y];
    if (to - from < 8) continue;
    const wide = (to - from) * 0.16;
    const head = mix(from - wide * 2, to + wide * 2, at);
    const there = Math.sin(Math.PI * at);
    l.curve(24, 1.2, (t) => between(LIME, WHITE, t * 0.4), (t) => [hand.x, mix(from, to, t), there * (1 - t ** 4) * (0.1 + 0.8 * spot(mix(from, to, t) - head, wide))]);
  }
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
  speed: 0.7,
  lines(l, place, hands, light) {
    if (light.drop !== undefined) drawDrop(l, place, hands, light.drop);
    if (light.scan) drawScan(l, light.scan);
  },
};
