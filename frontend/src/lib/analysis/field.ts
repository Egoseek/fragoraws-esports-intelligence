import { chance, LIME, THEM, US, type Box, type Cloud, type Tip } from "./layouts";

/**
 * The light of the analysis screen: the streams from the emblems, the core, the points of the charts and the scan
 * lines. The graphics card draws it with WebGL. Without one, a flat canvas shows the same points and lines without
 * the glow. It lies above the charts and only adds light.
 */
export type Place = { w: number; h: number; core: Tip & { r: number }; tips: readonly [Tip, Tip]; /** Half the height of an emblem. */ tip: number; chart: Box };

/** A line of light that reads the chart, `at` goes from 0 to 1. */
export type Scan = {
  /** sides: from both edges to the middle. right and down: once over the chart. round: like the hand of a clock. */
  way: "sides" | "right" | "down" | "round";
  at: number;
  /** Points that were not read yet are gray. */
  gray?: boolean;
  /** The part of the chart that it reads. */
  box: Box;
};

export type Light = {
  /** Streams from the emblems to the core, 0 to 1. */
  flow: number;
  /** Streams from the core to the chart, 0 to 1. */
  rain: number;
  /** How hard the core works, 0 to 1. */
  work: number;
  /** The part of the ring around the core that is lit. */
  ring: number;
  scan?: Scan;
};

type Move = { from: Cloud; to: Cloud; ms: number; /** The part of the time in which the points leave one after another. */ spread: number; /** All points pass through the core. */ via: boolean; time: number };

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (p: number) => p * p * (3 - 2 * p);

/* ───────────── the turning cube ───────────── */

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

/* ───────────── where a point is now ───────────── */

/** x, y, red, green, blue, strength, size of a point. The same as in the shader. */
function pointAt(m: Move, i: number, place: Place, turn: number, out: number[]) {
  const k = i * 4;
  const { from, to } = m;
  const p = clamp((clamp(m.time / m.ms) - to.delay[i] * m.spread) / (1 - m.spread));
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

/** The points as they are in the middle of a movement, as the start of the next one. */
function freeze(m: Move, place: Place, turn: number): Cloud {
  const { to } = m;
  if (m.time >= m.ms) return to;
  const n = to.n;
  const c: Cloud = { n, place: new Float32Array(n * 4), look: new Float32Array(n * 4), size: new Float32Array(n), delay: to.delay };
  const now = new Array<number>(7);
  for (let i = 0; i < n; i++) {
    pointAt(m, i, place, turn, now);
    c.place[i * 4] = now[0];
    c.place[i * 4 + 1] = now[1];
    c.look.set([now[2], now[3], now[4], now[5]], i * 4);
    c.size[i] = now[6];
  }
  return c;
}

/* ───────────── lines of light ───────────── */

/** For each line: x and y of the start and of the end, width, strength at the start, red, green, blue, strength. */
const LINE = 10;

class Lines {
  data = new Float32Array(LINE * 1024);
  n = 0;
  add(x0: number, y0: number, x1: number, y1: number, width: number, color: readonly number[], strength: number, tail = 1) {
    if (strength <= 0.004) return;
    if ((this.n + 1) * LINE > this.data.length) {
      const more = new Float32Array(this.data.length * 2);
      more.set(this.data);
      this.data = more;
    }
    this.data.set([x0, y0, x1, y1, width, tail, color[0], color[1], color[2], strength], this.n++ * LINE);
  }
}

const WHITE = [0.9, 0.93, 0.9] as const;
const LANES = 9;
const TICKS = 72;
const CORNERS = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z])));
/** The twelve edges of a cube: two corners that differ in one direction. */
const EDGES = CORNERS.flatMap((a, i) => CORNERS.slice(i + 1).flatMap((b) => (a.filter((v, d) => v !== b[d]).length === 1 ? [[a, b]] : [])));

const between = (a: readonly number[], b: readonly number[], t: number) => a.map((v, d) => mix(v, b[d], t));

