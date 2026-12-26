import { chance, LIME } from "./layouts";
import { between, clamp, LIGHT, mix, smooth, wayOf, WHITE, type Light, type Lines, type Look, type Move, type Place, type Scan } from "./look";

/**
 * The look for the AI: streams of data run from the emblems into a turning cube with a ring around it, and the points
 * become hot and fly from one chart to the next.
 */

/** The cube is seen from above, so that three sides are visible. */
const TILT = 0.6155;

/** A place in the cube as pixels, and how near it is (-1 to 1). The same as `cube` in the shader. */
function cubeAt(place: Place, turn: number, x: number, y: number, z: number, out: number[]) {
  const x1 = Math.cos(turn) * x + Math.sin(turn) * z;
  const z1 = Math.cos(turn) * z - Math.sin(turn) * x;
  const y2 = Math.cos(TILT) * y - Math.sin(TILT) * z1;
  const z2 = Math.sin(TILT) * y + Math.cos(TILT) * z1;
  const near = place.core.r / (1 - 0.16 * z2);
  out[0] = place.core.x + x1 * near;
  out[1] = place.core.y + y2 * near;
  out[2] = z2 / 1.74;
}

/* ───────────── the points ───────────── */

function pointAt(m: Move, i: number, place: Place, turn: number, out: number[]) {
  const k = i * 4;
  const { from, to } = m;
  const p = wayOf(m, i);
  const a = SPOT_A;
  const b = SPOT_B;
  const inside = [from.place[k + 3] === 1, to.place[k + 3] === 1];
  if (inside[0]) cubeAt(place, turn, from.place[k], from.place[k + 1], from.place[k + 2], a);
  else [a[0], a[1], a[2]] = [from.place[k], from.place[k + 1], 1];
  if (inside[1]) cubeAt(place, turn, to.place[k], to.place[k + 1], to.place[k + 2], b);
  else [b[0], b[1], b[2]] = [to.place[k], to.place[k + 1], 1];
  const luck = chance(i);
  let e = smooth(p);
  let cx: number;
  let cy: number;
  if (m.via) {
    // First to the core, then on to the new place.
    const { x, y, r } = place.core;
    if (p < 0.5) {
      [b[0], b[1]] = [x + (luck - 0.5) * r, y + (chance(i + 0.5) - 0.5) * r];
      e = p * 2 * (p * 2);
      cx = mix(a[0], b[0], 0.55);
      cy = a[1] + (luck - 0.5) * r * 2.4;
    } else {
      [a[0], a[1]] = [x + (luck - 0.5) * r, y + (chance(i + 0.5) - 0.5) * r];
      e = 1 - (2 - p * 2) ** 2;
      cx = mix(a[0], b[0], 0.85);
      cy = mix(a[1], b[1], 0.15);
    }
  } else if (inside[0] !== inside[1]) {
    // Out of the core: to the side first, then down. Into the core: the same way back.
    const [c, o] = inside[0] ? [a, b] : [b, a];
    cx = mix(c[0], o[0], 0.85);
    cy = mix(c[1], o[1], 0.15);
  } else {
    const bend = inside[0] ? 0 : (luck - 0.5) * 0.5;
    cx = (a[0] + b[0]) / 2 - (b[1] - a[1]) * bend;
    cy = (a[1] + b[1]) / 2 + (b[0] - a[0]) * bend;
  }
  out[0] = mix(mix(a[0], cx, e), mix(cx, b[0], e), e);
  out[1] = mix(mix(a[1], cy, e), mix(cy, b[1], e), e);
  const heat = Math.sin(Math.PI * p);
  const [sa, sb] = [from.look[k + 3], to.look[k + 3]];
  for (let c = 0; c < 3; c++) out[2 + c] = mix(mix(from.look[k + c], to.look[k + c], smooth(p)), LIME[c], heat * 0.6);
  // Points that appear are visible soon, and points that vanish stay visible for long.
  out[5] = mix(sa, sb, sa < sb ? clamp(p * 3) : p * p) * mix(0.55 + 0.45 * a[2], 0.55 + 0.45 * b[2], p) * (1 + heat * 0.5);
  out[6] = mix(from.size[i], to.size[i], p) * (1 - heat * 0.2);
}
const SPOT_A = [0, 0, 0];
const SPOT_B = [0, 0, 0];

