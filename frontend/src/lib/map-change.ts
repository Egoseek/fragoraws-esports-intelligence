/**
 * How the drawing of a map changes from one choice to another, for example from both sides to defense. A ring of light
 * runs over the map from the spawn of that side. Where it passes, the marks of the old choice go and the new ones come:
 * a new shot leaves the shooter and flies to the victim. Marks that stay light up for a moment.
 *
 * All of it is drawn on a canvas between the floor of the map and its names. Up to 1,600 shots move here, too many to
 * move the marks of the page one by one. Those are hidden meanwhile, and at the end they stand in the same places.
 */
import { INK, MAP } from "./palette";

const RUN = 600; // milliseconds that a ring needs for the whole map
const TURN = 260; // milliseconds that one mark needs to come or to go
const SLOWS = 1.35; // a ring starts a little faster than it ends

/** How strong the lines and the dots of a map are. The page draws them in the same way. */
export const LINE_OPACITY = 0.38;
export const DOT_OPACITY = 0.88;

/** In drawing units. `end` is the other end of its line. */
export type Mark = { x: number; y: number; r: number; color: string; end?: { x: number; y: number } };
/** `heat` is a smooth picture as large as the drawing, below the marks. The same `id` means that it looks the same. */
export type Picture = { marks: Mark[]; heat: { id: string; canvas: HTMLCanvasElement } | null };
/** Where a ring starts. Marks in its color wait for it, all others change with the first ring that reaches them. */
export type Wave = { x: number; y: number; color: string };
/** The size on the screen, the size of the drawing, and the floor of the map in it. */
export type View = { width: number; height: number; W: number; H: number; floor: { d: string; x: number; y: number; scale: number } | null };

/** How much of a mark is there: its line from `tail` to `head`, as shares of the way, and the size of its dot. */
type Presence = { tail: number; head: number; size: number };
const HERE: Presence = { tail: 0, head: 1, size: 1 };
const COMING: Presence = { tail: 0, head: 0, size: 0 };
const GONE: Presence = { tail: 1, head: 1, size: 0 };

type Item = Mark & { from: Presence; now: Presence; to: Presence; /** When a ring reaches it. */ at: number };

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, share: number) => a + (b - a) * share;
/** A color like #12abbd with an opacity. */
const see = (color: string, opacity: number) =>
  color +
  Math.round(clamp(opacity) * 255)
    .toString(16)
    .padStart(2, "0");

