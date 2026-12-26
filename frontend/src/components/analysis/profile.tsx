"use client";

import { useRef } from "react";
import { offAverage, profileAxes, WHO, type Axis, type Who } from "@/lib/analysis/data";
import { NARROW } from "@/lib/analysis/layouts";
import { passes } from "@/lib/analysis/script";
import { points } from "@/lib/format";
import { isClear } from "@/lib/prep";
import { averageOfBoth } from "@/lib/teams";
import { cn } from "@/lib/utils";
import { at, Legend, Swatch, type ChartProps } from "./chart-parts";
import { useFrame } from "./clock";

const softly = (p: number) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 3;

/**
 * Eight rates of both teams on one wheel. The ring in the middle is the average of the circuit: outside of it is
 * better, inside is worse. The hand of light turns once, and each corner moves to its place when the hand passes.
 */
export function ProfileChart({ a, w, h, rem }: ChartProps) {
  const axes = profileAxes(a.prep);
  const narrow = w < NARROW * rem;
  const R = Math.min(h / 2 - (narrow ? 3.4 : 2.6) * rem, w / 2 - (narrow ? 5.2 : 12) * rem);
  const [cx, cy] = [w / 2, h / 2];
  // The scale: the largest distance from the average, at least five points, lies near the edge.
  const span = Math.max(0.05, ...axes.flatMap((x) => WHO.map((who) => Math.abs(offAverage(x[who]) ?? 0)))) * 1.12;
  const radius = (gap: number) => R * (0.52 + (0.48 * gap) / span);
  const angle = (i: number) => (i / axes.length) * Math.PI * 2 - Math.PI / 2;
  const spot = (i: number, r: number): [number, number] => [cx + Math.cos(angle(i)) * r, cy + Math.sin(angle(i)) * r];
  const moment = (i: number) => passes("profile", i / axes.length);
  const grown = (i: number, time: number) => softly((time - moment(i)) / 700);
  const ring = (r: number) => `${axes.map((_, i) => spot(i, r).map((v) => v.toFixed(1)).join(",")).join(" ")}`;

  return (
    <>
      <svg width={w} height={h} className="absolute inset-0" aria-hidden>
        {[-0.05, 0.05].map((gap) => (Math.abs(gap) < span ? <polygon key={gap} points={ring(radius(gap))} fill="none" stroke="var(--border)" /> : null))}
        <polygon points={ring(R)} fill="none" stroke="var(--border)" />
        {axes.map((x, i) => {
          const [x1, y1] = spot(i, R);
          return <line key={x.key} x1={cx} y1={cy} x2={x1} y2={y1} stroke="var(--border)" />;
        })}
        <polygon points={ring(radius(0))} fill="none" stroke="var(--mid)" strokeWidth={1.5} strokeDasharray="2 4" />
        {[...WHO].reverse().map((who) => (
          <Shape key={who} who={who} axes={axes} spot={(i, time) => spot(i, radius((offAverage(axes[i][who]) ?? 0) * grown(i, time)))} />
        ))}
      </svg>
      {axes.map((x, i) => {
        const [lx, ly] = spot(i, R + (narrow ? 0.7 : 1) * rem);
        const [c, s] = [Math.cos(angle(i)), Math.sin(angle(i))];
        return (
          <div
            key={x.key}
            className="chart-pop absolute w-max text-sm leading-tight"
            style={{ ...at(moment(i)), left: lx, top: ly, transform: `translate(${c > 0.3 ? "0" : c < -0.3 ? "-100%" : "-50%"}, ${s > 0.8 ? "0" : s < -0.8 ? "-100%" : "-50%"})` }}
          >
            <span className={cn("block font-semibold", narrow && "text-xs")}>{x.label}</span>
            <span className={cn("flex gap-2.5 text-xs", c > 0.3 ? "" : c < -0.3 ? "justify-end" : "justify-center")}>
              {WHO.map((who) => (
                <Gap key={who} axis={x} who={who} />
              ))}
            </span>
          </div>
        );
      })}
      <Legend a={a} className="absolute bottom-0 left-0 flex-col items-start!">
        <span className="flex items-center gap-1.5">
          <i className="w-4 border-t-2 border-dotted border-mid" /> {averageOfBoth(a.prep.us.baseline_circuit, a.prep.them.baseline_circuit)}
        </span>
      </Legend>
    </>
  );
}

function Gap({ axis, who }: { axis: Axis; who: Who }) {
  const gap = offAverage(axis[who]);
  const side = axis[who];
  return (
    <span className={cn("tabular flex items-center gap-1", side && isClear(side) ? "font-semibold text-foreground" : "text-muted-foreground")}>
      <Swatch who={who} className="size-2" />
      {gap === null ? "–" : `${gap >= 0 ? "+" : "−"}${points(Math.abs(gap))}`}
    </span>
  );
}

function Shape({ who, axes, spot }: { who: Who; axes: Axis[]; spot: (i: number, time: number) => [number, number] }) {
  const line = useRef<SVGPolygonElement>(null);
  const marks = useRef<SVGGElement>(null);
  useFrame(({ time }) => {
    const places = axes.map((_, i) => spot(i, time));
    line.current?.setAttribute("points", places.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "));
    places.forEach(([x, y], i) => marks.current?.children[i]?.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`));
  });
  const color = who === "us" ? "var(--us)" : "var(--them)";
  return (
    <>
      <polygon ref={line} fill={color} fillOpacity={0.2} stroke={color} strokeWidth={2.5} strokeLinejoin="round" />
      <g ref={marks}>
        {axes.map((axis) => {
          const side = axis[who];
          return <rect key={axis.key} x={-4} y={-4} width={8} height={8} fill={side && isClear(side) ? color : "var(--ink)"} stroke={color} strokeWidth={2} />;
        })}
      </g>
    </>
  );
}