const POINTS = `
vec3 cube(vec3 p) {
  float c = cos(uTurn), s = sin(uTurn), ct = cos(${TILT}), st = sin(${TILT});
  p = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
  p = vec3(p.x, ct * p.y - st * p.z, st * p.y + ct * p.z);
  return vec3(uCore.xy + p.xy * uCore.z / (1. - .16 * p.z), p.z / 1.74);
}

void main() {
  float p = way();
  bool fromCore = aFrom.w > .5, toCore = aTo.w > .5;
  vec3 a = fromCore ? cube(aFrom.xyz) : vec3(aFrom.xy, 1.);
  vec3 b = toCore ? cube(aTo.xyz) : vec3(aTo.xy, 1.);
  float near = mix(.55 + .45 * a.z, .55 + .45 * b.z, p);
  float soft = p * p * (3. - 2. * p);
  float e = soft;
  vec2 c;
  if (uMove.z > .5) {
    vec2 core = uCore.xy + (aLuck - .5) * uCore.z;
    if (p < .5) {
      b.xy = core;
      e = p * 2. * (p * 2.);
      c = vec2(mix(a.x, b.x, .55), a.y + (aLuck.x - .5) * uCore.z * 2.4);
    } else {
      a.xy = core;
      e = 1. - (2. - p * 2.) * (2. - p * 2.);
      c = vec2(mix(a.x, b.x, .85), mix(a.y, b.y, .15));
    }
  } else if (fromCore != toCore) {
    vec2 inner = fromCore ? a.xy : b.xy, outer = fromCore ? b.xy : a.xy;
    c = vec2(mix(inner.x, outer.x, .85), mix(inner.y, outer.y, .15));
  } else {
    float bend = fromCore ? 0. : (aLuck.x - .5) * .5;
    c = (a.xy + b.xy) * .5 + vec2(a.y - b.y, b.x - a.x) * bend;
  }
  vec2 at = mix(mix(a.xy, c, e), mix(c, b.xy, e), e);

  float heat = sin(3.14159 * p);
  vec3 color = mix(mix(aLookFrom.rgb, aLookTo.rgb, soft), ${LIGHT}, heat * .6);
  float strength = mix(aLookFrom.a, aLookTo.a, aLookFrom.a < aLookTo.a ? min(1., p * 3.) : p * p) * near * (1. + heat * .5);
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

/* ───────────── the lines ───────────── */

const LANES = 9;
const TICKS = 72;
const CORNERS = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z])));
/** The twelve edges of a cube: two corners that differ in one direction. */
const EDGES = CORNERS.flatMap((a, i) => CORNERS.slice(i + 1).flatMap((b) => (a.filter((v, d) => v !== b[d]).length === 1 ? [[a, b]] : [])));

/** The first few streaks of the streams into the report are already on their way. */
const AHEAD = 0.3;

/** Data from the emblems, or for one that takes: each lane is a thin wire, with streaks on it. */
function drawStreams(l: Lines, { core, tips, tip: half, ends }: Place, light: Light, flow: number) {
  const { r } = core;
  tips.forEach((tip, side) => {
    const { color: team, takes } = ends[side];
    const power = takes ? light.out : light.flow;
    const dir = side ? -1 : 1;
    const end = core.x - dir * r * 1.7;
    for (let lane = 0; lane < LANES; lane++) {
      const v = lane / (LANES - 1) - 0.5;
      const x = (s: number) => mix(tip.x + dir * (0.12 - Math.abs(v) * 1.12) * half, end, s);
      const y = (s: number) => mix(tip.y + v * 1.96 * half, core.y + v * r * 1.1, smooth(s));
      const PARTS = 18;
      for (let k = 0; k < PARTS; k++) l.add(x(k / PARTS), y(k / PARTS), x((k + 1) / PARTS), y((k + 1) / PARTS), 1, between(team, LIME, (k / PARTS) ** 2 * 0.7), 0.1 + 0.08 * power);
      for (let streak = 0; streak < 3; streak++) {
        const id = side * 100 + lane * 7 + streak;
        const s = (flow * (0.3 + 0.22 * chance(id)) + chance(id + 50) + (takes ? AHEAD : 0)) % 1.2;
        const length = 0.07 + 0.1 * chance(id + 90);
        for (let k = 0; k < 4; k++) {
          const parts = [s - length * (1 - k / 4), s - length * (1 - (k + 1) / 4)];
          if (parts[0] < 0 || parts[1] > 1) continue;
          const [s0, s1] = takes ? parts.map((v) => 1 - v) : parts;
          l.add(x(s0), y(s0), x(s1), y(s1), 2, between(team, LIME, clamp(s1 * 1.5 - 0.6)), power * (0.25 * (k + 1)) * (0.6 + 0.6 * chance(id + 9)));
        }
      }
    }
  });
}

/** Results on their way from the core to the chart. */
function drawRain(l: Lines, { core, chart }: Place, rain: number, flow: number) {
  if (rain <= 0) return;
  for (let i = 0; i < 40; i++) {
    const s = (flow * (0.7 + 0.5 * chance(i)) + chance(i + 30)) % 1.25;
    const to = [chart.x + chart.w * ((i + 0.5) / 40), chart.y + 6];
    const start = [core.x + (chance(i + 60) - 0.5) * core.r, core.y + core.r * 1.2];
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

/** A cube, a smaller one that turns the other way, and a ring that shows how far the stage is. */
function drawCore(l: Lines, place: Place, { work, ring }: Light, flow: number, turn: number) {
  const { core } = place;
  const { r } = core;
  const spot = [0, 0, 0];
  const cube = (size: number, angle: number, strength: number) => {
    for (const [a, b] of EDGES) {
      cubeAt(place, angle, a[0] * size, a[1] * size, a[2] * size, spot);
      const [x, y, near] = spot;
      cubeAt(place, angle, b[0] * size, b[1] * size, b[2] * size, spot);
      l.add(x, y, spot[0], spot[1], 1.6, LIME, strength * (0.62 + 0.38 * ((near + spot[2]) / 2)));
    }
  };
  cube(1, turn, 0.55 + 0.35 * work);
  cube(0.34 + 0.03 * Math.sin(flow * 5) * work, -turn * 1.7, 0.42 + 0.36 * work);
  if (work > 0.05)
    EDGES.forEach(([a, b], i) => {
      const s = (flow * 0.55 + chance(i + 200)) % 1;
      const [p, q] = [between(a, b, s * 0.82), between(a, b, s * 0.82 + 0.18)];
      cubeAt(place, turn, p[0], p[1], p[2], spot);
      const [x, y] = spot;
      cubeAt(place, turn, q[0], q[1], q[2], spot);
      l.add(x, y, spot[0], spot[1], 2.4, [0.93, 1, 0.75], work * (0.6 + 0.4 * spot[2]));
    });
  const lit = ring * TICKS;
  for (let i = 0; i < TICKS; i++) {
    const angle = (i / TICKS) * Math.PI * 2 - Math.PI / 2;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const on = clamp(lit - i);
    const inner = r * 2.02;
    const outer = inner + r * (i % 9 ? 0.09 : 0.15) + (on && lit - i < 1.5 ? r * 0.08 : 0);
    l.add(core.x + c * inner, core.y + s * inner, core.x + c * outer, core.y + s * outer, 1.6, on ? LIME : WHITE, on ? 0.35 + 0.6 * on : 0.17);
  }
  for (let arc = 0; arc < 3; arc++)
    for (let k = 0; k < 10; k++) {
      const start = -turn * 0.8 + arc * ((Math.PI * 2) / 3);
      const [a0, a1] = [start + k * 0.055, start + (k + 1) * 0.055];
      const R = r * 2.32;
      l.add(core.x + Math.cos(a0) * R, core.y + Math.sin(a0) * R, core.x + Math.cos(a1) * R, core.y + Math.sin(a1) * R, 1.3, LIME, 0.3 + 0.35 * work);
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

export const CORE: Look = {
  points: POINTS,
  pointAt,
  unread: () => 0.34,
  flies: true,
  ease: 260,
  glow: [0.55, 0.8],
  halo: ".1 * exp(-d * .16) + .16 * exp(-d * 1.4)",
  start() {
    let flow = 0;
    let turn = 0.5;
    return (l, place, light, dt, still) => {
      if (!still) {
        flow += (dt / 1000) * (0.5 + light.work * 0.7);
        turn += (dt / 1000) * (0.16 + light.work * 0.55);
      }
      drawStreams(l, place, light, flow);
      drawRain(l, place, light.rain, flow);
      drawCore(l, place, light, flow, turn);
      if (light.scan) drawScan(l, light.scan);
      return { turn, halo: 0.45 + 0.75 * light.work };
    };
  },
};
