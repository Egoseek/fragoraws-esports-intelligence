"use client";

import { useMemo, type ReactNode } from "react";
import { columnsOf, inside, skyline, type Seats } from "@/lib/analysis/layouts";
import { scanned } from "@/lib/analysis/script";
import type { Size } from "@/lib/analysis/show";
import type { Named } from "./chart-parts";
import { Legend } from "./chart-parts";
import { Live } from "./clock";

type Pile = { bright: number; dim: number };
/** What the line of light has read so far, above and below the line. */
export type Read = { up: Pile; down: Pile };

/** How many of the columns the line has passed at this moment. */
const readAt = (time: number, columns: number) => Math.min(columns, Math.floor(scanned("skyline", time) * columns + 1e-6));

/** The name of the column that is read now. */
export const nowReading = (names: readonly string[], loading: (part: number) => string, end: string) => (time: number) => {
  const at = scanned("skyline", time);
  return at <= 0 ? loading(Math.min(1, Math.max(0, (time - 700) / 1800))) : at >= 1 ? end : (names[Math.min(names.length - 1, Math.floor(at * names.length))] ?? "");
};

/**
 * One narrow column for each map or match, the oldest on the left. The points above the line and below it are different
 * things, like attack and defense. The figures add up while one line of light reads all columns.
 */
export function Skyline({ w, h, rem, seats, figures, of, children }: Size & { seats: Seats; figures: readonly { show: (r: Read) => string; label: (r: Read) => ReactNode }[]; of: readonly Named[]; children: ReactNode }) {
  const box = inside({ x: 0, y: 0, w, h }, "skyline", rem);
  const g = useMemo(() => columnsOf(seats, box.w, box.h, skyline(rem)), [seats, box.w, box.h, rem]);
  /** The sums after 0, 1, 2… columns. */
  const sums = useMemo(() => {
    const out: Read[] = [{ up: { bright: 0, dim: 0 }, down: { bright: 0, dim: 0 } }];
    const add = (a: Pile, b: Pile) => ({ bright: a.bright + b.bright, dim: a.dim + b.dim });
    for (const p of g.piles) out.push({ up: add(out.at(-1)!.up, p.up), down: add(out.at(-1)!.down, p.down) });
    return out;
  }, [g]);
  const read = (time: number) => sums[readAt(time, seats.columns)];
  return (
    <>
      <div className="before-light grid grid-cols-[1.35fr_1fr_1fr] gap-x-6 phone:gap-x-3">
        {figures.map(({ show, label }, i) => (
          <div key={i} className="min-w-0">
            <Live className="type-figure tabular block text-[clamp(2rem,3.6vw,3.25rem)]" text={(t) => show(read(t))} />
            <p className="mt-2.5 text-sm leading-tight text-muted-foreground phone:text-xs">{label(sums.at(-1)!)}</p>
          </div>
        ))}
      </div>
      <i className="absolute inset-x-0 h-px bg-line" style={{ top: box.y + (g.top + g.bottom) / 2 }} aria-hidden />
      <Legend of={of} className="absolute bottom-0 left-0">
        <span className="text-faint">{children}</span>
      </Legend>
    </>
  );
}