function drawLines(l: Lines, place: Place, light: Light, time: { flow: number; turn: number }) {
  const { core, tips, chart } = place;
  const { r } = core;
  l.n = 0;

  // Data from the emblems: each lane is a thin wire, with streaks on it.
  tips.forEach((tip, side) => {
    const team = side ? THEM : US;
    const dir = side ? -1 : 1;
    const end = core.x - dir * r * 1.7;
    for (let lane = 0; lane < LANES; lane++) {
      const v = lane / (LANES - 1) - 0.5;
      const x = (s: number) => mix(tip.x + dir * (0.12 - Math.abs(v) * 1.12) * place.tip, end, s);
      const y = (s: number) => mix(tip.y + v * 1.96 * place.tip, core.y + v * r * 1.1, smooth(s));
      const PARTS = 18;
      for (let k = 0; k < PARTS; k++) l.add(x(k / PARTS), y(k / PARTS), x((k + 1) / PARTS), y((k + 1) / PARTS), 1, between(team, LIME, (k / PARTS) ** 2 * 0.7), 0.1 + 0.08 * light.flow);
      for (let streak = 0; streak < 3; streak++) {
        const id = side * 100 + lane * 7 + streak;
        const s = (time.flow * (0.3 + 0.22 * chance(id)) + chance(id + 50)) % 1.2;
        const length = 0.07 + 0.1 * chance(id + 90);
        for (let k = 0; k < 4; k++) {
          const [s0, s1] = [s - length * (1 - k / 4), s - length * (1 - (k + 1) / 4)];
          if (s0 < 0 || s1 > 1) continue;
          l.add(x(s0), y(s0), x(s1), y(s1), 2, between(team, LIME, clamp(s1 * 1.5 - 0.6)), light.flow * (0.25 * (k + 1)) * (0.6 + 0.6 * chance(id + 9)));
        }
      }
    }
  });

  // Results on their way from the core to the chart.
  if (light.rain > 0)
    for (let i = 0; i < 40; i++) {
      const s = (time.flow * (0.7 + 0.5 * chance(i)) + chance(i + 30)) % 1.25;
      const to = [chart.x + chart.w * ((i + 0.5) / 40), chart.y + 6];
      const start = [core.x + (chance(i + 60) - 0.5) * r, core.y + r * 1.2];
      const bend = [mix(start[0], to[0], 0.8), mix(start[1], to[1], 0.25)];
      const at = (t: number) => between(between(start, bend, t), between(bend, to, t), t);
      for (let k = 0; k < 4; k++) {
        const [s0, s1] = [s - 0.16 * (1 - k / 4), s - 0.16 * (1 - (k + 1) / 4)];
        if (s0 < 0 || s1 > 1) continue;
        const [a, b] = [at(s0), at(s1)];
        l.add(a[0], a[1], b[0], b[1], 1.6, LIME, light.rain * 0.22 * (k + 1) * (1 - s1 * 0.6));
      }
    }

  // The core: a cube, a smaller one that turns the other way, and a ring that shows how far the stage is.
  const spot = [0, 0, 0];
  const cube = (size: number, turn: number, width: number, strength: number) => {
    for (const [a, b] of EDGES) {
      cubeAt(place, turn, a[0] * size, a[1] * size, a[2] * size, spot);
      const [x, y, near] = spot;
      cubeAt(place, turn, b[0] * size, b[1] * size, b[2] * size, spot);
      l.add(x, y, spot[0], spot[1], width, LIME, strength * (0.62 + 0.38 * ((near + spot[2]) / 2)));
    }
  };
  cube(1, time.turn, 1.6, 0.55 + 0.35 * light.work);
  cube(0.34 + 0.03 * Math.sin(time.flow * 5) * light.work, -time.turn * 1.7, 1.6, 0.42 + 0.36 * light.work);
  if (light.work > 0.05)
    EDGES.forEach(([a, b], i) => {
      const s = (time.flow * 0.55 + chance(i + 200)) % 1;
      const [p, q] = [between(a, b, s * 0.82), between(a, b, s * 0.82 + 0.18)];
      cubeAt(place, time.turn, p[0], p[1], p[2], spot);
      const [x, y] = spot;
      cubeAt(place, time.turn, q[0], q[1], q[2], spot);
      l.add(x, y, spot[0], spot[1], 2.4, [0.93, 1, 0.75], light.work * (0.6 + 0.4 * spot[2]));
    });
  const lit = light.ring * TICKS;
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
      const start = -time.turn * 0.8 + arc * ((Math.PI * 2) / 3);
      const [a0, a1] = [start + k * 0.055, start + (k + 1) * 0.055];
      const R = r * 2.32;
      l.add(core.x + Math.cos(a0) * R, core.y + Math.sin(a0) * R, core.x + Math.cos(a1) * R, core.y + Math.sin(a1) * R, 1.3, LIME, 0.3 + 0.35 * light.work);
    }

  if (light.scan) drawScan(l, light.scan);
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
      l.add(x, y, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, k ? 3 : 2, LIME, strength * (k ? 0.09 * (1 - k / (TRAIL * 2)) : 0.95), 0.15);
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

