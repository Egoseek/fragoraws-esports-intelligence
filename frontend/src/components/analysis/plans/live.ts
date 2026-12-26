import type { FormPoint } from "@/lib/analysis/data";
import { timeScale, type Range } from "@/lib/analysis/layouts";
import { SCANS, scanned, type Timing } from "@/lib/analysis/script";
import type { Size } from "@/lib/analysis/show";

const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/** What the line of light passes now, in words. Before the line starts, `before` stands there. */
export function reading<T>(timing: Timing, list: readonly T[], words: (item: T) => string, before = "") {
  const { from } = SCANS[timing][0];
  return (time: number) => {
    if (before && time < from) return before;
    const item = list[Math.min(list.length - 1, Math.floor(scanned(timing, time) * list.length))];
    return item === undefined ? "" : words(item);
  };
}

/** The month that the line of light passes now, and the averages at that time. */
export function monthly(forms: readonly FormPoint[][], range: Range, { w, h, rem }: Size, show: (v: number | null | undefined) => string, before: string) {
  const s = timeScale(forms, range, w, h, rem);
  return (time: number) => {
    if (time < SCANS.form[0].from) return before;
    const part = (scanned("form", time) * w - s.pad.left) / (w - s.pad.left - s.pad.right);
    const day = s.from + Math.min(1, Math.max(0, part)) * (s.to - s.from);
    return `${MONTH.format(day)}: ${forms.map((form) => show(form.findLast((p) => p.time <= day && p.mean !== null)?.mean)).join(" and ")}`;
  };
}
