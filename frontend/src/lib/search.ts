/** Lower case without accents, so "leviatan" finds "Leviatán" and "kru" finds "KRÜ". */
export function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

/** How well `text` fits what was typed: the start of the name first, then the start of a word, then anywhere. 0 is no match. */
function fit(text: string, typed: string): number {
  const t = plain(text);
  const at = t.indexOf(typed);
  if (at < 0) return 0;
  if (t === typed) return 5;
  if (at === 0) return 4;
  return /[^\p{L}\p{N}]/u.test(t[at - 1]) ? 3 : 1;
}

export type Match<T> = { item: T; score: number };

/** The items that fit what was typed, the best first. Equal matches keep the order of the list. `also` is a second name, such as a short form. */
export function matches<T>(items: T[], typed: string, name: (item: T) => string, also?: (item: T) => string | null | undefined): Match<T>[] {
  const q = plain(typed.trim());
  if (!q) return items.map((item) => ({ item, score: 0 }));
  return items
    .map((item) => {
      const second = also?.(item);
      return { item, score: Math.max(fit(name(item), q), second ? fit(second, q) - 0.5 : 0) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || name(a.item).length - name(b.item).length);
}

/** Where the typed text stands in a name, as [start, end], for showing why it was found. */
export function matchAt(text: string, typed: string): [number, number] | null {
  const q = plain(typed.trim());
  if (!q) return null;
  // Accents are left out of the comparison, so every letter remembers its place in the original.
  const places: number[] = [];
  let simple = "";
  let at = 0;
  for (const letter of text) {
    for (const part of plain(letter)) {
      simple += part;
      places.push(at);
    }
    at += letter.length;
  }
  const words = [...simple.matchAll(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))].map((m) => m.index);
  if (!words.length) return null;
  const start = words.find((i) => i === 0 || /[^\p{L}\p{N}]/u.test(simple[i - 1])) ?? words[0];
  return [places[start], places[start + q.length] ?? text.length];
}
