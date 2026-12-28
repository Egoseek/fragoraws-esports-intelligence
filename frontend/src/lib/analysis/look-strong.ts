import { FILM, STREAM, WRITTEN, type Held } from "../robot/film";
import { chance, LIME } from "./layouts";
import { between, clamp, LIGHT, mix, onScreen, smooth, wayOf, WHITE, type Hands, type Light, type Lines, type Look, type Move, type Place, type Scan } from "./look";

/**
 * The look for the AI and for the match analysis: the points become hot and fly from the emblems into the hands of the
 * robot, and from there into the chart.
 */

/* ───────────── the points ───────────── */

/** Where a point is held, or where it stands. */
function spotOf(place: Float32Array, k: number, { at, grip }: Hands, out: number[]) {
  if (place[k + 3] === 1) {
    const hand = at[place[k + 2] > 0.5 ? 1 : 0];
    [out[0], out[1]] = [hand.x + place[k] * grip, hand.y + place[k + 1] * grip];
  } else [out[0], out[1]] = [place[k], place[k + 1]];
}

function pointAt(m: Move, i: number, hands: Hands, out: number[]) {
  const k = i * 4;
  const { from, to } = m;
  const p = wayOf(m, i);
  const [a, b] = [SPOT_A, SPOT_B];
  spotOf(from.place, k, hands, a);
  spotOf(to.place, k, hands, b);
  const held = [from.place[k + 3] === 1, to.place[k + 3] === 1];
  const luck = chance(i);
  let e = smooth(p);
  let cx: number;
  let cy: number;
  if (m.via) {
    // First into the hand of its side, then on to the new place.
    const hand = hands.at[from.place[k + 2] > 0.5 ? 1 : 0];
    const [x, y] = [hand.x + (luck - 0.5) * hands.grip, hand.y + (chance(i + 0.5) - 0.5) * hands.grip];
    if (p < 0.5) {
      [b[0], b[1]] = [x, y];
      e = p * 2 * (p * 2);
      cx = mix(a[0], b[0], 0.55);
      cy = a[1] + (luck - 0.5) * hands.grip * 2.4;
    } else {
      [a[0], a[1]] = [x, y];
      e = 1 - (2 - p * 2) ** 2;
      cx = mix(a[0], b[0], 0.85);
      cy = mix(a[1], b[1], 0.15);
    }
  } else if (held[0] !== held[1]) {
    // Out of the hand: to the side first, then down. Into the hand: the same way back.
    const [c, o] = held[0] ? [a, b] : [b, a];
    cx = mix(c[0], o[0], 0.85);
    cy = mix(c[1], o[1], 0.15);
  } else {
    const bend = held[0] ? 0 : (luck - 0.5) * 0.5;
    cx = (a[0] + b[0]) / 2 - (b[1] - a[1]) * bend;
    cy = (a[1] + b[1]) / 2 + (b[0] - a[0]) * bend;
  }
  out[0] = mix(mix(a[0], cx, e), mix(cx, b[0], e), e);
  out[1] = mix(mix(a[1], cy, e), mix(cy, b[1], e), e);
  const heat = Math.sin(Math.PI * p);
  const [sa, sb] = [from.look[k + 3], to.look[k + 3]];
  for (let c = 0; c < 3; c++) out[2 + c] = mix(mix(from.look[k + c], to.look[k + c], smooth(p)), LIME[c], heat * 0.6);
  // Points that appear are visible soon, and points that vanish stay visible for long.
  out[5] = mix(sa, sb, sa < sb ? clamp(p * 3) : p * p) * (1 + heat * 0.5);
  out[6] = mix(from.size[i], to.size[i], p) * (1 - heat * 0.2);
}
const SPOT_A = [0, 0];
const SPOT_B = [0, 0];