/** The changes of one drawing. `onMove` tells when the canvas shows the marks instead of the page. */
export function mapChange(canvas: HTMLCanvasElement, onMove: (moving: boolean) => void) {
  const c = canvas.getContext("2d")!;
  let items = new Map<string, Item>();
  let picture: Picture | null = null;
  let view: View | null = null;
  let floor: Path2D | null = null;
  let waves: (Wave & { reach: number })[] = [];
  let old: HTMLCanvasElement | null = null; // the smooth picture that goes
  let px = 1; // drawing units per screen pixel
  let time = 0; // since the start of this change
  let frame = 0;
  let timer = 0;

  const radius = (w: { reach: number }, t: number) => w.reach * (1 - (1 - clamp(t / RUN)) ** SLOWS);
  /** When a ring is so far from its start. */
  const reaches = (w: { reach: number }, distance: number) => RUN * (1 - (1 - clamp(distance / w.reach)) ** (1 / SLOWS));

  /** The new smooth picture lies inside the rings, the old one outside. */
  function heat(to: CanvasRenderingContext2D) {
    const { W, H } = view!;
    to.save();
    if (floor) to.clip(floor, "evenodd");
    if (old) to.drawImage(old, 0, 0, W, H);
    to.beginPath();
    for (const w of waves) {
      to.moveTo(w.x, w.y);
      to.arc(w.x, w.y, radius(w, time), 0, 2 * Math.PI);
    }
    to.clip();
    to.fillStyle = MAP.floor;
    to.fillRect(0, 0, W, H);
    if (picture?.heat) to.drawImage(picture.heat.canvas, 0, 0, W, H);
    to.restore();
  }

  function rings() {
    const left = 1 - clamp((time / RUN - 0.6) / 0.4);
    if (!left) return;
    c.save();
    c.globalCompositeOperation = "lighter";
    for (const w of waves) {
      const r = radius(w, time);
      const light = (wide: number, opacity: number) => {
        const g = c.createRadialGradient(w.x, w.y, Math.max(0, r - wide * px), w.x, w.y, r);
        g.addColorStop(0, see(w.color, 0));
        g.addColorStop(1, see(w.color, opacity * left));
        g.addColorStop(1, see(w.color, 0));
        return g;
      };
      c.save();
      if (floor) c.clip(floor, "evenodd");
      c.beginPath();
      c.arc(w.x, w.y, r, 0, 2 * Math.PI);
      c.fillStyle = light(110, 0.3);
      c.fill();
      c.strokeStyle = see(w.color, 0.95 * left);
      c.lineWidth = 1.75 * px;
      c.stroke();
      c.restore();
      // The walls light up behind it.
      if (!floor) continue;
      c.strokeStyle = light(190, 1);
      c.lineWidth = 2 * px;
      c.stroke(floor);
    }
    c.restore();
  }

  function line({ x, y, end }: Item, tail: number, head: number, opacity: number, width: number) {
    const [dx, dy] = [end!.x - x, end!.y - y];
    c.globalAlpha = opacity;
    c.lineWidth = width * px;
    c.beginPath();
    c.moveTo(x + dx * tail, y + dy * tail);
    c.lineTo(x + dx * head, y + dy * head);
    c.stroke();
  }

  /** The dot of a mark comes first, then its shot flies. */
  function move(item: Item): number {
    const q = clamp((time - item.at) / TURN);
    const { from, to } = item;
    item.now = !q ? from : q === 1 ? to : { tail: mix(from.tail, to.tail, q * q), head: mix(from.head, to.head, clamp((q - 0.2) / 0.8)), size: mix(from.size, to.size, clamp(q * 1.6)) };
    return Math.sin(Math.PI * q);
  }

  function marks() {
    const light = new Map<Item, number>();
    for (const item of items.values()) {
      light.set(item, move(item));
      if (!item.end || item.now.head <= item.now.tail) continue;
      c.strokeStyle = item.color;
      line(item, item.now.tail, item.now.head, LINE_OPACITY, 1.2);
    }
    for (const [item, flash] of light) {
      const { tail, head } = item.now;
      if (!item.end || head <= tail || flash < 0.01 || item.to === GONE) continue;
      const flies = item.from.head < 1;
      c.strokeStyle = item.color;
      line(item, flies ? Math.max(tail, head - 0.35) : tail, head, 0.6 * flash, flies ? 2 : 1.4);
    }
    c.strokeStyle = INK.surface;
    for (const [{ now, from, to, x, y, r, color }, flash] of light) {
      if (!now.size) continue;
      const pop = to === GONE ? 1 : 1 + flash * (from.size < 1 ? 0.6 : 0.35);
      c.lineWidth = px * now.size;
      c.beginPath();
      c.arc(x, y, r * now.size * pop, 0, 2 * Math.PI);
      c.globalAlpha = DOT_OPACITY;
      c.fillStyle = color;
      c.fill();
      c.globalAlpha = 1;
      c.stroke();
    }
  }

  function draw() {
    const { width, height, W, H } = view!;
    const sharp = canvas.width / width;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.setTransform(sharp / px, 0, 0, sharp / px, (sharp * (width - W / px)) / 2, (sharp * (height - H / px)) / 2);
    if (old || picture?.heat) {
      heat(c);
      if (floor) {
        c.strokeStyle = MAP.wall;
        c.lineWidth = 1.5 * px;
        c.stroke(floor);
      }
    }
    rings();
    marks();
  }

  function clear() {
    canvas.width = canvas.height = 0;
  }

  function stop() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = 0;
  }

  /** Everything is where it belongs, and the page shows it. */
  function rest() {
    stop();
    old = null;
    for (const [key, item] of items) {
      if (item.to === GONE) items.delete(key);
      else item.now = item.from = HERE;
    }
    onMove(false);
    // The browser may need a moment to unpack the smooth picture of the page.
    if (picture?.heat) timer = window.setTimeout(clear, 150);
    else clear();
  }

  function start(from: Wave[]) {
    const { width, height, W, H } = view!;
    waves = from.map((w) => ({ ...w, reach: 0.94 * Math.hypot(Math.max(w.x, W - w.x), Math.max(w.y, H - w.y)) }));
    let i = 0;
    for (const item of items.values()) {
      const own = waves.filter((w) => w.color === item.color);
      item.at = Math.min(...(own.length ? own : waves).map((w) => reaches(w, Math.hypot(item.x - w.x, item.y - w.y)))) + (i++ % 5) * 8;
    }
    const sharp = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * sharp);
    canvas.height = Math.round(height * sharp);
    c.lineJoin = "round";
    let begun = 0;
    const step = (now: number) => {
      begun ||= now;
      time = now - begun;
      if (time > RUN + TURN + 32) return rest();
      draw();
      frame = requestAnimationFrame(step);
    };
    // The first picture is the old one, so that nothing flashes before the rings start.
    time = 0;
    draw();
    onMove(true);
    frame = requestAnimationFrame(step);
  }

  return {
    stop,
    /** Shows a picture: with a ring for each wave, or at once when there is none or when the drawing has another size. */
    show(next: Picture, nextView: View, nextWaves: Wave[]) {
      const same = !!view && view.floor?.d === nextView.floor?.d && (["width", "height", "W", "H"] as const).every((k) => view![k] === nextView[k]);
      const styles = getComputedStyle(canvas);
      const coming = new Map<string, Item>();
      const names = new Map<string, number>();
      for (const mark of next.marks) {
        const color = mark.color.startsWith("var(") ? styles.getPropertyValue(mark.color.slice(4, -1)).trim() : mark.color;
        const name = [mark.x, mark.y, mark.end?.x, mark.end?.y, color].join();
        const count = (names.get(name) ?? 0) + 1;
        names.set(name, count);
        const now = items.get(name + "/" + count)?.now ?? COMING;
        coming.set(name + "/" + count, { ...mark, color, from: now, now, to: HERE, at: 0 });
      }
      const here = (key: string) => items.has(key) && items.get(key)!.to !== GONE;
      const differs = picture?.heat?.id !== next.heat?.id || [...coming.keys()].some((key) => !here(key)) || [...items.keys()].some((key) => here(key) && !coming.has(key));
      if (picture && same && !differs) return;

      const moves = !!picture && same && nextWaves.length > 0;
      const heatNow = !frame || !(old || picture?.heat) ? (picture?.heat?.canvas ?? null) : copy(view!, heat);
      stop();
      const going = [...items].filter(([key, item]) => !coming.has(key) && item.now !== COMING).map(([key, item]): [string, Item] => [key, { ...item, from: item.now, to: GONE }]);
      items = new Map([...going, ...coming]);
      old = heatNow;
      picture = next;
      view = nextView;
      px = 1 / Math.min(view.width / view.W, view.height / view.H);
      floor = null;
      if (view.floor) {
        const { d, x, y, scale } = view.floor;
        floor = new Path2D();
        floor.addPath(new Path2D(d), new DOMMatrix([scale, 0, 0, scale, x, y]));
      }
      if (moves) start(nextWaves);
      else rest();
    },
  };
}

