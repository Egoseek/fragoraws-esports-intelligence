import type { FormPoint } from "@/lib/analysis/data";
import { timeScale, type Range } from "@/lib/analysis/layouts";
import type { Work } from "@/lib/analysis/run";
import { scanned, sorted, type Timing } from "@/lib/analysis/script";
import type { Size } from "@/lib/analysis/show";
import { num } from "@/lib/format";

/**
 * What the stages read: real pieces of the answers of the API, like the maps of a team. A piece counts when the line of
 * light has passed it, and with it the words under the headline change.
 */

/** Everything is there already. These words stand under the headline. */
export const nothingToCount = (words: string): Work => ({ total: 0, passed: () => 0, read: () => words, after: words });

/** The line passes each of these pieces once. */
export const reading = <T>(timing: Timing, list: readonly T[], words: (item: T) => string): Work | undefined =>
  list.length ? { total: list.length, passed: (time) => scanned(timing, time) * list.length, read: (k) => words(list[k]) } : undefined;

/** First the points of each piece go to their places, then the line reads them. So every piece counts twice. */
export const sortingAndReading = <T>(timing: Timing, list: readonly T[], sorts: (item: T, k: number) => string, words: (item: T) => string, after?: string): Work | undefined =>
  list.length
    ? {
        total: list.length * 2,
        passed: (time) => (sorted(timing, time) + scanned(timing, time)) * list.length,
        read: (k) => (k < list.length ? sorts(list[k], k) : words(list[k - list.length])),
        after,
      }
    : undefined;

/** "412 of 1,992 rounds": the sum of the first pieces. */
export function addingUp<T>(list: readonly T[], count: (item: T) => number, what: string): (item: T, k: number) => string {
  const sums = [0];
  for (const item of list) sums.push(sums[sums.length - 1] + count(item));
  return (_, k) => `${num(sums[k + 1])} of ${num(sums[list.length])} ${what}`;
}

const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/** All maps or matches in the order of time. The line of light passes them where they stand in the chart, and says the averages at that time. */
export function throughTime(forms: readonly FormPoint[][], range: Range, { w, h, rem }: Size, show: (v: number | null | undefined) => string, sorts: string): Work | undefined {
  const times = forms
    .flat()
    .map((p) => p.time)
    .sort((x, y) => x - y);
  const n = times.length;
  if (!n) return undefined;
  const { x } = timeScale(forms, range, w, h, rem);
  return {
    total: n * 2,
    passed(time) {
      const line = scanned("form", time) * w;
      return sorted("form", time) * n + (line >= w ? n : times.filter((t) => x(t) <= line).length);
    },
    read: (k) => (k < n ? `${sorts}: ${MONTH.format(times[k])}` : `${MONTH.format(times[k - n])}: ${forms.map((form) => show(form.findLast((p) => p.time <= times[k - n] && p.mean !== null)?.mean)).join(" and ")}`),
  };
}