/* ───────────── drawing with the graphics card ───────────── */

const HEAD = `#version 300 es
precision highp float;
`;

/** A pixel of the picture (from the top left) as a place for the graphics card. */
const TO_CLIP = `
uniform vec2 uView;
vec4 clip(vec2 p) { return vec4(p.x / uView.x * 2. - 1., 1. - p.y / uView.y * 2., 0., 1.); }
`;

const POINT_VERTEX = `${HEAD}${TO_CLIP}
layout(location = 0) in vec4 aFrom;
layout(location = 1) in vec4 aTo;
layout(location = 2) in vec4 aLookFrom;
layout(location = 3) in vec4 aLookTo;
layout(location = 4) in vec4 aRest;
layout(location = 5) in float aLuck;
uniform float uScale;
uniform vec3 uCore;
uniform float uTurn;
uniform vec3 uMove;
uniform vec4 uScan;
uniform float uTop;
out vec4 vLook;
out float vGlow;
out float vHalf;
out float vSide;

vec3 cube(vec3 p) {
  float c = cos(uTurn), s = sin(uTurn), ct = cos(${TILT}), st = sin(${TILT});
  p = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
  p = vec3(p.x, ct * p.y - st * p.z, st * p.y + ct * p.z);
  return vec3(uCore.xy + p.xy * uCore.z / (1. - .16 * p.z), p.z / 1.74);
}

void main() {
  float p = clamp((uMove.x - aRest.z * uMove.y) / (1. - uMove.y), 0., 1.);
  bool fromCore = aFrom.w > .5, toCore = aTo.w > .5;
  vec3 a = fromCore ? cube(aFrom.xyz) : vec3(aFrom.xy, 1.);
  vec3 b = toCore ? cube(aTo.xyz) : vec3(aTo.xy, 1.);
  float near = mix(.55 + .45 * a.z, .55 + .45 * b.z, p);
  float soft = p * p * (3. - 2. * p);
  float e = soft;
  vec2 c;
  if (uMove.z > .5) {
    vec2 core = uCore.xy + (vec2(aRest.w, aLuck) - .5) * uCore.z;
    if (p < .5) {
      b.xy = core;
      e = p * 2. * (p * 2.);
      c = vec2(mix(a.x, b.x, .55), a.y + (aRest.w - .5) * uCore.z * 2.4);
    } else {
      a.xy = core;
      e = 1. - (2. - p * 2.) * (2. - p * 2.);
      c = vec2(mix(a.x, b.x, .85), mix(a.y, b.y, .15));
    }
  } else if (fromCore != toCore) {
    vec2 inner = fromCore ? a.xy : b.xy, outer = fromCore ? b.xy : a.xy;
    c = vec2(mix(inner.x, outer.x, .85), mix(inner.y, outer.y, .15));
  } else {
    float bend = fromCore ? 0. : (aRest.w - .5) * .5;
    c = (a.xy + b.xy) * .5 + vec2(a.y - b.y, b.x - a.x) * bend;
  }
  vec2 at = mix(mix(a.xy, c, e), mix(c, b.xy, e), e);

  float heat = sin(3.14159 * p);
  vec3 color = mix(mix(aLookFrom.rgb, aLookTo.rgb, soft), vec3(${LIME.join(",")}), heat * .6);
  float strength = mix(aLookFrom.a, aLookTo.a, aLookFrom.a < aLookTo.a ? min(1., p * 3.) : p * p) * near * (1. + heat * .5);
  // Points on their way glow. In a chart they keep the color of their team.
  vGlow = mix(.3, 1., heat);
  if (uScan.x > 0. && at.y > uTop) {
    float ahead = uScan.x > 1.5 ? at.x - uScan.y : uScan.y - abs(at.x - uScan.z);
    float unread = uScan.w * step(0., ahead) * p * step(.01, aLookTo.a);
    color = mix(color, vec3(.56, .6, .64), unread);
    strength = mix(strength, .34, unread);
    float flash = exp(-abs(ahead) / 9.) * p * step(.01, strength);
    color = mix(color, vec3(${LIME.join(",")}), flash * .8);
    strength = mix(strength, 1.7, flash * .8);
    vGlow = max(vGlow, flash);
  }
  float size = mix(aRest.x, aRest.y, p) * (1. - heat * .2) * uScale;
  // A point smaller than a pixel gets darker instead of smaller.
  if (size < 1.) { strength *= size * size; size = 1.; }
  vLook = vec4(color, strength);
  vHalf = size * .5;
  vSide = size + 2.;
  gl_PointSize = vSide;
  gl_Position = strength < .002 ? vec4(2., 2., 0., 1.) : clip(at);
}`;

