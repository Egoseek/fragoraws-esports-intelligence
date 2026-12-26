"use client";

import { useRef } from "react";
import type { Who } from "@/lib/analysis/data";
import { NARROW } from "@/lib/analysis/layouts";
import { passes } from "@/lib/analysis/script";
import type { Size } from "@/lib/analysis/show";
import { cn } from "@/lib/utils";
import { at, Legend, Swatch } from "./chart-parts";
import { useFrame } from "./clock";

/** A corner of a shape: its distance from the ring of the average, and the same in words. */
export type Corner = { gap: number | null; text: string; /** The data shows that it is different from the average. */ clear: boolean };
export type Shape = { tone: Who; name: string; corners: Corner[] };

const softly = (p: number) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 3;

/**
 * Several rates on one wheel. The ring in the middle is the average, outside of it is more, inside is less. The hand of
 * light turns once, and each corner moves to its place when the hand passes.
 */
export function Wheel({ w, h, rem, labels, shapes, step, average }: Size & { /** Clockwise from the top. */ labels: string[]; shapes: Shape[]; /** From one ring to the next. */ step: number; average: string }) {
  const narrow = w < NARROW * rem;
  const R = Math.min(h / 2 - (narrow ? 3.4 : 2.6) * rem, w / 2 - (narrow ? 5.2 : 12) * rem);
  const [cx, cy] = [w / 2, h / 2];
  // The scale: the largest distance from the average, at least one step, lies near the edge.
  const span = Math.max(step, ...shapes.flatMap((s) => s.corners.map((c) => Math.abs(c.gap ?? 0)))) * 1.12;
  const radius = (gap: number) => R * (0.52 + (0.48 * gap) / span);
  const angle = (i: number) => (i / labels.length) * Math.PI * 2 - Math.PI / 2;
  const spot = (i: number, r: number): [number, number] => [cx + Math.cos(angle(i)) * r, cy + Math.sin(angle(i)) * r];
  const moment = (i: number) => passes("profile", i / labels.length);
  const grown = (i: number, time: number) => softly((time - moment(i)) / 700);
  const ring = (r: number) => `${labels.map((_, i) => spot(i, r).map((v) => v.toFixed(1)).join(",")).join(" ")}`;

  return (
    <>
      <svg width={w} height={h} className="absolute inset-0" aria-hidden>
        {[-step, step].map((gap) => (Math.abs(gap) < span ? <polygon key={gap} points={ring(radius(gap))} fill="none" stroke="var(--border)" /> : null))}
        <polygon points={ring(R)} fill="none" stroke="var(--border)" />
        {labels.map((label, i) => {
          const [x1, y1] = spot(i, R);
          return <line key={label} x1={cx} y1={cy} x2={x1} y2={y1} stroke="var(--border)" />;
        })}
        <polygon points={ring(radius(0))} fill="none" stroke="var(--mid)" strokeWidth={1.5} strokeDasharray="2 4" />
        {[...shapes].reverse().map((s) => (
          <Outline key={s.name} shape={s} spot={(i, time) => spot(i, radius((s.corners[i].gap ?? 0) * grown(i, time)))} />
        ))}
      </svg>
      {labels.map((label, i) => {
        const [lx, ly] = spot(i, R + (narrow ? 0.7 : 1) * rem);
        const [c, s] = [Math.cos(angle(i)), Math.sin(angle(i))];
        return (
          <div
            key={label}
            className="chart-pop absolute w-max text-sm leading-tight"
            style={{ ...at(moment(i)), left: lx, top: ly, transform: `translate(${c > 0.3 ? "0" : c < -0.3 ? "-100%" : "-50%"}, ${s > 0.8 ? "0" : s < -0.8 ? "-100%" : "-50%"})` }}
          >
            <span className={cn("block font-semibold", narrow && "text-xs")}>{label}</span>
            <span className={cn("flex gap-2.5 text-xs", c > 0.3 ? "" : c < -0.3 ? "justify-end" : "justify-center")}>
              {shapes.map(({ tone, corners }) => (
                <span key={tone} className={cn("tabular flex items-center gap-1", corners[i].clear ? "font-semibold text-foreground" : "text-muted-foreground")}>
                  <Swatch tone={tone} className="size-2" />
                  {corners[i].text}
                </span>
              ))}
            </span>
          </div>
        );
      })}
      <Legend of={shapes} className="absolute bottom-0 left-0 flex-col items-start!">
        <span className="flex items-center gap-1.5">
          <i className="w-4 border-t-2 border-dotted border-mid" /> {average}
        </span>
      </Legend>
    </>
  );
}

function Outline({ shape: { tone, corners }, spot }: { shape: Shape; spot: (i: number, time: number) => [number, number] }) {
  const line = useRef<SVGPolygonElement>(null);
  const marks = useRef<SVGGElement>(null);
  useFrame(({ time }) => {
    const places = corners.map((_, i) => spot(i, time));
    line.current?.setAttribute("points", places.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "));
    places.forEach(([x, y], i) => marks.current?.children[i]?.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`));
  });
  const color = tone === "us" ? "var(--us)" : "var(--them)";
  return (
    <>
      <polygon ref={line} fill={color} fillOpacity={0.2} stroke={color} strokeWidth={2.5} strokeLinejoin="round" />
      <g ref={marks}>
        {corners.map((c, i) => (
          <rect key={i} x={-4} y={-4} width={8} height={8} fill={c.clear ? color : "var(--ink)"} stroke={color} strokeWidth={2} />
        ))}
      </g>
    </>
  );
}
