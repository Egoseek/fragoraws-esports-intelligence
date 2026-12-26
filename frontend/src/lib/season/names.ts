/** The season style: winter, Christmas and New Year in one look, on or off. */
export const SEASON_TEXT = {
  off: { name: "Off", note: "The normal look of the app." },
  on: { name: "On", note: "Snow, lights, a village, fireworks and the countdown to the New Year." },
} as const;

/** Where the browser keeps the choice. */
export const SEASON_KEY = "season";

/** An earlier version had three styles to choose from. Whoever had one of them has the season style now. */
export const isOn = (value: string | null | undefined) => !!value && value !== "off";

/**
 * Runs in the head of the page, before the browser draws anything: without it, every page would show the normal look
 * for a moment. The rest of the season is loaded only when it is on.
 */
export const SEASON_EARLY = `try{var s=localStorage.getItem("${SEASON_KEY}");if(s&&s!=="off")document.documentElement.dataset.season="on"}catch(e){}`;
