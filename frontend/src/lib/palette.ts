/**
 * Chart colors, the same values as in src/app/globals.css. The categorical order and the attack/defense pair were
 * checked with the dataviz validator (lightness band, chroma, CVD and normal-vision separation, >= 3:1 contrast)
 * against the page #0c0d10 and the raised surface #15171b.
 * Assign categorical slots in this fixed order; color follows the entity, never its rank. The first two slots are
 * the two teams of a page: ours, or the first one, is blue, the other one orange.
 */
export const SERIES = ["#2f8bff", "#f26a1b", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"] as const;

export const SIDE = { attacker: "#ea6c5a", defender: "#12abbd" } as const;

/** Text, lines and surfaces for drawings. "bar" is a bar that has no side: a count, or a share. */
export const INK = {
  primary: "#f3f4f2",
  secondary: "#b9bec6",
  faint: "#9097a1",
  bar: "#646c78",
  grid: "#2a2e36",
  axis: "#4a505b",
  surface: "#0c0d10",
  raised: "#15171b",
  on: "#0b0c0f",
} as const;

/** Heat maps that show both sides together. */
export const HEAT = "#c9ced6";

/** The drawing of a map from above: the ground around it, its floor and walls, and the names of its zones. */
export const MAP = { ground: "#15171b", floor: "#2b3038", wall: "#646c78", label: "#b9bec6" } as const;

/** How rounds end, in the color of the side that wins with it. An elimination can win the round for both. */
export const WIN_TYPES = ["opponentEliminated", "bombExploded", "bombDefused", "timeExpired"] as const;
export const WIN_TYPE_COLOR: Record<string, string> = {
  opponentEliminated: INK.bar,
  bombExploded: SIDE.attacker,
  bombDefused: SIDE.defender,
  timeExpired: "var(--defense-dim)",
};

/** Neutral color for the folded "Other" bucket; never a generated ninth hue. */
export const OTHER = "#646c78";

/** Categorical slot by fixed position; anything past the eighth folds into OTHER. */
export function slot(i: number) {
  return i >= 0 && i < SERIES.length ? SERIES[i] : OTHER;
}
