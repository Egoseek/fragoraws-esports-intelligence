/** Words that say what a team is, not who it is. */
const COMMON = new Set(["team", "esports", "esport", "e-sports", "gaming", "gc", "club", "the", "of", "and", "da", "de", "do"]);

/**
 * Two to four letters for a team's badge: "Cloud9" is C9, "100 Thieves" 100T, "Sentinels" SEN.
 * Made from the name, not a logo or an official tag, so it always stands next to the full name.
 */
export function monogram(name: string): string {
  const words = name.split(/[\s._–/-]+/).filter(Boolean);
  const own = words.filter((w) => !COMMON.has(w.toLowerCase()));
  const parts = own.length ? own : words;
  if (parts.length !== 1) {
    const letters = parts.slice(0, 3).map((w) => w.match(/^\d+/)?.[0] ?? [...w][0]);
    return letters.join("").slice(0, 4).toUpperCase() || "?";
  }
  const [word] = parts;
  const wordThenNumber = word.match(/^(\p{L})\p{L}*(\d+)$/u);
  if (wordThenNumber) return (wordThenNumber[1] + wordThenNumber[2]).toUpperCase();
  const numberThenWord = word.match(/^(\d+)(\p{L})/u);
  if (numberThenWord) return (numberThenWord[1] + numberThenWord[2]).toUpperCase();
  const letters = [...word];
  return (letters.length <= 4 ? word : letters.slice(0, 3).join("")).toUpperCase();
}
