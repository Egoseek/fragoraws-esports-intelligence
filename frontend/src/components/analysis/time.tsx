"use client";

import { useId, useRef, type ReactNode } from "react";
import type { FormPoint, Who } from "@/lib/analysis/data";
import { timeScale, type Range } from "@/lib/analysis/layouts";
import { passes, scanned } from "@/lib/analysis/script";
import type { Size } from "@/lib/analysis/show";
import { at, Legend, Swatch } from "./chart-parts";
import { useFrame } from "./clock";

export type FormLine = { tone: Who; name: string; form: FormPoint[] };

const MONTH = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
/** The first month and each January carry the year. */
const monthName = (m: number, first: boolean) => MONTH.format(m) + (first || new Date(m).getUTCMonth() === 0 ? ` ${new Date(m).getUTCFullYear()}` : "");

/** The first day of each month in this time, not more than fit next to each other. */
function months(from: number, to: number, most: number): number[] {
  const found: number[] = [];
  const day = new Date(from);
  for (let m = Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1); m <= to; ) {
    found.push(m);
    const d = new Date(m);
    m = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1);
  }
  const every = Math.max(1, Math.ceil(found.length / most));
  return found.filter((_, i) => i % every === 0);
}

/** Labels that would lie on each other move apart. */
function spread(places: number[], apart: number): number[] {
  const out = [...places];
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < out.length; i++) {
      const over = out[i - 1] + apart - out[i];
      if (over <= 0) continue;
      out[i - 1] -= over / 2;
      out[i] += over / 2;
    }
  }
  return out;
}

/** One line or two over time. Each spot is a map or a match, and the line is the average of the last ones. */
export function TimeChart({
  w,
  h,
  rem,
  lines,
  range,
  ticks,
  middle,
  show,
  marks = [],
  children,
}: Size & {
  lines: readonly FormLine[];
  range: Range;
  ticks: readonly number[];
  /** The tick with a stronger line. */
  middle?: number;
  show: (v: number) => string;
  /** Dashed lines with a word above them, like the matches of two teams against each other. */
  marks?: readonly { time: number; text: string }[];
  children: ReactNode;
}) {
  const s = timeScale(
    lines.map((l) => l.form),
    range,
    w,
    h,
    rem,
  );
  const clip = useRef<SVGRectElement>(null);
  const clipId = useId();
  const right = w - s.pad.right;
  useFrame(({ time }) => clip.current?.setAttribute("width", String(scanned("form", time) * w)));

  // A line goes from spot to spot in steps: the average changes only when there was a map.
  const path = (form: FormPoint[]) =>
    form
      .filter((p) => p.mean !== null)
      .map((p, i) => (i ? `H${s.x(p.time).toFixed(1)}V${s.y(p.mean!).toFixed(1)}` : `M${s.x(p.time).toFixed(1)} ${s.y(p.mean!).toFixed(1)}`))
      .join("");
  const ends = lines.map((l) => l.form.at(-1)?.mean ?? null);
  // The two labels at the end must not lie on each other.
  const label = ends.map((v) => (v === null ? 0 : s.y(v)));
  const apart = 3.1 * rem;
  if (label.length > 1 && Math.abs(label[0] - label[1]) < apart) {
    const between = (label[0] + label[1]) / 2;
    const up = label[0] <= label[1] ? 0 : 1;
    label[up] = between - apart / 2;
    label[1 - up] = between + apart / 2;
  }
  const words = spread(
    marks.map((m) => s.x(m.time)),
    2.1 * rem,
  );

  return (
    <>
      <svg width={w} height={h} className="absolute inset-0" aria-hidden>
        <defs>
          <clipPath id={clipId}>
            <rect ref={clip} height={h} width={0} />
          </clipPath>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={s.pad.left} x2={right} y1={s.y(v)} y2={s.y(v)} stroke={v === middle ? "var(--line)" : "var(--border)"} />
            <text x={s.pad.left - 0.5 * rem} y={s.y(v)} dy="0.32em" textAnchor="end" className="fill-faint text-xs">
              {show(v)}
            </text>
          </g>
        ))}
        {months(s.from, s.to, Math.floor(w / (5 * rem))).map((m, i) => (
          <text key={m} x={s.x(m)} y={h - 0.375 * rem} textAnchor="middle" className="fill-faint text-xs">
            {monthName(m, i === 0)}
          </text>
        ))}
        <g clipPath={`url(#${clipId})`}>
          {marks.map((m) => (
            <line key={m.time} x1={s.x(m.time)} x2={s.x(m.time)} y1={s.pad.top} y2={h - s.pad.bottom} stroke="var(--hollow)" strokeDasharray="3 4" />
          ))}
          {[...lines].reverse().map(({ tone, form }) => (
            <path key={tone} d={path(form)} fill="none" stroke={tone === "us" ? "var(--us)" : "var(--them)"} strokeWidth={3} strokeLinejoin="round" />
          ))}
        </g>
      </svg>
      {marks.map((m, i) => (
        <span key={m.time} className="chart-pop tabular absolute -translate-x-1/2 text-xs whitespace-nowrap text-muted-foreground" style={{ left: words[i], top: s.pad.top - 1.35 * rem, ...at(passes("form", s.x(m.time) / w)) }}>
          {m.text}
        </span>
      ))}
      {lines.map(({ tone, name }, i) =>
        ends[i] === null ? null : (
          <div key={tone} className="chart-pop absolute -translate-y-1/2 leading-none" style={{ left: right + 0.75 * rem, top: label[i], ...at(passes("form", 0.98)) }}>
            <span className="flex items-center gap-1.5">
              <Swatch tone={tone} className="size-2" />
              <b className="type-figure text-2xl">{show(ends[i])}</b>
            </span>
            <span className="mt-1.5 block max-w-24 truncate text-xs text-muted-foreground phone:hidden">{name}</span>
          </div>
        ),
      )}
      <Legend of={lines} className="absolute top-0 left-0">
        <span className="text-faint">{children}</span>
      </Legend>
    </>
  );
}
