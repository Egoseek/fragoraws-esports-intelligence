import { bulb, spot } from "./pictures";
import { between, hills, seeded } from "./random";

/**
 * What lies and hangs on the upper edge of the board: the snow that has settled there, and a string of lights. It is a
 * strip across the page that scrolls with it. The edge of the board is at `line`, in pixels from the top of the strip.
 */
const { sin, cos, min, max, abs, exp, round, PI, random } = Math;

/** How the strip lies around the edge of the board, in letters. The same numbers are in src/app/season.css. */
export const ABOVE = 1.9;
export const BELOW = 1.7;

/** One height of the snow for this many pixels. */
const STEP = 4;
/** In the middle hangs the countdown, or the way to the analysis: no bulbs, and little snow, this far to both sides. */
const FREE = 6.9;

const LIGHTS = [
  { color: "255 72 58", dark: "#7a1f1a" },
  { color: "255 196 62", dark: "#7c5a16" },
  { color: "64 224 128", dark: "#1a6338" },
  { color: "255 236 205", dark: "#7d7362" },
] as const;

type Bulb = { x: number; y: number; angle: number; speed: number; phase: number; kind: number; /** Seconds until it is switched on. */ wait: number };

export function createEdge(canvas: HTMLCanvasElement, fresh: boolean) {
  const c = canvas.getContext("2d")!;
  /** The snow changes slowly, so it is drawn on a picture of its own, and not anew with every movement of the lights. */
  const drift = document.createElement("canvas");
  const d = drift.getContext("2d")!;
  const [broad, fine, top] = [hills(11), hills(23), hills(37)];
  let [w, h, rem, ratio, line] = [0, 0, 16, 1, 0];
  let most = new Float32Array(0);
  let snow = new Float32Array(0);
  let bulbs: Bulb[] = [];
  let wire: { x: number; to: number }[] = [];
  let time = 0;
  let changed = true;
  let sinceDrawn = 1;
  let shine: HTMLCanvasElement[] = [];
  let on: HTMLCanvasElement[] = [];
  let off: HTMLCanvasElement[] = [];

  /** The wire hangs from hook to hook. */
  const wireAt = (x: number) => {
    const span = wire.find((s) => x <= s.to) ?? wire.at(-1)!;
    const p = (x - span.x) / (span.to - span.x);
    return line - rem * 0.7 + rem * 0.46 * 4 * p * (1 - p);
  };

  const path = (shift: number) => {
    const n = snow.length;
    d.beginPath();
    d.moveTo(-4, line + shift);
    for (let i = 0; i < n; i++) d.lineTo(i * STEP, line + shift - snow[i] * (0.3 + 0.26 * top((i * STEP) / (rem * 1.9))));
    d.lineTo(w + 4, line + shift);
    for (let i = n - 1; i >= 0; i--) d.lineTo(i * STEP, line + shift + snow[i] * 0.74);
    d.closePath();
  };

  const drawSnow = () => {
    d.clearRect(0, 0, w, h);
    // The shade on the board below it, then the snow, then its underside.
    d.save();
    d.shadowColor = "rgb(4 14 28 / 0.55)";
    d.shadowBlur = rem * 0.35 * ratio;
    d.shadowOffsetY = rem * 0.14 * ratio;
    const light = d.createLinearGradient(0, line - rem * 0.35, 0, line + rem * 0.62);
    light.addColorStop(0, "#ffffff");
    light.addColorStop(0.45, "#f3f8fd");
    light.addColorStop(1, "#bfd6ea");
    d.fillStyle = light;
    path(0);
    d.fill();
    d.restore();
  };

  const drawLights = (dt: number) => {
    c.strokeStyle = "#1d3d2c";
    c.lineWidth = max(1.25, rem * 0.09);
    c.beginPath();
    for (const span of wire) {
      c.moveTo(span.x, wireAt(span.x));
      c.quadraticCurveTo((span.x + span.to) / 2, line - rem * 0.7 + rem * 0.92, span.to, wireAt(span.x));
    }
    c.stroke();
    const size = rem * 0.44;
    const glow = rem * 1.7;
    for (const b of bulbs) {
      b.wait -= dt;
      b.speed += (-34 * b.angle - 1.6 * b.speed + sin(time * 1.3 + b.phase) * 0.7) * dt;
      b.angle += b.speed * dt;
      // Two of the four colors are bright while the others rest, and every bulb trembles a little on its own.
      const turn = 0.5 + 0.5 * cos(time * 1.4 + (b.kind % 2) * PI);
      const bright = b.wait > 0 ? 0 : min(1, -b.wait * 5) * (0.5 + 0.46 * turn ** 1.3 + 0.04 * sin(time * 7 + b.phase * 9));
      c.translate(b.x, b.y);
      c.rotate(b.angle);
      if (bright > 0) {
        c.globalAlpha = bright ** 1.6 * 0.85;
        c.drawImage(shine[b.kind], -glow, size - glow, glow * 2, glow * 2);
      }
      c.globalAlpha = 1;
      c.drawImage(off[b.kind], -size, 0, size * 2, size * 2);
      c.globalAlpha = min(1, bright * 1.5);
      c.drawImage(on[b.kind], -size, 0, size * 2, size * 2);
      c.globalAlpha = 1;
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
  };

  return {
    resize(width: number, height: number, letters: number, pixels: number) {
      if (width === w && letters === rem && pixels === ratio) return;
      const share = snow.length ? snow.reduce((a, v) => a + v, 0) / (most.reduce((a, v) => a + v, 0) || 1) : fresh ? 0 : 0.6;
      [w, h, rem, ratio] = [width, height, letters, pixels];
      line = rem * ABOVE;
      for (const [on, pen] of [[canvas, c], [drift, d]] as const) {
        on.width = round(w * ratio);
        on.height = round(h * ratio);
        pen.setTransform(ratio, 0, 0, ratio, 0, 0);
      }
      most = Float32Array.from({ length: Math.ceil(w / STEP) + 1 }, (_, i) => {
        const x = (i * STEP) / rem;
        const free = min(1, max(0, abs(i * STEP - w / 2) / rem - FREE + 2) / 2);
        return rem * (0.28 + 0.34 * free) * (0.16 + 0.72 * broad(x / 5.5) + 0.3 * fine(x / 1.25));
      });
      snow = most.map((v) => v * share);
      // An even number of hooks: one of them is always at the seam.
      const spans = max(2, round(w / (rem * 21)) * 2);
      const long = w / spans;
      const each = max(3, round(long / (rem * 2.1)));
      const chance = seeded(5);
      wire = Array.from({ length: spans }, (_, i) => ({ x: i * long, to: (i + 1) * long }));
      bulbs = Array.from({ length: spans * each }, (_, i) => {
        const x = ((i + 0.5) / each) * long;
        const wait = fresh ? 0.35 + (abs(x - w / 2) / (w / 2)) * 0.9 : 0.1;
        return { x, y: wireAt(x), angle: 0, speed: 0, phase: chance() * 6.3, kind: i % LIGHTS.length, wait };
      }).filter((b) => abs(b.x - w / 2) > rem * FREE);
      shine = LIGHTS.map((l) => spot(rem * 3.4 * ratio, l.color, 0.14, 0.85));
      on = LIGHTS.map((l) => bulb(rem * 0.88 * ratio, l.color, l.dark, true));
      off = LIGHTS.map((l) => bulb(rem * 0.88 * ratio, l.color, l.dark, false));
      changed = true;
    },
    /** A flake settles: the snow grows there, slower the more there is. */
    land(x: number, r: number) {
      const wide = rem * 0.9;
      const at = x / STEP;
      const reach = Math.ceil((wide * 2.2) / STEP);
      for (let i = max(0, Math.floor(at - reach)); i <= min(snow.length - 1, at + reach); i++) {
        const far = ((i - at) * STEP) / wide;
        snow[i] += min(3, r * 1.5) * exp(-far * far) * max(0, 1 - snow[i] / most[i]);
      }
      changed = true;
    },
    /** The mouse goes over the edge: it brushes the snow off and moves the lights. Says how much snow falls down. */
    brush(x: number, speed: number) {
      let off = 0;
      const wide = rem * 1.5;
      const at = x / STEP;
      const reach = Math.ceil((wide * 1.6) / STEP);
      for (let i = max(0, Math.floor(at - reach)); i <= min(snow.length - 1, at + reach); i++) {
        const far = ((i - at) * STEP) / wide;
        const lost = snow[i] * 0.8 * exp(-(far ** 4));
        snow[i] -= lost;
        off += lost;
      }
      if (off > 0.5) changed = true;
      for (const b of bulbs) {
        const near = 1 - abs(b.x - x) / (rem * 3.4);
        if (near > 0) b.speed += near * max(-9, min(9, speed * 0.02 + (random() - 0.5) * 2));
      }
      return off / rem;
    },
    /** `calm`: one picture without any movement. */
    paint(dt: number, calm = false) {
      time += dt;
      sinceDrawn += dt;
      if (calm) {
        snow = most.map((v) => v * 0.8);
        for (const b of bulbs) b.wait = -9;
        time = 1.05;
      }
      if (calm || (changed && sinceDrawn > 0.03)) {
        drawSnow();
        changed = false;
        sinceDrawn = 0;
      }
      c.clearRect(0, 0, w, h);
      c.drawImage(drift, 0, 0, w, h);
      drawLights(calm ? 0 : dt);
    },
    /** When the season was just turned on, the snow comes quickly, from the place of the click to both sides. */
    grow(dt: number, from: number, since: number) {
      if (since > 3) return;
      for (let i = 0; i < snow.length; i++) {
        const late = abs(i * STEP - from) / (rem * 75) + 0.25;
        if (since > late) snow[i] += (most[i] * between(0.55, 0.72, fine(i / 9)) - snow[i]) * min(1, dt * 3.2) * (snow[i] < most[i] * 0.6 ? 1 : 0);
      }
      changed = true;
    },
  };
}
