"use client";

import { useId, useRef } from "react";
import { FORM_WINDOW, formOf, meetings, WHO, type FormPoint } from "@/lib/analysis/data";
import { formScale } from "@/lib/analysis/layouts";
import { passes, scanned } from "@/lib/analysis/script";
import { pct } from "@/lib/format";
import { at, Legend, type ChartProps } from "./chart-parts";
import { useFrame } from "./clock";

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

/** Each map is one spot, high when many rounds were won. The lines are the average of the last ten maps. */
export function FormChart({ a, w, h, rem }: ChartProps) {
  const forms: [FormPoint[], FormPoint[]] = [formOf(a.logs[0]), formOf(a.logs[1])];
  const s = formScale(forms, w, h, rem);
  const clip = useRef<SVGRectElement>(null);
  const clipId = useId();
  const right = w - s.pad.right;
  useFrame(({ time }) => clip.current?.setAttribute("width", String(scanned("form", time) * w)));

  // A line goes from map to map in steps: the average changes only when a map was played.
  const path = (form: FormPoint[]) =>
    form
      .filter((p) => p.mean !== null)
      .map((p, i) => (i ? `H${s.x(p.time).toFixed(1)}V${s.y(p.mean!).toFixed(1)}` : `M${s.x(p.time).toFixed(1)} ${s.y(p.mean!).toFixed(1)}`))
      .join("");
  const ends = forms.map((form) => form.at(-1)?.mean ?? null);
  // The two labels at the end must not lie on each other.
  const label = ends.map((v) => (v === null ? 0 : s.y(v)));
  const apart = 3.1 * rem;
  if (Math.abs(label[0] - label[1]) < apart) {
    const middle = (label[0] + label[1]) / 2;
    const up = label[0] <= label[1] ? 0 : 1;
    label[up] = middle - apart / 2;
    label[1 - up] = middle + apart / 2;
  }
  const met = meetings(a.logs);
  const scores = spread(
    met.map((m) => s.x(m.time)),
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
        {[0.3, 0.4, 0.5, 0.6, 0.7].map((v) => (
          <g key={v}>
            <line x1={s.pad.left} x2={right} y1={s.y(v)} y2={s.y(v)} stroke={v === 0.5 ? "var(--line)" : "var(--border)"} />
            <text x={s.pad.left - 0.5 * rem} y={s.y(v)} dy="0.32em" textAnchor="end" className="fill-faint text-xs">
              {pct(v)}
            </text>
          </g>
        ))}
        {months(s.from, s.to, Math.floor(w / (5 * rem))).map((m, i) => (
          <text key={m} x={s.x(m)} y={h - 0.375 * rem} textAnchor="middle" className="fill-faint text-xs">
            {monthName(m, i === 0)}
          </text>
        ))}
        <g clipPath={`url(#${clipId})`}>
          {met.map((m) => (
            <line key={m.time} x1={s.x(m.time)} x2={s.x(m.time)} y1={s.pad.top} y2={h - s.pad.bottom} stroke="var(--hollow)" strokeDasharray="3 4" />
          ))}
          {[...forms].reverse().map((form, i) => (
            <path key={i} d={path(form)} fill="none" stroke={i ? "var(--us)" : "var(--them)"} strokeWidth={3} strokeLinejoin="round" />
          ))}
        </g>
      </svg>
      {met.map((m, i) => (
        <span key={m.time} className="chart-pop tabular absolute -translate-x-1/2 text-xs whitespace-nowrap text-muted-foreground" style={{ left: scores[i], top: s.pad.top - 1.35 * rem, ...at(passes("form", s.x(m.time) / w)) }}>
          {m.us}–{m.them}
        </span>
      ))}
      {WHO.map((who, i) =>
        ends[i] === null ? null : (
          <div key={who} className="chart-pop absolute -translate-y-1/2 leading-none" style={{ left: right + 0.75 * rem, top: label[i], ...at(passes("form", 0.98)) }}>
            <span className="flex items-center gap-1.5">
              <i className={who === "us" ? "size-2 bg-us" : "size-2 bg-them"} />
              <b className="type-figure text-2xl">{pct(ends[i])}</b>
            </span>
            <span className="mt-1.5 block max-w-24 truncate text-xs text-muted-foreground phone:hidden">{a.prep[who].name}</span>
          </div>
        ),
      )}
      <Legend a={a} className="absolute top-0 left-0">
        <span className="text-faint">
          Mark: one map. Line: rounds won over the last {FORM_WINDOW} maps
          {met.length > 0 && ". Dashed: matches against each other"}
        </span>
      </Legend>
    </>
  );
}