export type MapChange = ReturnType<typeof mapChange>;

let warm = false;

/**
 * The first time that a computer draws something of a new kind, its graphics driver needs a part of a second to get
 * ready, and everything stands still for that long. So one small change is drawn unseen, as soon as the reader looks at
 * a map. The canvas for it lies in the place of the real one. Returns a function that ends it.
 */
export function warmUp(stage: HTMLCanvasElement): () => void {
  if (warm || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const canvas = document.createElement("canvas");
  canvas.className = stage.className;
  canvas.style.opacity = "0.004";
  let begun = false;
  const trial = mapChange(canvas, (moving) => {
    if (begun && !moving) canvas.remove();
    begun ||= moving;
  });
  let timer = 0;
  const near = new IntersectionObserver(
    ([{ isIntersecting }]) => {
      clearTimeout(timer);
      if (isIntersecting) timer = window.setTimeout(run, 500);
    },
    { threshold: 0.4 },
  );
  function run() {
    near.disconnect();
    const { clientWidth: width, clientHeight: height } = stage;
    if (warm || !width || !height) return;
    warm = true;
    stage.after(canvas);
    const shot = (x: number, color: string): Mark => ({ x, y: 50, r: 5, color, end: { x: x + 20, y: 80 } });
    const heat = (id: string) => ({ id, canvas: Object.assign(document.createElement("canvas"), { width: 100, height: 100 }) });
    const view = { width, height, W: 100, H: 100, floor: { d: "M10 10L90 20L80 90L20 80Z", x: 0, y: 0, scale: 1 } };
    trial.show({ marks: [shot(20, "#ffffff"), shot(40, "#ffffff")], heat: heat("a") }, view, []);
    trial.show({ marks: [shot(40, "#ffffff"), shot(60, "#ffffff")], heat: heat("b") }, view, [{ x: 50, y: 10, color: "#ffffff" }]);
  }
  near.observe(stage);
  return () => {
    clearTimeout(timer);
    near.disconnect();
    trial.stop();
    canvas.remove();
  };
}

/** What a part of the drawing shows at this moment, as a picture of its own. */
function copy({ W, H }: View, draw: (to: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  draw(canvas.getContext("2d")!);
  return canvas;
}
