/** Small pictures that are drawn once and then many times a second: a flake, a crystal, a light. */
export type Picture = HTMLCanvasElement;

/** `size` in pixels of the screen. The drawing has its middle at 0, 0 and reaches to 1 on every side. */
function picture(size: number, draw: (c: CanvasRenderingContext2D) => void): Picture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.max(2, Math.ceil(size));
  const c = canvas.getContext("2d");
  if (c) {
    c.scale(canvas.width / 2, canvas.height / 2);
    c.translate(1, 1);
    draw(c);
  }
  return canvas;
}

/** A round spot that gets weaker to its edge. `core` is the part in the middle with the full strength. */
export const spot = (size: number, color: string, core = 0.3, strength = 1) =>
  picture(size, (c) => {
    const light = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    light.addColorStop(0, `rgb(${color} / ${strength})`);
    light.addColorStop(core, `rgb(${color} / ${strength * 0.86})`);
    light.addColorStop((1 + core) / 2, `rgb(${color} / ${strength * 0.3})`);
    light.addColorStop(1, `rgb(${color} / 0)`);
    c.fillStyle = light;
    c.fillRect(-1, -1, 2, 2);
  });

/** A crystal of snow: six arms with branches. Each branch is [where on the arm, how long]. */
export const crystal = (size: number, color: string, branches: readonly (readonly [number, number])[], heart: number) =>
  picture(size, (c) => {
    c.strokeStyle = c.fillStyle = `rgb(${color})`;
    c.lineCap = "round";
    c.lineWidth = Math.max(0.1, 2.2 / size);
    for (let arm = 0; arm < 6; arm++) {
      c.rotate(Math.PI / 3);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(0, -0.92);
      for (const [at, long] of branches) {
        const [x, y] = [long * Math.sin(Math.PI / 3), long * Math.cos(Math.PI / 3)];
        c.moveTo(-x, -at - y);
        c.lineTo(0, -at);
        c.lineTo(x, -at - y);
      }
      c.stroke();
    }
    c.beginPath();
    for (let i = 0; i < 6; i++) c.lineTo(heart * Math.cos((i * Math.PI) / 3), heart * Math.sin((i * Math.PI) / 3));
    c.closePath();
    c.fill();
  });

export const CRYSTALS = [
  { branches: [[0.4, 0.3], [0.64, 0.22]], heart: 0.16 },
  { branches: [[0.3, 0.22], [0.52, 0.34], [0.74, 0.16]], heart: 0.1 },
  { branches: [[0.56, 0.32]], heart: 0.26 },
] as const;

/** One bulb of the string of lights, hanging down from 0, -1. Lit, or dark. */
export const bulb = (size: number, color: string, dark: string, lit: boolean) =>
  picture(size, (c) => {
    c.fillStyle = "#1d3d2c";
    c.fillRect(-0.17, -1, 0.34, 0.42);
    c.beginPath();
    c.moveTo(-0.2, -0.6);
    c.bezierCurveTo(-0.56, -0.2, -0.5, 0.62, 0, 0.94);
    c.bezierCurveTo(0.5, 0.62, 0.56, -0.2, 0.2, -0.6);
    c.closePath();
    if (lit) {
      const glass = c.createRadialGradient(-0.06, 0.1, 0.02, 0, 0.12, 0.8);
      glass.addColorStop(0, "#ffffff");
      glass.addColorStop(0.36, `rgb(${color})`);
      glass.addColorStop(1, `rgb(${color})`);
      c.fillStyle = glass;
    } else c.fillStyle = dark;
    c.fill();
    c.fillStyle = "rgb(255 255 255 / 0.55)";
    c.beginPath();
    c.ellipse(-0.18, -0.06, 0.07, 0.2, 0.2, 0, Math.PI * 2);
    c.fill();
  });