/** Exact squares also between two pixels: each pixel gets as much light as the square covers of it. */
const POINT_FRAGMENT = `${HEAD}
in vec4 vLook;
in float vGlow;
in float vHalf;
in float vSide;
out vec4 color;
void main() {
  vec2 cover = clamp(vHalf + .5 - abs(gl_PointCoord - .5) * vSide, 0., 1.);
  vec3 c = vLook.rgb * vLook.a * cover.x * cover.y;
  color = vec4(c, vGlow * max(c.r, max(c.g, c.b)));
}`;

const LINE_VERTEX = `${HEAD}${TO_CLIP}
layout(location = 0) in vec4 aLine;
layout(location = 1) in vec2 aShape;
layout(location = 2) in vec4 aLook;
uniform float uScale;
out vec4 vLook;
out float vAcross;
out float vHalf;
void main() {
  float along = float(gl_VertexID & 1), side = float(gl_VertexID >> 1) * 2. - 1.;
  vec2 way = aLine.zw - aLine.xy;
  way = way / max(length(way), .001);
  float reach = aShape.x * .5 + 1. / uScale;
  vLook = vec4(aLook.rgb, aLook.a * mix(aShape.y, 1., along) * min(1., aShape.x * uScale));
  vAcross = side * reach * uScale;
  vHalf = max(1., aShape.x * uScale) * .5;
  gl_Position = clip(mix(aLine.xy, aLine.zw, along) + vec2(-way.y, way.x) * side * reach);
}`;

const LINE_FRAGMENT = `${HEAD}
in vec4 vLook;
in float vAcross;
in float vHalf;
out vec4 color;
void main() {
  vec3 c = vLook.rgb * vLook.a * clamp(vHalf + .5 - abs(vAcross), 0., 1.);
  color = vec4(c, max(c.r, max(c.g, c.b)));
}`;

/** One triangle that covers the whole picture. */
const FULL_VERTEX = `${HEAD}
out vec2 vAt;
void main() {
  vAt = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(vAt * 2. - 1., 0., 1.);
}`;

/** In the sharp picture, the fourth channel says how much of the light glows. */
const SMALLER_FRAGMENT = `${HEAD}
uniform sampler2D uImage;
uniform vec2 uStep;
in vec2 vAt;
out vec4 color;
vec3 glow(vec2 side) {
  vec4 c = texture(uImage, vAt + uStep * side);
  return c.rgb * min(1., c.a / max(.0001, max(c.r, max(c.g, c.b))));
}
void main() {
  vec3 c = .25 * (glow(vec2(-1., -1.)) + glow(vec2(1., -1.)) + glow(vec2(-1., 1.)) + glow(vec2(1.)));
  color = vec4(c, max(c.r, max(c.g, c.b)));
}`;

