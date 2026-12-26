import { CRYSTALS, crystal, spot, type Picture } from "./pictures";
import { between } from "./random";

/** What the falling things need to know about the page. All places are in pixels of the window. */
export type World = {
  w: number;
  h: number;
  /** The size of the letters: everything grows with it. */
  rem: number;
  /** How many pixels of the screen are one pixel of the page. */
  ratio: number;
  /** The lower edge of the menu bar, where the board begins. */
  edge: number;
  /** The end of the board and its strip. Below it people read, and everything that falls is faint. */
  board: number;
  /** The beginning of the landscape at the end of the page. */
  scene: number;
  /** The wind, in pixels a second. */
  wind: number;
  mouse: { x: number; y: number; vx: number; vy: number };
};

/** How strong something may be at this height, so that it never disturbs the reader. */
function strengthAt(y: number, world: World) {
  if (y >= world.scene) return 1;
  const below = (y - world.board) / (world.rem * 7);
  return below <= 0 ? 1 : Math.max(0.3, 1 - 0.7 * below);
}

const { random, sin, cos, min, max, PI, abs, exp, hypot } = Math;

/** Things leave the place of the click like a wave: this many letters a second. */
const WAVE = 105;

/* ───────────── snow ───────────── */

type Flake = {
  x: number;
  y: number;
  /** 0 far away, 1 near. */
  z: number;
  r: number;
  turn: number;
  spin: number;
  sway: number;
  phase: number;
  vx: number;
  vy: number;
  strength: number;
  /** Seconds until it is seen for the first time. */
  wait: number;
  age: number;
  picture: Picture;
};

export type Start = { x: number; y: number } | undefined;

