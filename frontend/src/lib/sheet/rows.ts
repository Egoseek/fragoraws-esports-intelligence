import { fit, widthOf, type Ink, type Pen } from "./pen";

/** Two teams in one line: a rate on each side, and bars that grow from the middle. */

type Sides<T> = { us: T; them: T };
export type Value = { share: number | null; text: string };
/** With `parts` the bars count something and have that many pieces. */
export type Row = { label: string; parts?: Sides<number> } & Sides<Value>;

export type RowLook = { left: number; right: number; bar: number; gap: number; h: number; track: string; us: string; them: string; value: Ink; label: Ink };

/** One comparison. `y` is the line of the text. */
export function row(pen: Pen, r: Row, y: number, look: RowLook) {
  const { left, right, bar, gap, h, value, label } = look;
  const middle = (left + right) / 2;
  const top = y - value.size * 0.355 - h / 2;
  pen.text(r.us.text, left, y, value);
  pen.text(r.label, middle, y, { ...label, ...fit(r.label, [label.face, "figure"], label.size, 2 * gap - label.size), align: "center" });
  pen.text(r.them.text, right, y, { ...value, align: "right" });
  for (const who of ["us", "them"] as const) {
    const n = r.parts?.[who] ?? 1;
    const between = n > 1 ? h * 0.26 : 0;
    const part = (bar - (n - 1) * between) / n;
    const full = (r[who].share ?? 0) * n;
    for (let i = 0; i < n; i++) {
      const from = gap + i * (part + between);
      const draw = (share: number, color: string) => pen.rect(who === "us" ? middle - from - part * share : middle + from, top, part * share, h, color);
      draw(1, look.track);
      const filled = Math.min(1, Math.max(0, full - i));
      if (filled > 0.001) draw(filled, who === "us" ? look.us : look.them);
    }
  }
}

/** A square in the color of each team and its name, from the right edge on. */
export function legend(pen: Pen, names: Sides<string>, right: number, y: number, ink: Ink, colors: Sides<string>) {
  const [square, between] = [ink.size * 1.05, ink.size * 1.6];
  let x = right - widthOf(names.us, ink) - widthOf(names.them, ink) - 2 * square - between;
  for (const who of ["us", "them"] as const) {
    pen.rect(x, y - ink.size * 0.68, ink.size * 0.64, ink.size * 0.64, colors[who]);
    pen.text(names[who], x + square, y, ink);
    x += square + widthOf(names[who], ink) + between;
  }
}
