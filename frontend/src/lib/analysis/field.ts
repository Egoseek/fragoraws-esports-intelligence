import { heldAt, type Held } from "../robot/film";
import { chance, cloud, type Cloud } from "./layouts";
import { clamp, handsOf, LIGHT, LINE, Lines, mix, type Hands, type Light, type Look, type Moment, type Move, type Place } from "./look";

/**
 * The light of the analysis screen: the points of the charts, what runs between the emblems, and the line that reads a
 * chart. The graphics card draws it with WebGL. Without one, a flat canvas shows the same points and lines without the
 * glow. It lies above the charts and the robot, and only adds light. What it looks like is up to a look, see look.ts.
 */

/** The points of the chart, and those of the last one on their way out. */
type Points = { now: Move; last?: Move };
const SETS = ["last", "now"] as const;

const isLit = ({ n, look }: Cloud) => {
  for (let i = 0; i < n; i++) if (look[i * 4 + 3] > 0.002) return true;
  return false;
};

/** The points as they are in the middle of a movement, as the start of the next one. */
function freeze(look: Look, m: Move, hands: Hands): Cloud {
  const { to } = m;
  if (m.time >= m.ms) return to;
  const n = to.n;
  const c: Cloud = { n, place: new Float32Array(n * 4), look: new Float32Array(n * 4), size: new Float32Array(n), delay: to.delay };
  const now = new Array<number>(7);
  for (let i = 0; i < n; i++) {
    look.pointAt(m, i, hands, now);
    // The third number says to which hand a point belongs.
    c.place.set([now[0], now[1], to.place[i * 4 + 2]], i * 4);
    c.look.set([now[2], now[3], now[4], now[5]], i * 4);
    c.size[i] = now[6];
  }
  return c;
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

/** The numbers of one point, and what a look can use of them. The look adds the program that says what they mean. */
const POINT_HEAD = `${HEAD}${TO_CLIP}
layout(location = 0) in vec4 aFrom;
layout(location = 1) in vec4 aTo;
layout(location = 2) in vec4 aLookFrom;
layout(location = 3) in vec4 aLookTo;
layout(location = 4) in float aSizeFrom;
layout(location = 5) in float aSizeTo;
layout(location = 6) in float aDelay;
// Two numbers by chance, always the same for the same point.
layout(location = 7) in vec2 aLuck;
uniform float uScale;
// The left and the right hand of the robot, and how far around them there are points.
uniform vec4 uHands;
uniform float uGrip;
// How far the movement is, the part of it in which the points leave one after another, 1 for "via", 1 for "driven".
uniform vec4 uMove;
// The line that reads the chart: 1 from both sides or 2 from the left, its place, the middle, 1 when unread points are gray.
uniform vec4 uScan;
uniform float uTop;
out vec4 vLook;
out float vGlow;
out float vHalf;
out float vSide;

#define GRAY vec3(.56, .6, .64)
vec2 hand(float side) { return side > .5 ? uHands.zw : uHands.xy; }
float way() { return clamp((uMove.x - aDelay * uMove.y) / (1. - uMove.y), 0., 1.); }
bool isRead(vec2 at) { return uScan.x > 0. && at.y > uTop; }
// So many pixels does the line still have to go to this point.
float ahead(vec2 at) { return uScan.x > 1.5 ? at.x - uScan.y : uScan.y - abs(at.x - uScan.z); }
void show(vec2 at, float size, vec3 color, float strength, float glow) {
  size *= uScale;
  // A point smaller than a pixel gets darker instead of smaller.
  if (size < 1.) { strength *= size * size; size = 1.; }
  vLook = vec4(color, strength);
  vGlow = glow;
  vHalf = size * .5;
  vSide = size + 2.;
  gl_PointSize = vSide;
  gl_Position = strength < .002 ? vec4(2., 2., 0., 1.) : clip(at);
}
`;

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

/** Wider than this, a line is an area of light that gets weaker towards its sides. */
const AREA = 24;

const LINE_VERTEX = `${HEAD}${TO_CLIP}
layout(location = 0) in vec4 aLine;
layout(location = 1) in vec2 aShape;
layout(location = 2) in vec4 aLook;
uniform float uScale;
out vec4 vLook;
out float vAcross;
out float vHalf;
out float vArea;
void main() {
  float along = float(gl_VertexID & 1), side = float(gl_VertexID >> 1) * 2. - 1.;
  vec2 way = aLine.zw - aLine.xy;
  way = way / max(length(way), .001);
  float reach = aShape.x * .5 + 1. / uScale;
  vLook = vec4(aLook.rgb, mix(aShape.y, aLook.a, along) * min(1., aShape.x * uScale));
  vAcross = side * reach * uScale;
  vHalf = max(1., aShape.x * uScale) * .5;
  vArea = step(${AREA}., aShape.x);
  gl_Position = clip(mix(aLine.xy, aLine.zw, along) + vec2(-way.y, way.x) * side * reach);
}`;

const LINE_FRAGMENT = `${HEAD}
in vec4 vLook;
in float vAcross;
in float vHalf;
in float vArea;
out vec4 color;
void main() {
  vec3 c = vLook.rgb * vLook.a * clamp(vHalf + .5 - abs(vAcross), 0., 1.);
  float side = abs(vAcross) / vHalf;
  c *= 1. - vArea * side * side * side;
  color = vec4(c, (1. - vArea) * max(c.r, max(c.g, c.b)));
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

const finalFragment = ({ glow: [near, far], halo }: Look) => `${HEAD}
uniform sampler2D uSharp;
uniform sampler2D uNear;
uniform sampler2D uFar;
uniform vec2 uView;
// The middle of the ring and its size, and how strong the light around it is.
uniform vec3 uRing;
uniform float uHalo;
in vec2 vAt;
out vec4 color;
void main() {
  vec3 c = texture(uSharp, vAt).rgb + texture(uNear, vAt).rgb * ${near} + texture(uFar, vAt).rgb * ${far};
  ${halo ? `vec2 away = (vec2(vAt.x, 1. - vAt.y) * uView - uRing.xy) / uRing.z;
  float d = dot(away, away);
  c += ${LIGHT} * uHalo * (${halo});` : ""}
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
  load(set: keyof Points, move: Move): void;
  paint(p: { place: Place; hands: Hands; points: Points; lines: Lines; light: Light; /** How strong the light around the ring is. */ halo: number }): void;
  drop(): void;
};

type Target = { texture: WebGLTexture; buffer: WebGLFramebuffer; w: number; h: number };

function graphicsPainter(gl: WebGL2RenderingContext, look: Look): Painter {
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
  const points = program(`${POINT_HEAD}${look.points}`, POINT_FRAGMENT);
  const lines = program(LINE_VERTEX, LINE_FRAGMENT);
  const smaller = program(FULL_VERTEX, SMALLER_FRAGMENT);
  const blur = program(FULL_VERTEX, BLUR_FRAGMENT);
  const final = program(FULL_VERTEX, finalFragment(look));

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
  let luck = new Float32Array();
  const luckOf = (n: number) => (luck.length === n * 2 ? luck : (luck = Float32Array.from({ length: n * 2 }, (_, k) => chance(k / 2))));
  const pointSet = () => {
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    const buffers = [4, 4, 4, 4, 1, 1, 1, 2].map((parts, at) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, parts, gl.FLOAT, false, 0, 0);
      return buffer;
    });
    return {
      array,
      load: ({ from, to }: Move) =>
        [from.place, to.place, from.look, to.look, from.size, to.size, to.delay, luckOf(to.n)].forEach((data, at) => {
          gl.bindBuffer(gl.ARRAY_BUFFER, buffers[at]);
          gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
        }),
    };
  };
  const sets = { now: pointSet(), last: pointSet() };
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
    load: (set, move) => sets[set].load(move),
    paint({ place: { w, h, ring }, hands: { at: held, grip }, points: moves, lines: list, light, halo }) {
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
      points.set("uHands", held[0].x, held[0].y, held[1].x, held[1].y);
      points.set("uGrip", grip);
      const s = light.scan;
      points.set("uTop", s?.box.y ?? 0);
      // Before the line starts, it stands so far outside that nothing lights up.
      const outside = s?.at ? 0 : 99;
      if (s?.way === "sides") points.set("uScan", 1, (1 - s.at) * s.box.w * 0.5 + outside, s.box.x + s.box.w / 2, s.gray ? 1 : 0);
      else if (s?.way === "right" && (s.gray || s.at > 0)) points.set("uScan", 2, s.box.x + s.at * s.box.w - outside, 0, s.gray ? 1 : 0);
      else points.set("uScan", 0, 0, 0, 0);
      for (const set of SETS) {
        const move = moves[set];
        if (!move) continue;
        points.set("uMove", clamp(move.time / move.ms), move.spread, move.via ? 1 : 0, move.driven ? 1 : 0);
        gl.bindVertexArray(sets[set].array);
        gl.drawArrays(gl.POINTS, 0, move.to.n);
      }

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
      if (ring) {
        final.set("uView", w, h);
        final.set("uRing", ring.x, ring.y, ring.r);
        final.set("uHalo", halo);
      }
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

function flatPainter(canvas: HTMLCanvasElement, look: Look): Painter {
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
    paint({ place, hands, points, lines, light }) {
      c.setTransform(scale, 0, 0, scale, 0, 0);
      c.clearRect(0, 0, place.w, place.h);
      const s = light.scan;
      const unread = (x: number, y: number) => {
        if (!s?.gray || y < s.box.y) return false;
        return s.way === "sides" ? Math.abs(x - s.box.x - s.box.w / 2) < ((1 - s.at) * s.box.w) / 2 : x > s.box.x + s.at * s.box.w;
      };
      let last = "";
      for (const set of SETS) {
        const move = points[set];
        if (!move) continue;
        for (let i = 0; i < move.to.n; i++) {
          look.pointAt(move, i, hands, now);
          const [x, y, r, g, b, a, size] = now;
          if (a < 0.02) continue;
          const next = set === "now" && unread(x, y) ? color(0.56, 0.6, 0.64, look.unread(a)) : color(r, g, b, a);
          if (next !== last) c.fillStyle = last = next;
          c.fillRect(x - size / 2, y - size / 2, size, size);
        }
      }
      for (let i = 0; i < lines.n; i++) {
        const [x0, y0, x1, y1, width, s0, r, g, b, s1] = lines.data.subarray(i * LINE, (i + 1) * LINE);
        // Most lines are short, and their two ends nearly the same.
        if (width >= AREA || Math.abs(s1 - s0) > 0.25) {
          const along = c.createLinearGradient(x0, y0, x1, y1);
          along.addColorStop(0, `rgb(${r * 255} ${g * 255} ${b * 255} / ${s0})`);
          along.addColorStop(1, `rgb(${r * 255} ${g * 255} ${b * 255} / ${s1})`);
          c.strokeStyle = along;
        } else c.strokeStyle = color(r, g, b, (s0 + s1) / 2);
        c.lineWidth = width;
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(x1, y1);
        c.stroke();
      }
    },
    drop() {},
  };
}