const BLUR_FRAGMENT = `${HEAD}
uniform sampler2D uImage;
uniform vec2 uStep;
in vec2 vAt;
out vec4 color;
void main() {
  color = texture(uImage, vAt) * .227
    + (texture(uImage, vAt + uStep * 1.385) + texture(uImage, vAt - uStep * 1.385)) * .316
    + (texture(uImage, vAt + uStep * 3.231) + texture(uImage, vAt - uStep * 3.231)) * .0703;
}`;

const FINAL_FRAGMENT = `${HEAD}
uniform sampler2D uSharp;
uniform sampler2D uNear;
uniform sampler2D uFar;
uniform vec2 uView;
uniform vec3 uCore;
uniform float uGlow;
in vec2 vAt;
out vec4 color;
void main() {
  vec3 c = texture(uSharp, vAt).rgb + texture(uNear, vAt).rgb * .55 + texture(uFar, vAt).rgb * .8;
  vec2 d = (vec2(vAt.x, 1. - vAt.y) * uView - uCore.xy) / uCore.z;
  c += vec3(${LIME.join(",")}) * uGlow * (.1 * exp(-dot(d, d) * .16) + .16 * exp(-dot(d, d) * 1.4));
  // Too much light turns white.
  float most = max(c.r, max(c.g, c.b));
  c = min(c + max(0., most - 1.) * .45, vec3(1.));
  // A little noise hides the steps between dark tones.
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  c = max(c + (noise - .5) / 255., 0.);
  color = vec4(c, min(1., max(c.r, max(c.g, c.b))));
}`;

type Painter = {
  size(w: number, h: number, scale: number): void;
  /** New points. */
  load(from: Cloud, to: Cloud): void;
  paint(p: { place: Place; move: Move; lines: Lines; turn: number; light: Light }): void;
  drop(): void;
};

type Target = { texture: WebGLTexture; buffer: WebGLFramebuffer; w: number; h: number };

