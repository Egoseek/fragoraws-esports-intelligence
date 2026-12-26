import { ABOVE, BELOW, createEdge } from "./edge";
import { createDust, createFireworks, createPaper, createSnow, type World } from "./sky";
import { lastSwitch } from "./store";

/** The hint at the button has opened after this time, and nothing moves on the screen. */
const QUIET = 380;
/** Between two steps, so that the mouse is never slow. */
const PAUSE = 130;

let done = false;

/**
 * The first time that a computer draws something of a new kind, its graphics driver needs a part of a second to get
 * ready, and everything stands still for that long. So each kind is drawn once, unseen and small, while the reader
 * has the mouse on the button. The season then comes smoothly. It ends early when the button is pressed.
 */
export function warmUp() {
  if (done) return;
  done = true;
  const place = document.createElement("div");
  place.className = "season-warm";
  place.ariaHidden = "true";
  const canvas = (h: number) => {
    const made = document.createElement("canvas");
    [made.width, made.height] = [420, h];
    place.append(made);
    return made;
  };
  const world: World = { w: 420, h: 320, rem: 16, ratio: 1, edge: 40, board: 320, scene: Infinity, wind: 0, mouse: { x: -999, y: -999, vx: 0, vy: 0 } };
  const sky = (make: () => { step: (dt: number) => void; draw: (c: CanvasRenderingContext2D) => void }, steps: number) => () => {
    const part = make();
    for (let i = 0; i < steps; i++) part.step(0.05);
    const c = canvas(320).getContext("2d");
    if (c) part.draw(c);
  };
  const steps = [
    ...["header", "spread", "snow"].map((name) => () => place.append(Object.assign(document.createElement("i"), { className: name }))),
    () => {
      const strip = createEdge(canvas(60), false);
      strip.resize(420, (ABOVE + BELOW) * 16, 16, 1);
      strip.paint(0, true);
    },
    sky(() => createSnow(world, 1, undefined, () => {}), 6),
    sky(() => createPaper(world, 1, undefined), 6),
    sky(() => {
      const dust = createDust(world, "255 255 255");
      dust.add(9, () => ({ x: 200, y: 100 }));
      return dust;
    }, 2),
    // Far enough for a rocket to rise and to burst.
    sky(() => {
      const fire = createFireworks(world);
      fire.show(4);
      return fire;
    }, 26),
  ];
  const before = lastSwitch();
  const next = () => {
    const step = lastSwitch() === before ? steps.shift() : undefined;
    step?.();
    window.setTimeout(step ? next : () => place.remove(), PAUSE);
  };
  window.setTimeout(() => {
    document.body.append(place);
    next();
  }, QUIET);
}