/** `much` is the amount: 1 for the winter, less for Christmas. `landed` hears of every flake that settles on the board. */
export function createSnow(world: World, much: number, start: Start, landed: (x: number, r: number) => void) {
  const soft = [8, 16, 34].map((size) => spot(size * world.ratio, "255 255 255", 0.34));
  const large = spot(64, "226 240 255", 0.55, 0.8);
  const stars = CRYSTALS.map((s) => crystal(world.rem * 1.5 * world.ratio, "255 255 255", s.branches, s.heart));
  const wanted = () => Math.round(min(330, max(64, (world.w * world.h) / 5900)) * much);
  let share = 1;
  let time = 0;

  const make = (anywhere: boolean): Flake => {
    const z = random() ** 1.45;
    const blurred = random() < 0.03;
    const star = !blurred && z > 0.55 && random() < 0.36;
    const r = world.rem * (blurred ? between(0.9, 1.7, random()) : star ? between(0.3, 0.55, random()) : between(0.085, 0.27, z));
    const flake: Flake = {
      x: random() * world.w,
      y: anywhere ? random() * world.h : -r - random() * world.rem * 3,
      z: blurred ? 1.15 : z,
      r,
      turn: random() * PI,
      spin: (random() - 0.5) * 1.3,
      sway: between(0.5, 1.5, random()),
      phase: random() * PI * 2,
      vx: 0,
      vy: 0,
      strength: blurred ? between(0.07, 0.15, random()) : star ? 0.92 : between(0.5, 0.95, z),
      wait: 0,
      age: anywhere ? 0 : 1,
      picture: blurred ? large : star ? stars[(random() * stars.length) | 0] : soft[r * 2 < 5 ? 0 : r * 2 < 9 ? 1 : 2],
    };
    if (anywhere && start) {
      const [dx, dy] = [flake.x - start.x, flake.y - start.y];
      const far = max(1, hypot(dx, dy));
      flake.wait = far / (world.rem * WAVE);
      flake.vx = (dx / far) * world.rem * 26;
      flake.vy = (dy / far) * world.rem * 26;
    }
    return flake;
  };
  const flakes = Array.from({ length: wanted() }, () => make(true));

  return {
    step(dt: number) {
      time += dt;
      const target = Math.round(wanted() * share);
      if (flakes.length > target) flakes.length = target;
      while (flakes.length < target) flakes.push(make(false));
      const calmer = exp(-2.4 * dt);
      const near = world.rem * 7;
      const { mouse } = world;
      for (const f of flakes) {
        if (f.wait > 0) {
          f.wait -= dt;
          continue;
        }
        f.age += dt;
        const [dx, dy] = [f.x - mouse.x, f.y - mouse.y];
        const far = dx * dx + dy * dy;
        if (far < near * near) {
          const push = (1 - far / (near * near)) * dt * 5 * (0.4 + f.z);
          f.vx += mouse.vx * push;
          f.vy += mouse.vy * push * 0.7;
        }
        f.vx *= calmer;
        f.vy *= calmer;
        const above = f.y;
        const [slow, fast] = [world.rem * 1.05, world.rem * 4.3];
        f.y += (between(slow, fast, f.z) + f.vy) * dt;
        f.x += (world.wind * (0.3 + f.z) + sin(time * f.sway + f.phase) * world.rem * 0.7 + f.vx) * dt;
        f.turn += f.spin * dt;
        const settles = world.edge > 6 && above < world.edge && f.y >= world.edge && f.z < 1.1 && f.x > 0 && f.x < world.w && random() < 0.55;
        if (settles) landed(f.x, f.r);
        if (settles || f.y > world.h + f.r) Object.assign(f, make(false));
        else if (f.x < -f.r * 2) f.x += world.w + f.r * 3;
        else if (f.x > world.w + f.r * 2) f.x -= world.w + f.r * 3;
      }
    },
    /** The page was scrolled: near flakes move along a little, far ones hardly. */
    scrolled(by: number) {
      for (const f of flakes) {
        f.y -= by * (0.08 + 0.3 * f.z);
        if (f.y < -f.r - world.rem * 4) f.y += world.h + world.rem * 5;
        else if (f.y > world.h + f.r) f.y -= world.h + world.rem * 5;
      }
    },
    /** The computer is slow: less snow. */
    less: () => void (share = max(0.35, share * 0.7)),
    resized(w: number, h: number) {
      for (const f of flakes) {
        f.x *= world.w / max(1, w);
        f.y *= world.h / max(1, h);
      }
    },
    draw(c: CanvasRenderingContext2D) {
      for (const f of flakes) {
        if (f.wait > 0) continue;
        c.globalAlpha = f.strength * min(1, f.age * 2.2) * strengthAt(f.y, world);
        const turned = f.spin && f.r > world.rem * 0.26 && f.z <= 1.1;
        if (turned) {
          c.translate(f.x, f.y);
          c.rotate(f.turn);
          c.drawImage(f.picture, -f.r, -f.r, f.r * 2, f.r * 2);
          c.setTransform(world.ratio, 0, 0, world.ratio, 0, 0);
        } else c.drawImage(f.picture, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
      }
      c.globalAlpha = 1;
    },
  };
}

/* ───────────── a little snow or gold that flies up and is gone after a second ───────────── */

type Grain = { x: number; y: number; vx: number; vy: number; r: number; age: number; life: number; weight: number };

export function createDust(world: World, color: string) {
  const grain = spot(14 * world.ratio, color, 0.4);
  let grains: Grain[] = [];
  return {
    add(count: number, make: () => Partial<Grain> & { x: number; y: number }) {
      for (let i = 0; i < count && grains.length < 420; i++)
        grains.push({ vx: 0, vy: 0, r: world.rem * between(0.06, 0.17, random()), age: 0, life: between(0.7, 1.6, random()), weight: 6, ...make() });
    },
    step(dt: number) {
      const slower = exp(-1.7 * dt);
      for (const g of grains) {
        g.age += dt;
        g.vx = g.vx * slower + world.wind * (1 - slower);
        g.vy = g.vy * slower + g.weight * world.rem * dt;
        g.x += g.vx * dt;
        g.y += g.vy * dt;
      }
      if (grains.length) grains = grains.filter((g) => g.age < g.life);
    },
    draw(c: CanvasRenderingContext2D) {
      for (const g of grains) {
        c.globalAlpha = (1 - (g.age / g.life) ** 2) * 0.95;
        c.drawImage(grain, g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
      }
      c.globalAlpha = 1;
    },
  };
}

/* ───────────── smoke from the chimneys ───────────── */

export function createSmoke(world: World) {
  // Gray enough to be seen in front of snow, light enough for the dark sky.
  const cloud = spot(64, "186 200 216", 0.22, 0.62);
  let puffs: { x: number; y: number; age: number; life: number; lean: number }[] = [];
  let next = 0;
  return {
    /** `chimneys` says where they are now. It is asked twice a second. */
    step(dt: number, chimneys: () => { x: number; y: number }[]) {
      next -= dt;
      if (next <= 0) {
        next = 0.5;
        for (const at of chimneys()) puffs.push({ ...at, age: 0, life: between(3, 4.4, random()), lean: (random() - 0.4) * world.rem * 0.7 });
      }
      for (const p of puffs) {
        p.age += dt;
        p.y -= world.rem * between(1.5, 0.7, p.age / p.life) * dt;
        p.x += (p.lean + world.wind * 0.45 * min(1, p.age)) * dt;
      }
      if (puffs.length) puffs = puffs.filter((p) => p.age < p.life);
    },
    scrolled(by: number) {
      for (const p of puffs) p.y -= by;
    },
    draw(c: CanvasRenderingContext2D) {
      for (const p of puffs) {
        const old = p.age / p.life;
        const r = world.rem * between(0.3, 1.5, old);
        c.globalAlpha = min(1, p.age * 3) * (1 - old) * 0.85;
        c.drawImage(cloud, p.x - r, p.y - r, r * 2, r * 2);
      }
      c.globalAlpha = 1;
    },
  };
}

/* ───────────── gold paper for the New Year ───────────── */

type Paper = { x: number; y: number; z: number; w: number; h: number; angle: number; turn: number; pace: number; sway: number; phase: number; vx: number; vy: number; kind: number; wait: number; age: number };

/** From the edge to the full side of a piece of paper: it flashes when it turns to the light. */
const METALS = [
  ["#6b4d12", "#9c7420", "#cf9c33", "#f3c553", "#ffe08a", "#fff7d9"],
  ["#5d5a66", "#86828f", "#b0acb8", "#d6d3dc", "#efedf4", "#ffffff"],
  ["#4a3576", "#6a4fa3", "#8d70c9", "#ad93e4", "#ccb9f5", "#f0e8ff"],
] as const;

export function createPaper(world: World, start: Start) {
  const wanted = () => Math.round(min(118, max(34, (world.w * world.h) / 17500)));
  let share = 1;
  let time = 0;
  const make = (anywhere: boolean): Paper => {
    const z = random();
    const long = world.rem * between(0.22, 0.44, z);
    const piece: Paper = {
      x: random() * world.w,
      y: anywhere ? random() * world.h : -world.rem * (1 + random() * 3),
      z,
      w: long * between(0.4, 0.62, random()),
      h: long,
      angle: random() * PI,
      turn: random() * PI * 2,
      pace: between(1.6, 4.6, random()),
      sway: between(0.7, 1.7, random()),
      phase: random() * PI * 2,
      vx: 0,
      vy: 0,
      kind: random() < 0.74 ? 0 : random() < 0.55 ? 1 : 2,
      wait: 0,
      age: anywhere ? 0 : 1,
    };
    if (anywhere && start) {
      const [dx, dy] = [piece.x - start.x, piece.y - start.y];
      const far = max(1, hypot(dx, dy));
      piece.wait = far / (world.rem * WAVE);
      piece.vx = (dx / far) * world.rem * 30;
      piece.vy = (dy / far) * world.rem * 30;
    }
    return piece;
  };
  const pieces = Array.from({ length: wanted() }, () => make(true));
  return {
    step(dt: number) {
      time += dt;
      const target = Math.round(wanted() * share);
      if (pieces.length > target) pieces.length = target;
      while (pieces.length < target) pieces.push(make(false));
      const calmer = exp(-2.1 * dt);
      const near = world.rem * 7;
      const { mouse } = world;
      for (const p of pieces) {
        if (p.wait > 0) {
          p.wait -= dt;
          continue;
        }
        p.age += dt;
        const [dx, dy] = [p.x - mouse.x, p.y - mouse.y];
        const far = dx * dx + dy * dy;
        if (far < near * near) {
          const push = (1 - far / (near * near)) * dt * 5;
          p.vx += mouse.vx * push;
          p.vy += mouse.vy * push;
        }
        p.vx *= calmer;
        p.vy *= calmer;
        p.turn += p.pace * dt;
        p.angle += sin(time * p.sway + p.phase) * dt * 0.8;
        p.y += (world.rem * between(1.3, 3.1, p.z) * (0.75 + 0.25 * abs(sin(p.turn))) + p.vy) * dt;
        p.x += (world.wind * 0.6 + sin(time * p.sway + p.phase) * world.rem * 1.5 + p.vx) * dt;
        if (p.y > world.h + p.h) Object.assign(p, make(false));
        else if (p.x < -p.h * 2) p.x += world.w + p.h * 3;
        else if (p.x > world.w + p.h * 2) p.x -= world.w + p.h * 3;
      }
    },
    scrolled(by: number) {
      for (const p of pieces) {
        p.y -= by * (0.1 + 0.26 * p.z);
        if (p.y < -world.rem * 5) p.y += world.h + world.rem * 6;
        else if (p.y > world.h + p.h) p.y -= world.h + world.rem * 6;
      }
    },
    less: () => void (share = max(0.35, share * 0.7)),
    resized(w: number, h: number) {
      for (const p of pieces) {
        p.x *= world.w / max(1, w);
        p.y *= world.h / max(1, h);
      }
    },
    draw(c: CanvasRenderingContext2D) {
      for (const p of pieces) {
        if (p.wait > 0) continue;
        const open = abs(cos(p.turn));
        c.globalAlpha = min(1, p.age * 2.2) * between(0.55, 0.95, p.z) * strengthAt(p.y, world);
        c.fillStyle = METALS[p.kind][min(5, (open * 6) | 0)];
        c.translate(p.x, p.y);
        c.rotate(p.angle);
        c.fillRect((-p.w * max(0.12, open)) / 2, -p.h / 2, p.w * max(0.12, open), p.h);
        c.setTransform(world.ratio, 0, 0, world.ratio, 0, 0);
      }
      c.globalAlpha = 1;
    },
  };
}

/* ───────────── fireworks ───────────── */

/** Sparks that fly alike. Their way is known from the start, so the glowing trail behind each one is just its way a moment ago. */
type Sparks = { color: number; /** Speed to the right and down, one pair for each spark. */ speeds: Float32Array; drag: number; life: number; /** How long a trail glows, in seconds. */ tail: number; thick: number };
type Burst = { x: number; y: number; age: number; color: number; size: number; sparks: Sparks[] };
type Rocket = { x: number; from: number; to: number; lean: number; age: number; time: number };

const FIRE = ["255 208 92", "255 244 214", "255 138 172", "184 156 255", "255 178 66"];
/** A trail has this many parts, each weaker than the one before it. */
const PARTS = 5;

export function createFireworks(world: World) {
  const flashes = FIRE.map((color) => spot(96, color, 0.12, 0.8));
  const heads = FIRE.map((color) => spot(16 * world.ratio, color, 0.35));
  let rockets: Rocket[] = [];
  let bursts: Burst[] = [];
  let next = between(2, 5, random());
  let waiting = 0;

  /** Over the board, or over the landscape. Never where people read. */
  const place = (): { from: number; to: number } | undefined => {
    if (world.scene < world.h * 0.86) return { from: min(world.h, world.scene + world.rem * 9), to: between(max(world.rem * 4, world.scene - world.rem * 5), world.scene + world.rem * 3, random()) };
    if (world.edge > 0) return { from: min(world.h, world.board), to: between(world.rem * 3, max(world.rem * 6, world.board * 0.48), random()) };
  };
  const launch = () => {
    const at = place();
    if (at) rockets.push({ x: between(0.08, 0.92, random()) * world.w, ...at, lean: (random() - 0.5) * world.rem * 5, age: 0, time: between(0.6, 0.9, random()) });
  };
  const some = (count: number, color: number, power: number, speed: (i: number) => number, rest: Partial<Sparks> & { angle?: (i: number) => number; flat?: number } = {}): Sparks => {
    const { angle = () => random() * PI * 2, flat = 1, ...set } = rest;
    const speeds = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const [a, v] = [angle(i), power * speed(i)];
      speeds[i * 2] = cos(a) * v;
      speeds[i * 2 + 1] = sin(a) * v * flat;
    }
    return { color, speeds, drag: 1.9, life: 1.5, tail: 0.26, thick: world.rem * 0.1, ...set };
  };
  const burst = (x: number, y: number) => {
    const kind = random();
    const color = (random() * FIRE.length) | 0;
    const power = world.rem * between(12, 19, random());
    const sparks =
      kind < 0.36
        ? // Long golden threads that hang in the air.
          [some(54, 0, power, () => between(0.35, 1, random() ** 0.6), { drag: 1.5, life: 2.5, tail: 0.75, thick: world.rem * 0.085 }), some(18, 1, power, () => random() * 0.6, { life: 1.4 })]
        : kind < 0.62
          ? // A ring with a bright heart, seen from the side.
            [some(48, color, power, () => 0.95, { angle: (i) => (i / 48) * PI * 2, flat: between(0.5, 1, random()), life: 1.45 }), some(22, 1, power, () => 0.42 * random(), { life: 1.1 })]
          : // A ball in two colors.
            [some(56, color, power, () => between(0.62, 1, random() ** 0.5)), some(34, 1, power, () => random() ** 0.6 * 0.66, { life: 1.25 })];
    bursts.push({ x, y, age: 0, color, size: power * 0.8, sparks });
  };

  return {
    /** A few at once: when the style is turned on, and at midnight. */
    show(count: number) {
      waiting = max(waiting, count);
      next = 0.1;
    },
    step(dt: number) {
      next -= dt;
      if (next <= 0) {
        launch();
        if (waiting > 0) waiting--;
        next = waiting ? between(0.16, 0.46, random()) : between(4.5, 10, random());
      }
      for (const r of rockets) {
        r.age += dt;
        if (r.age >= r.time) burst(r.x + r.lean, r.to);
      }
      rockets = rockets.filter((r) => r.age < r.time);
      for (const b of bursts) b.age += dt;
      bursts = bursts.filter((b) => b.sparks.some((s) => b.age < s.life));
    },
    draw(c: CanvasRenderingContext2D) {
      if (!rockets.length && !bursts.length) return;
      c.globalCompositeOperation = "lighter";
      c.lineCap = "round";
      for (const r of rockets) {
        const p = 1 - (1 - r.age / r.time) ** 2;
        const back = max(0, p - 0.2);
        const at = (share: number) => [r.x + r.lean * share, between(r.from, r.to, share)] as const;
        const [x, y] = at(p);
        const trail = c.createLinearGradient(...at(back), x, y + 0.01);
        trail.addColorStop(0, "rgb(255 188 82 / 0)");
        trail.addColorStop(1, "rgb(255 241 201 / 0.95)");
        c.globalAlpha = 1;
        c.strokeStyle = trail;
        c.lineWidth = world.rem * 0.14;
        c.beginPath();
        c.moveTo(...at(back));
        c.lineTo(x, y);
        c.stroke();
      }
      const fall = world.rem * 4.6;
      for (const b of bursts) {
        if (b.age < 0.5) {
          c.globalAlpha = (1 - b.age / 0.5) ** 2 * 0.85;
          const size = b.size * (0.5 + b.age);
          c.drawImage(flashes[b.color], b.x - size, b.y - size, size * 2, size * 2);
        }
        for (const s of b.sparks) {
          if (b.age >= s.life) continue;
          const old = b.age / s.life;
          const fade = 1 - old ** 2.4;
          // How far a speed of 1 has come after `t` seconds, and how far everything has sunk.
          const way = (t: number) => (1 - exp(-s.drag * t)) / s.drag;
          const sunk = (t: number) => (fall / s.drag) * (t - way(t));
          c.strokeStyle = `rgb(${FIRE[s.color]})`;
          for (let k = PARTS - 1; k >= 0; k--) {
            const to = max(0, b.age - (s.tail * k) / PARTS);
            const from = max(0, b.age - (s.tail * (k + 1)) / PARTS);
            if (to <= from) continue;
            const [w0, w1, s0, s1] = [way(from), way(to), b.y + sunk(from), b.y + sunk(to)];
            c.globalAlpha = fade * (1 - k / PARTS) ** 1.6;
            c.lineWidth = s.thick * (1 - (0.6 * k) / PARTS);
            c.beginPath();
            for (let i = 0; i < s.speeds.length; i += 2) {
              const [vx, vy] = [s.speeds[i], s.speeds[i + 1]];
              c.moveTo(b.x + vx * w0, s0 + vy * w0);
              c.lineTo(b.x + vx * w1, s1 + vy * w1);
            }
            c.stroke();
          }
          // The heads glow, and towards the end they flicker.
          const [w, y] = [way(b.age), b.y + sunk(b.age)];
          const open = min(1, b.age / 0.2);
          const r = world.rem * 0.3 * (1 - old * 0.6) * (0.35 + 0.65 * open);
          for (let i = 0; i < s.speeds.length; i += 2) {
            c.globalAlpha = fade * (0.25 + 0.7 * open) * (old > 0.55 && random() < 0.5 ? 0.15 : 1);
            c.drawImage(heads[s.color], b.x + s.speeds[i] * w - r, y + s.speeds[i + 1] * w - r, r * 2, r * 2);
          }
        }
      }
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
    },
  };
}