const POINTS = `
void main() {
  float p = way();
  bool fromHand = aFrom.w > .5, toHand = aTo.w > .5;
  vec2 a = fromHand ? hand(aFrom.z) + aFrom.xy * uGrip : aFrom.xy;
  vec2 b = toHand ? hand(aTo.z) + aTo.xy * uGrip : aTo.xy;
  float soft = p * p * (3. - 2. * p);
  float e = soft;
  vec2 c;
  if (uMove.z > .5) {
    vec2 held = hand(aFrom.z) + (aLuck - .5) * uGrip;
    if (p < .5) {
      b = held;
      e = p * 2. * (p * 2.);
      c = vec2(mix(a.x, b.x, .55), a.y + (aLuck.x - .5) * uGrip * 2.4);
    } else {
      a = held;
      e = 1. - (2. - p * 2.) * (2. - p * 2.);
      c = vec2(mix(a.x, b.x, .85), mix(a.y, b.y, .15));
    }
  } else if (fromHand != toHand) {
    vec2 inner = fromHand ? a : b, outer = fromHand ? b : a;
    c = vec2(mix(inner.x, outer.x, .85), mix(inner.y, outer.y, .15));
  } else {
    float bend = fromHand ? 0. : (aLuck.x - .5) * .5;
    c = (a + b) * .5 + vec2(a.y - b.y, b.x - a.x) * bend;
  }
  vec2 at = mix(mix(a, c, e), mix(c, b, e), e);

  float heat = sin(3.14159 * p);
  vec3 color = mix(mix(aLookFrom.rgb, aLookTo.rgb, soft), ${LIGHT}, heat * .6);
  float strength = mix(aLookFrom.a, aLookTo.a, aLookFrom.a < aLookTo.a ? min(1., p * 3.) : p * p) * (1. + heat * .5);
  // Points on their way glow. In a chart they keep the color of their team.
  float glow = mix(.3, 1., heat);
  if (isRead(at)) {
    float away = ahead(at);
    float unread = uScan.w * step(0., away) * p * step(.01, aLookTo.a);
    color = mix(color, GRAY, unread);
    strength = mix(strength, .34, unread);
    float flash = exp(-abs(away) / 9.) * p * step(.01, strength);
    color = mix(color, ${LIGHT}, flash * .8);
    strength = mix(strength, 1.7, flash * .8);
    glow = max(glow, flash);
  }
  show(at, mix(aSizeFrom, aSizeTo, p) * (1. - heat * .2), color, strength, glow);
}`;

/* ───────────── from the emblems into the film ───────────── */

/** So many thin lines run on each side, as in the film. */
const THREADS = 24;
/** The lights on them: a bright head and a tail, in pixels of the film. */
const TAIL = 46;

/**
 * The streams of data in the film begin at its sides, where it still has the color of the page. These lines continue them
 * outwards to the emblems, and they fade out as the ones of the film appear. An emblem that takes the light gets it from
 * the robot, in the other direction.
 */
function drawStreams(l: Lines, { film, tips, tip: half, ends }: Place, { streams }: Held, { out }: Light, flow: number) {
  if (!film) return;
  tips.forEach((tip, side) => {
    const { color, takes } = ends[side];
    const [power, into] = takes ? [out, WRITTEN] : [streams[side], STREAM];
    const dir = side ? -1 : 1;
    const inFilm = (x: number) => film.x + (side ? FILM.w - x : x) * film.scale;
    const [start, end] = [tip.x + dir * 2, inFilm(into.to)];
    const long = (end - start) * dir;
    // On a phone the emblems stand above the robot.
    if (power < 0.02 || long < 12 || tip.y < film.y || tip.y > film.y + FILM.h * film.scale) return;
    const fades = clamp((inFilm(into.from) - start) / (end - start));
    const middle = film.y + STREAM.y * film.scale;
    const tail = Math.min(0.5, (TAIL * Math.max(0.6, film.scale)) / long);
    for (let i = 0; i < THREADS; i++) {
      const id = side * 50 + i;
      const v = ((i + 0.5) / THREADS - 0.5) * 2;
      // They leave the emblem along its tip, and in the film they are a narrow band in another order.
      const [first, last] = [v * half * 0.92, (chance(id + 7) - 0.5) * 2 * STREAM.wide * 0.8 * film.scale];
      const bend = (chance(id + 30) - 0.5) * half * 0.5;
      const back = Math.abs(v) * half * 0.5;
      const part = (flow * (0.32 + 0.2 * chance(id + 60)) + chance(id + 90)) % 1.35;
      const head = takes ? 1 - part : part;
      l.curve(
        Math.min(30, Math.max(10, Math.round(long / 12))),
        1,
        () => color,
        (t) => {
          const wave = Math.sin(t * 5 - flow * 0.9 + i) * 3 * film.scale;
          const seen = clamp((t * long) / 18) * (1 - smooth(clamp((t - fades) / (1 - fades))));
          // The tail follows the head.
          const behind = takes ? t - head : head - t;
          const lit = behind < -0.012 || behind > tail ? 0 : behind < 0 ? 1 : (1 - behind / tail) ** 2;
          return [mix(start - dir * back * (1 - t), end, t), mix(tip.y + first, middle + last, smooth(t)) + bend * Math.sin(Math.PI * t) + wave * t, seen * power * (0.16 + 0.12 * chance(id) + 0.75 * lit)];
        },
      );
    }
  });
}

