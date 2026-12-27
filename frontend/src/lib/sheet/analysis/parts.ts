import type { Who } from "../../analysis/data";
import { BLUE, INK, ORANGE } from "../parts";
import { fit, type Pen } from "../pen";

/** The emblem of a team, as on the analysis screen: a plate that points at the other team. `x` is its outer edge. */
export function plate(pen: Pen, who: Who, letters: string, x: number, y: number, h: number) {
  const scale = h / 100;
  const color = who === "us" ? BLUE : ORANGE;
  pen.fill("M0 0L104 0L132 50L104 100L0 100Z M112 0L124 0L152 50L124 100L112 100L140 50Z", color, { x, y, scale, mirror: who === "them" });
  const { face, size } = fit(letters, ["wide", "bold", "figure"], h * 0.42, h * 0.98);
  pen.text(letters, x + (who === "us" ? 1 : -1) * h * 0.57, y + h * 0.5 + size * 0.355, { face, size, color: INK, align: "center" });
}
export const plateWidth = (h: number) => h * 1.52;
