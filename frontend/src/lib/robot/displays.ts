import type { Picture, Quad } from "./film";

/**
 * Writes on the robot: words in both eyes, and a line on its chest. The places come from the picture of the film that
 * is on the screen, so the words turn with the head, get narrow with it, and vanish when the eyes blink.
 *
 * This is adapter/displays.mjs from the robot's files, with a few additions: it does not wipe the canvas (two films can
 * lie on each other for a moment), a line of light writes the words and takes them away again, and on a small screen the
 * line on the chest is larger.
 */
export const LIME = "#bbff27";
export const WARM = "#ff9361";

export type Eyes = {
  left: string;
  right: string;
  /** A line of light goes over both lenses. It has written so much of the words, from 0 to 1… */
  written: number;
  /** …and later it takes them away again, from 0 to 1. */
  gone: number;
};

export type Shown = {
  eyes?: Eyes;
  chest?: {
    text: string;
    /** The part of the work that is done, from 0 to 1. Without it there is no bar. */
    part?: number;
    /** How well the display can be seen, from 0 to 1. */
    seen: number;
  };
  /** The strength of everything. */
  alpha: number;
  /** Seconds for the small bars on the chest. They stand still in a pause. */
  clock: number;
  color: string;
  font: string;
  /** The film is small on this screen. */
  small?: boolean;
};

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Draws on a flat part of the robot as if it were a sheet of this size, with 0, 0 in its middle. */
function onPart(c: CanvasRenderingContext2D, [a, b, d, e]: Quad, width: number, height: number, draw: () => void) {
  const [sx, sy] = [0.5 / width, 0.5 / height];
  c.save();
  c.transform((b[0] + d[0] - a[0] - e[0]) * sx, (b[1] + d[1] - a[1] - e[1]) * sx, (d[0] + e[0] - a[0] - b[0]) * sy, (d[1] + e[1] - a[1] - b[1]) * sy, (a[0] + b[0] + d[0] + e[0]) / 4, (a[1] + b[1] + d[1] + e[1]) / 4);
  draw();
  c.restore();
}

/** A plate with cut corners. */
function plate(c: CanvasRenderingContext2D, w: number, h: number, cut: number) {
  c.beginPath();
  c.moveTo(cut - w, -h);
  c.lineTo(w - cut, -h);
  c.lineTo(w, cut - h);
  c.lineTo(w, h - cut);
  c.lineTo(w - cut, h);
  c.lineTo(cut - w, h);
  c.lineTo(-w, h - cut);
  c.lineTo(-w, cut - h);
  c.closePath();
}

function label(c: CanvasRenderingContext2D, text: string, size: number, room: number, y: number, { color, font }: Shown) {
  c.font = `condensed 700 ${size}px ${font}`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = color;
  c.fillText(text, 0, y, room);
}

/** Half the size of the display in an eye. */
const LENS = { w: 32.5, h: 16.25 };

function drawEye(c: CanvasRenderingContext2D, text: string, { written, gone }: Eyes, shown: Shown) {
  const { color } = shown;
  const place = (p: number) => LENS.w * (2 * p - 1);
  const [from, to] = [place(gone), place(written)];
  if (to - from > 0.5) {
    c.save();
    c.beginPath();
    c.rect(from - (gone ? 0 : 4), -LENS.h - 4, to - from + (gone ? 4 : 8), LENS.h * 2 + 8);
    c.clip();
    plate(c, LENS.w, LENS.h, 5);
    c.fillStyle = "#071006";
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = 1.25;
    c.stroke();
    c.clip();
    c.shadowColor = color;
    // It is not scaled with the drawing, so it is given in pixels of the canvas.
    c.shadowBlur = Math.max(1, 2 * c.getTransform().a);
    label(c, text, 23, 54, 0.7, shown);
    c.restore();
  }
  // The line of light.
  const line = gone > 0 ? from : to;
  if ((written < 1 || gone > 0) && gone < 1) {
    c.save();
    plate(c, LENS.w, LENS.h, 5);
    c.clip();
    const light = c.createLinearGradient(line - 11, 0, line + 4, 0);
    light.addColorStop(0, "rgb(187 255 39 / 0)");
    light.addColorStop(0.7, "rgb(187 255 39 / 0.55)");
    light.addColorStop(0.8, "rgb(244 255 214 / 1)");
    light.addColorStop(1, "rgb(187 255 39 / 0)");
    c.fillStyle = light;
    c.fillRect(line - 11, -LENS.h, 15, LENS.h * 2);
    c.restore();
  }
}

function drawChest(c: CanvasRenderingContext2D, { text, part }: NonNullable<Shown["chest"]>, shown: Shown) {
  const { clock, small } = shown;
  plate(c, 119, 31, 10);
  c.fillStyle = "rgb(1 6 9 / 0.78)";
  c.fill();
  c.clip();
  if (!small)
    for (const side of [-1, 1]) {
      c.fillStyle = side < 0 ? "#3baaff" : "#ff823e";
      for (let i = 0; i < 4; i++) {
        const high = 4 + 7 * (0.5 + 0.5 * Math.sin(clock * 8 + side * i * 1.4));
        c.fillRect(side * (111 - 4.7 * i) - 1.5, -high, 3, 2 * high);
      }
    }
  const y = part === undefined ? 0 : -3;
  label(c, text, small ? 38 : 25, small ? 214 : 175, small ? y + 1 : y, shown);
  if (part === undefined) return;
  const [wide, low, high] = small ? [204, 20, 4] : [164, 18, 2.4];
  c.globalAlpha *= 0.16;
  c.fillRect(-wide / 2, low, wide, high);
  c.globalAlpha /= 0.16;
  c.fillRect(-wide / 2, low, wide * clamp(part), high);
}

/** `c` must already count in pixels of the film. */
export function drawDisplays(c: CanvasRenderingContext2D, picture: Picture, shown: Shown) {
  const { eyes, chest, alpha } = shown;
  // The words vanish a little before the lids are closed.
  const seen = alpha * clamp((picture.open - 0.24) / 0.68);
  if (eyes && seen > 0.001)
    [eyes.left, eyes.right].forEach((text, i) => {
      if (!text) return;
      onPart(c, picture.eyes[i], 64, 33, () => {
        c.globalAlpha = seen;
        drawEye(c, text, eyes, shown);
      });
    });
  if (chest?.text && chest.seen * alpha > 0.001)
    onPart(c, picture.chest, 238, 64, () => {
      c.globalAlpha = alpha * chest.seen;
      drawChest(c, chest, shown);
    });
}