/* ───────────── the field ───────────── */

/** Points that go out where they are need so long, in milliseconds. */
const FADE = 480;

type How = Partial<Pick<Move, "spread" | "via" | "driven">> & {
  /** New points come from so far above their place, in pixels. */
  rise?: number;
  /** The points are the same things in another order, so they always go to their new places. */
  glide?: boolean;
};

/** `lost`: the graphics card gave up, and a new canvas is needed. */
export function createField(canvas: HTMLCanvasElement, look: Look, lost: () => void) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true });
  const painter = gl ? graphicsPainter(gl, look) : flatPainter(canvas, look);
  canvas.addEventListener("webglcontextlost", lost);
  const lines = new Lines();
  const drawLines = look.start();
  // The light does not come and go at once.
  const eased = { out: 0, rain: 0, flow: 0, work: 0 };
  let place: Place | undefined;
  let held: Held = heldAt("performance", 0);
  let points: Points | undefined;

  const move = (set: keyof Points, from: Cloud, to: Cloud, ms: number, { spread = 0.5, via = false, driven = false, rise = 0 }: How = {}): Move => {
    const [a, b] = look.prepare?.(from, to, rise) ?? [from, to];
    const made = { from: a, to: b, ms, spread, via, driven, time: 0 };
    painter.load(set, made);
    return made;
  };

  return {
    /** Without the graphics card there is no glow, and fewer pictures in a second. */
    flat: !gl,
    size(next: Place, scale: number) {
      place = next;
      painter.size(next.w, next.h, scale);
    },
    /** The points stand there at once. */
    set(to: Cloud) {
      points = { now: { ...move("now", to, to, 1), time: 1 } };
    },
    /** The next chart. Its points come from the last one, or they appear while those of the last one go out. */
    go(to: Cloud, ms: number, how: How = {}) {
      const from = points && place && points.now.to.n === to.n ? freeze(look, points.now, handsOf(place, held)) : undefined;
      if (look.flies || how.glide) points = { ...points, now: move("now", from ?? to, to, ms, how) };
      else {
        const nothing = cloud(to.n);
        const last = from && isLit(from) ? move("last", from, nothing, FADE, { spread: 0 }) : points?.last;
        points = { last, now: move("now", nothing, to, ms, how) };
      }
    },
    /** How far a driven movement is, from 0 to 1, and the part of the points that are on their way at the same time. */
    drive(part: number, air: number) {
      if (!points?.now.driven) return;
      points.now.time = part * points.now.ms;
      points.now.spread = 1 / (1 + air);
    },
    /** `dt`: milliseconds since the last picture, 0 in a pause. `has`: what the robot holds, when there is one. `still`: no movement at all. */
    draw(dt: number, light: Light, has: Moment["held"] = held, still = false) {
      if (!place || !points) return;
      held = has;
      const ease = still ? 1 : 1 - Math.exp(-dt / look.ease);
      for (const key of ["out", "rain", "flow", "work"] as const) eased[key] = mix(eased[key], light[key], ease);
      const { now, last } = points;
      if (!still) {
        if (!now.driven) now.time += dt;
        if (last && (last.time += dt) >= last.ms) points.last = undefined;
      }
      const shown = { ...light, ...eased };
      const hands = handsOf(place, held);
      lines.n = 0;
      const halo = drawLines(lines, { place, hands, light: shown, held: has, dt, still });
      painter.paint({ place, hands, points, lines, light: shown, halo });
    },
    drop() {
      canvas.removeEventListener("webglcontextlost", lost);
      painter.drop();
    },
  };
}

export type Field = ReturnType<typeof createField>;
