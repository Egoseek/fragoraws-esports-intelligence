/** The looks for the cold months. "off" is the normal look of the app. */
export const SEASONS = ["off", "winter", "christmas", "new-year"] as const;
export type Season = (typeof SEASONS)[number];
export type Style = Exclude<Season, "off">;

export const isSeason = (value: unknown): value is Season => (SEASONS as readonly unknown[]).includes(value);

export const SEASON_TEXT: Record<Season, { name: string; note: string }> = {
  off: { name: "Off", note: "The normal look of the app." },
  winter: { name: "Winter", note: "Snow falls and settles on the board." },
  christmas: { name: "Christmas", note: "A string of lights, snow and a village." },
  "new-year": { name: "New Year", note: "Fireworks, gold and a countdown." },
};

/** Where the browser keeps the choice. */
export const SEASON_KEY = "season";

/**
 * Runs in the head of the page, before the browser draws anything: without it, every page would show the normal look
 * for a moment. The rest of the season is loaded only when one is chosen.
 */
export const SEASON_EARLY = `try{var s=localStorage.getItem("${SEASON_KEY}");if(${JSON.stringify(SEASONS.slice(1))}.indexOf(s)>=0)document.documentElement.dataset.season=s}catch(e){}`;