/** At its end, the robot sends the comparison down: one light falls to the chart. */
function drawSent(l: Lines, { film, chart }: Place, sent: number) {
  if (!film) return;
  const from = onScreen(film, [FILM.w / 2, 500]);
  const to = chart.y + 4;
  const wide = Math.max(12, (to - from.y) * 0.2);
  const head = mix(from.y - wide, to + wide * 2, sent);
  const there = Math.sin(Math.PI * sent);
  l.curve(20, 2, (t) => between(LIME, WHITE, t * 0.4), (t) => [from.x, mix(from.y, to, t), there * Math.exp(-(((mix(from.y, to, t) - head) / wide) ** 2) / 2)]);
}

/* ───────────── from the hands into the chart ───────────── */

const STREAKS = 40;

/** The charts without points get their data as streaks of light out of both hands. */
function drawRain(l: Lines, { chart }: Place, { at: hands, grip }: Hands, rain: number, flow: number) {
  if (rain <= 0) return;
  for (let i = 0; i < STREAKS; i++) {
    const s = (flow * (0.7 + 0.5 * chance(i)) + chance(i + 30)) % 1.25;
    const to = [chart.x + chart.w * ((i + 0.5) / STREAKS), chart.y + 6];
    const hand = hands[i < STREAKS / 2 ? 0 : 1];
    const start = [hand.x + (chance(i + 60) - 0.5) * grip, hand.y + grip * 0.6];
    const bend = [mix(start[0], to[0], 0.8), mix(start[1], to[1], 0.25)];
    const at = (t: number) => between(between(start, bend, t), between(bend, to, t), t);
    for (let k = 0; k < 4; k++) {
      const [s0, s1] = [s - 0.16 * (1 - k / 4), s - 0.16 * (1 - (k + 1) / 4)];
      if (s0 < 0 || s1 > 1) continue;
      const [a, b] = [at(s0), at(s1)];
      l.add(a[0], a[1], b[0], b[1], 1.6, LIME, rain * 0.22 * (k + 1) * (1 - s1 * 0.6));
    }
  }
}

/** The line that reads the chart, with a trail of light behind it. */
function drawScan(l: Lines, { way, at, box: c }: Scan) {
  if (at <= 0 || at >= 1) return;
  const TRAIL = 16;
  // It comes and goes softly.
  const strength = clamp(at * 12) * clamp((1 - at) * 12);
  if (way === "round") {
    const [x, y, radius] = [c.x + c.w / 2, c.y + c.h / 2, Math.min(c.w, c.h) / 2];
    for (let k = 0; k <= TRAIL * 2; k++) {
      const angle = at * Math.PI * 2 - Math.PI / 2 - k * 0.014;
      const s = strength * (k ? 0.09 * (1 - k / (TRAIL * 2)) : 0.95);
      l.add(x, y, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, k ? 3 : 2, LIME, s * 0.15, s);
    }
    return;
  }
  const line = (v: number, back: number) => {
    for (let k = 0; k <= TRAIL; k++) {
      const s = strength * (k ? 0.13 * (1 - k / TRAIL) ** 2 : 0.95);
      const p = v + back * (k * 3 + 0.5);
      if (way === "down") l.add(c.x, p, c.x + c.w, p, k ? 3 : 2, LIME, s);
      else l.add(p, c.y, p, c.y + c.h, k ? 3 : 2, LIME, s);
    }
  };
  if (way === "down") line(c.y + at * c.h, -1);
  else if (way === "right") line(c.x + at * c.w, -1);
  else {
    line(c.x + (at * c.w) / 2, -1);
    line(c.x + c.w - (at * c.w) / 2, 1);
  }
}

export const STRONG: Look = {
  points: POINTS,
  pointAt,
  unread: () => 0.34,
  flies: true,
  ease: 260,
  glow: [0.55, 0.8],
  start() {
    let flow = 0;
    return (l, { place, hands, light, held, dt }) => {
      flow += dt / 1000;
      drawStreams(l, place, held, light, flow);
      drawRain(l, place, hands, light.rain, flow);
      if (light.scan) drawScan(l, light.scan);
      if (held.sent !== undefined) drawSent(l, place, held.sent);
      return 0;
    };
  },
};
