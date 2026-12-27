import { simulatedWins, type Analysis } from "../../analysis/data";
import type { Content } from "./content";
import { BLUE, mix, ORANGE } from "../parts";

/** The colors of the possible results, from our clearest win to theirs. The strip below the picture has the same ones. */
export function scoreColors(scores: { who: "us" | "them" }[], lighter: (color: string, step: number) => string): string[] {
  const [us, them] = (["us", "them"] as const).map((who) => scores.filter((s) => s.who === who).length);
  return scores.map((s, i) => (s.who === "us" ? lighter(BLUE, i / Math.max(1, us)) : lighter(ORANGE, (scores.length - 1 - i) / Math.max(1, them))));
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * The light in the picture is made of the analysis itself. Every line is one map that a team played and every light on
 * it a round that it won. They run into a ball with one point for each simulated match. The points lie evenly on the
 * ball, so the straight cut between the colors stands exactly where the chance is.
 *
 * `c` has the units of the sheet. `sharp` is how many pixels one unit has.
 */
export function drawLight(c: CanvasRenderingContext2D, a: Analysis, content: Content, box: { x: number; y: number; w: number; h: number }, ball: { x: number; y: number; r: number }, sharp: number) {
  const layer = document.createElement("canvas");
  layer.width = Math.ceil(box.w * sharp);
  layer.height = Math.ceil(box.h * sharp);
  const l = layer.getContext("2d")!;
  l.setTransform(sharp, 0, 0, sharp, -box.x * sharp, -box.y * sharp);
  l.globalCompositeOperation = "lighter";
  l.lineCap = "butt";

  /* ── the streams ── */
  a.logs.forEach((log, side) => {
    const [color, out] = side ? [ORANGE, 1] : [BLUE, -1];
    const n = log.maps.length;
    log.maps.forEach((map, i) => {
      const place = n > 1 ? i / (n - 1) : 0.5;
      const angle = (place - 0.5) * 2.1;
      const from = { x: side ? box.x + box.w + 24 : box.x - 24, y: box.y - box.h * 0.12 + place * box.h * 1.24 };
      const to = { x: ball.x + out * Math.cos(angle) * ball.r * 1.04, y: ball.y + Math.sin(angle) * ball.r * 1.04 };
      const [b1, b2] = [
        { x: from.x + (to.x - from.x) * 0.5, y: from.y },
        { x: from.x + (to.x - from.x) * 0.62, y: to.y + (to.y - ball.y) * 0.55 },
      ];
      const at = (t: number) => {
        const [p, q] = [1 - t, 3 * t * (1 - t)];
        return [p ** 3 * from.x + q * p * b1.x + q * t * b2.x + t ** 3 * to.x, p ** 3 * from.y + q * p * b1.y + q * t * b2.y + t ** 3 * to.y] as const;
      };
      const line = (t0: number, t1: number, width: number, alpha: number, tone: string) => {
        l.globalAlpha = alpha;
        l.strokeStyle = tone;
        l.lineWidth = width;
        l.beginPath();
        const steps = Math.max(2, Math.ceil((t1 - t0) * 26));
        for (let k = 0; k <= steps; k++) l[k ? "lineTo" : "moveTo"](...at(t0 + ((t1 - t0) * k) / steps));
        l.stroke();
      };
      line(0, 1, 0.9, 0.2, color);
      const rounds = [...map.rounds];
      rounds.forEach((letter, k) => {
        const won = letter === "A" || letter === "D";
        const t = k / rounds.length;
        // Wide and quiet at the edge, thin and bright at the ball.
        line(t + 0.004, t + 0.72 / rounds.length, 3 - 1.9 * t, won ? 0.32 + 0.6 * t : 0.07, won ? mix(color, "#ffffff", 0.5 * t ** 2) : color);
      });
    });
  });

  /* ── the ball ── */
  l.globalAlpha = 1;
  l.globalCompositeOperation = "source-over";
  const dark = l.createRadialGradient(ball.x, ball.y, 0, ball.x, ball.y, ball.r * 1.3);
  dark.addColorStop(0, "rgb(8 9 11 / 0.96)");
  dark.addColorStop(0.76, "rgb(8 9 11 / 0.9)");
  dark.addColorStop(1, "rgb(8 9 11 / 0)");
  l.fillStyle = dark;
  l.fillRect(box.x, box.y, box.w, box.h);
  l.globalCompositeOperation = "lighter";

  const s = a.simulation?.available ? a.simulation : undefined;
  const tones = s ? scoreColors(content.chance!.scores, (color, step) => mix(color, "#ffffff", step * 0.62)) : [BLUE, ORANGE];
  // Without a simulation the ball has one point for each round, in the color of its team.
  const groups = s ? s.results.map((r) => r.matches) : a.logs.map((log) => log.maps.reduce((sum, m) => sum + m.rounds.length, 0));
  const count = groups.reduce((sum, g) => sum + g, 0);
  const points = Array.from({ length: count }, (_, i) => {
    const up = 1 - (2 * (i + 0.5)) / count;
    const [ring, turn] = [Math.sqrt(1 - up * up), i * GOLDEN];
    const [x, z] = [Math.cos(turn) * ring, Math.sin(turn) * ring];
    // Turned a little, so that the pattern does not look like a target.
    const [x1, y1] = [x * Math.cos(0.5) - up * Math.sin(0.5), x * Math.sin(0.5) + up * Math.cos(0.5)];
    return [x1, y1 * Math.cos(0.6) - z * Math.sin(0.6), y1 * Math.sin(0.6) + z * Math.cos(0.6)] as const;
  }).sort((p, q) => p[0] - q[0]);
  let first = 0;
  const size = ball.r * 0.0125 * Math.sqrt(10_000 / Math.max(1500, count));
  groups.forEach((group, g) => {
    l.fillStyle = tones[g];
    for (const [x, y, z] of points.slice(first, first + group)) {
      const near = (z + 1) / 2;
      const w = size * (0.7 + 0.7 * near);
      l.globalAlpha = 0.16 + 0.74 * near ** 1.4;
      l.fillRect(ball.x + x * ball.r - w / 2, ball.y + y * ball.r - w / 2, w, w);
    }
    first += group;
  });
  l.globalAlpha = 1;

  /* ── the ring of the machine, and the seam ── */
  l.strokeStyle = "#c8ff2e";
  for (let i = 0; i < 90; i++) {
    const angle = (i / 90) * Math.PI * 2;
    const long = i % 15 === 0;
    l.globalAlpha = long ? 1 : 0.8;
    l.lineWidth = long ? 2.4 : 1.5;
    l.beginPath();
    for (const r of [1.17, long ? 1.24 : 1.21]) l[r === 1.17 ? "moveTo" : "lineTo"](ball.x + Math.cos(angle) * ball.r * r, ball.y + Math.sin(angle) * ball.r * r);
    l.stroke();
  }
  if (s) {
    const x = ball.x + (2 * (simulatedWins(s).us / s.matches) - 1) * ball.r;
    const half = Math.sqrt(1 - ((x - ball.x) / ball.r) ** 2) * ball.r;
    l.globalAlpha = 1;
    l.fillStyle = "#ffffff";
    l.fillRect(x - 1.1, ball.y - half - ball.r * 0.06, 2.2, 2 * half + ball.r * 0.12);
  }

  /* ── on the sheet, with a glow around everything bright ── */
  c.save();
  c.beginPath();
  c.rect(box.x, box.y, box.w, box.h);
  c.clip();
  c.globalCompositeOperation = "lighter";
  c.imageSmoothingQuality = "high";
  for (const [part, alpha] of [
    [7, 0.5],
    [22, 0.62],
  ]) {
    c.globalAlpha = alpha;
    c.drawImage(soften(layer, part * sharp), box.x, box.y, box.w, box.h);
  }
  c.globalAlpha = 1;
  c.drawImage(layer, box.x, box.y, box.w, box.h);
  c.restore();
}

/** A blurred copy: made very small in steps, and big again. Not every browser can blur a canvas. */
function soften(from: HTMLCanvasElement, times: number): HTMLCanvasElement {
  const resized = (last: HTMLCanvasElement, scale: number, moved: number[]) => {
    const next = document.createElement("canvas");
    next.width = Math.max(2, Math.round(last.width * scale));
    next.height = Math.max(2, Math.round(last.height * scale));
    const n = next.getContext("2d")!;
    n.imageSmoothingQuality = "high";
    moved.forEach((by, i) => {
      n.globalAlpha = 1 / (i + 1);
      n.drawImage(last, by, by, next.width, next.height);
    });
    return next;
  };
  let last = from;
  for (let left = times; left > 1; left /= 2) last = resized(last, 1 / Math.min(2, left), [0]);
  // The mean of two copies, one of them moved a little: without it the squares of the small picture would show.
  for (let i = 0; i < 2; i++) last = resized(last, 2, [0, 1]);
  return last;
}