function graphicsPainter(gl: WebGL2RenderingContext): Painter {
  const program = (vertex: string, fragment: string) => {
    const made = gl.createProgram();
    for (const [type, text] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
    }
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Drawing program: ${gl.getProgramInfoLog(made) || gl.getAttachedShaders(made)?.map((s) => gl.getShaderInfoLog(s)).join(" ")}`);
    const places = new Map<string, WebGLUniformLocation | null>();
    return {
      use: () => gl.useProgram(made),
      set(name: string, ...v: number[]) {
        if (!places.has(name)) places.set(name, gl.getUniformLocation(made, name));
        const at = places.get(name)!;
        if (v.length === 1) gl.uniform1f(at, v[0]);
        else if (v.length === 2) gl.uniform2f(at, v[0], v[1]);
        else if (v.length === 3) gl.uniform3f(at, v[0], v[1], v[2]);
        else gl.uniform4f(at, v[0], v[1], v[2], v[3]);
      },
      image(name: string, unit: number, t: Target) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, t.texture);
        gl.uniform1i(gl.getUniformLocation(made, name), unit);
      },
    };
  };
  const points = program(POINT_VERTEX, POINT_FRAGMENT);
  const lines = program(LINE_VERTEX, LINE_FRAGMENT);
  const smaller = program(FULL_VERTEX, SMALLER_FRAGMENT);
  const blur = program(FULL_VERTEX, BLUR_FRAGMENT);
  const final = program(FULL_VERTEX, FINAL_FRAGMENT);

  // Bright light needs more steps than a normal picture has.
  const deep = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");
  const target = (w: number, h: number): Target => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (deep) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, buffer, w, h };
  };
  let targets: Target[] = [];
  let scale = 1;
  const free = () => {
    for (const t of targets) {
      gl.deleteTexture(t.texture);
      gl.deleteFramebuffer(t.buffer);
    }
  };

  const empty = gl.createVertexArray();
  const pointArray = gl.createVertexArray();
  gl.bindVertexArray(pointArray);
  const attribute = (at: number, parts: number) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, parts, gl.FLOAT, false, 0, 0);
    return (data: Float32Array<ArrayBuffer>) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    };
  };
  const [setFrom, setTo, setLookFrom, setLookTo, setRest] = [0, 1, 2, 3, 4].map((at) => attribute(at, 4));
  const setLuck = attribute(5, 1);
  const lineArray = gl.createVertexArray();
  gl.bindVertexArray(lineArray);
  const lineBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
  for (const [at, parts, start] of [
    [0, 4, 0],
    [1, 2, 4],
    [2, 4, 6],
  ]) {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, parts, gl.FLOAT, false, LINE * 4, start * 4);
    gl.vertexAttribDivisor(at, 1);
  }

  const into = (t: Target | null) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t?.buffer ?? null);
    gl.viewport(0, 0, t?.w ?? gl.drawingBufferWidth, t?.h ?? gl.drawingBufferHeight);
  };
  const full = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  return {
    size(w, h, s) {
      scale = s;
      gl.canvas.width = Math.max(1, Math.round(w * s));
      gl.canvas.height = Math.max(1, Math.round(h * s));
      free();
      const [W, H] = [gl.canvas.width, gl.canvas.height];
      const part = (by: number) => [Math.max(1, Math.round(W / by)), Math.max(1, Math.round(H / by))] as const;
      targets = [target(W, H), target(...part(4)), target(...part(4)), target(...part(12)), target(...part(12))];
    },
    load(from, to) {
      const { n } = to;
      const rest = new Float32Array(n * 4);
      const luck = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        rest[i * 4] = from.size[i];
        rest[i * 4 + 1] = to.size[i];
        rest[i * 4 + 2] = to.delay[i];
        rest[i * 4 + 3] = chance(i);
        luck[i] = chance(i + 0.5);
      }
      setFrom(from.place);
      setTo(to.place);
      setLookFrom(from.look);
      setLookTo(to.look);
      setRest(rest);
      setLuck(luck);
    },
    paint({ place, move, lines: list, turn, light }) {
      const { w, h, core } = place;
      const [sharp, nearA, nearB, farA, farB] = targets;
      if (!sharp) return;
      into(sharp);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);

      points.use();
      points.set("uView", w, h);
      points.set("uScale", scale);
      points.set("uCore", core.x, core.y, core.r);
      points.set("uTurn", turn);
      points.set("uMove", clamp(move.time / move.ms), move.spread, move.via ? 1 : 0);
      const s = light.scan;
      points.set("uTop", s?.box.y ?? 0);
      // Before the line starts, it stands so far outside that nothing lights up.
      const outside = s?.at ? 0 : 99;
      if (s?.way === "sides") points.set("uScan", 1, (1 - s.at) * s.box.w * 0.5 + outside, s.box.x + s.box.w / 2, s.gray ? 1 : 0);
      else if (s?.way === "right" && (s.gray || s.at > 0)) points.set("uScan", 2, s.box.x + s.at * s.box.w - outside, 0, s.gray ? 1 : 0);
      else points.set("uScan", 0, 0, 0, 0);
      gl.bindVertexArray(pointArray);
      gl.drawArrays(gl.POINTS, 0, move.to.n);

      lines.use();
      lines.set("uView", w, h);
      lines.set("uScale", scale);
      gl.bindVertexArray(lineArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, list.data.subarray(0, list.n * LINE), gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.n);
      gl.disable(gl.BLEND);

      // The glow: the picture in a small size, blurred. Once narrow and once wide.
      gl.bindVertexArray(empty);
      for (const [from, a, b] of [
        [sharp, nearA, nearB],
        [nearA, farA, farB],
      ]) {
        smaller.use();
        smaller.image("uImage", 0, from);
        smaller.set("uStep", 1 / from.w, 1 / from.h);
        into(a);
        full();
        blur.use();
        blur.image("uImage", 0, a);
        blur.set("uStep", 1 / a.w, 0);
        into(b);
        full();
        blur.image("uImage", 0, b);
        blur.set("uStep", 0, 1 / a.h);
        into(a);
        full();
      }

      final.use();
      final.image("uSharp", 0, sharp);
      final.image("uNear", 1, nearA);
      final.image("uFar", 2, farA);
      final.set("uView", w, h);
      final.set("uCore", core.x, core.y, core.r);
      final.set("uGlow", 0.45 + 0.75 * light.work);
      into(null);
      full();
    },
    drop() {
      free();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

/* ───────────── drawing without a graphics card ───────────── */

function flatPainter(canvas: HTMLCanvasElement): Painter {
  const c = canvas.getContext("2d")!;
  let scale = 1;
  const colors = new Map<number, string>();
  const color = (r: number, g: number, b: number, a: number) => {
    const part = (v: number) => Math.round(clamp(v) * 31);
    const key = (part(r) << 15) | (part(g) << 10) | (part(b) << 5) | part(a);
    let text = colors.get(key);
    if (!text) colors.set(key, (text = `rgb(${part(r) * 8} ${part(g) * 8} ${part(b) * 8} / ${part(a) / 31})`));
    return text;
  };
  const now = new Array<number>(7);
  return {
    size(w, h, s) {
      scale = Math.min(1.25, s);
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
    },
    load() {},
    paint({ place, move, lines, turn, light }) {
      c.setTransform(scale, 0, 0, scale, 0, 0);
      c.clearRect(0, 0, place.w, place.h);
      const s = light.scan;
      const unread = (x: number, y: number) => {
        if (!s?.gray || y < s.box.y) return false;
        return s.way === "sides" ? Math.abs(x - s.box.x - s.box.w / 2) < ((1 - s.at) * s.box.w) / 2 : x > s.box.x + s.at * s.box.w;
      };
      let last = "";
      for (let i = 0; i < move.to.n; i++) {
        pointAt(move, i, place, turn, now);
        const [x, y, r, g, b, a, size] = now;
        if (a < 0.02) continue;
        const next = unread(x, y) ? color(0.56, 0.6, 0.64, 0.34) : color(r, g, b, a);
        if (next !== last) c.fillStyle = last = next;
        c.fillRect(x - size / 2, y - size / 2, size, size);
      }
      for (let i = 0; i < lines.n; i++) {
        const k = i * LINE;
        const d = lines.data;
        c.strokeStyle = color(d[k + 6], d[k + 7], d[k + 8], d[k + 9]);
        c.lineWidth = d[k + 4];
        c.beginPath();
        c.moveTo(d[k], d[k + 1]);
        c.lineTo(d[k + 2], d[k + 3]);
        c.stroke();
      }
    },
    drop() {},
  };
}

/* ───────────── the field ───────────── */

/** `lost`: the graphics card gave up, and a new canvas is needed. */
export function createField(canvas: HTMLCanvasElement, lost: () => void) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true });
  const painter = gl ? graphicsPainter(gl) : flatPainter(canvas);
  canvas.addEventListener("webglcontextlost", lost);
  const lines = new Lines();
  const time = { flow: 0, turn: 0.5 };
  // The streams and the core do not start and stop at once.
  const eased = { flow: 0, rain: 0, work: 0 };
  let place: Place | undefined;
  let move: Move | undefined;

  return {
    /** Without the graphics card there is no glow, and fewer pictures in a second. */
    flat: !gl,
    size(next: Place, scale: number) {
      place = next;
      painter.size(next.w, next.h, scale);
    },
    /** The points stand there at once. */
    set(to: Cloud) {
      move = { from: to, to, ms: 1, spread: 0, via: false, time: 1 };
      painter.load(to, to);
    },
    /** The points go there from where they are now. */
    go(to: Cloud, ms: number, { spread = 0.5, via = false } = {}) {
      const from = move && place && move.to.n === to.n ? freeze(move, place, time.turn) : to;
      move = { from, to, ms, spread, via, time: 0 };
      painter.load(from, to);
    },
    /** `dt`: milliseconds since the last picture, 0 in a pause. `still`: no movement at all. */
    draw(dt: number, light: Light, still = false) {
      if (!place || !move) return;
      const ease = still ? 1 : 1 - Math.exp(-dt / 260);
      for (const key of ["flow", "rain", "work"] as const) eased[key] = mix(eased[key], light[key], ease);
      if (!still) {
        time.flow += (dt / 1000) * (0.5 + eased.work * 0.7);
        time.turn += (dt / 1000) * (0.16 + eased.work * 0.55);
        move.time += dt;
      }
      const now = { ...light, ...eased };
      drawLines(lines, place, now, time);
      painter.paint({ place, move, lines, turn: time.turn, light: now });
    },
    drop() {
      canvas.removeEventListener("webglcontextlost", lost);
      painter.drop();
    },
  };
}

export type Field = ReturnType<typeof createField>;
