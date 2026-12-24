/**
 * Chart colors. The categorical order and the attack/defense pair were checked
 * with the dataviz validator (lightness band, chroma, CVD and normal-vision
 * separation, >= 3:1 contrast) against the card surface #0c1521.
 * Assign categorical slots in this fixed order; color follows the entity, never its rank.
 */
export const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"] as const;

export const SIDE = { attacker: "#ea6c5a", defender: "#00acc1" } as const;

export const INK = {
  primary: "#eef2f7",
  secondary: "#8d9aa8",
  grid: "rgba(160, 180, 210, 0.10)",
  axis: "rgba(160, 180, 210, 0.22)",
  surface: "#0c1521",
} as const;

/** Status colors are reserved for good/bad meaning and always ship with an icon or label. */
export const STATUS = { good: "#40c786", bad: "#f36164", warn: "#edb345" } as const;

/** Round win conditions: fixed slots so a win type keeps its color on every page. */
export const WIN_TYPES = ["opponentEliminated", "bombExploded", "bombDefused", "timeExpired"] as const;
export const WIN_TYPE_COLOR: Record<string, string> = {
  opponentEliminated: SERIES[0],
  bombExploded: SERIES[1],
  bombDefused: SERIES[2],
  timeExpired: SERIES[3],
};

/** Neutral color for the folded "Other" bucket; never a generated ninth hue. */
export const OTHER = "#5b6878";

/** Categorical slot by fixed position; anything past the eighth folds into OTHER. */
export function slot(i: number) {
  return i >= 0 && i < SERIES.length ? SERIES[i] : OTHER;
}
