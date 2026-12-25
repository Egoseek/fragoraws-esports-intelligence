"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { S } from "@/lib/api";
import { INK } from "@/lib/palette";
import { cn } from "@/lib/utils";

export type PlotPoint = { x: number; y: number; color: string; r?: number; tip?: ReactNode; x2?: number | null; y2?: number | null };
export type Bounds = { min_x: number | null; min_y: number | null; max_x: number | null; max_y: number | null } | null | undefined;
export type SiteMark = { label: string; x: number; y: number };
export type CalloutMark = { zone: string; region: string; x: number; y: number };
export type Floor = S["MapFloor"] | null | undefined;

const PAD = 0.04;
const W = 1000;
const GROUND = "#081019";
const FLOOR = "#132234";

type Frame = { minX: number; maxX: number; minY: number; maxY: number };

/** Width of the drawing on the screen, so that text keeps a readable size on phones. */
function useWidth(ref: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

/**
 * Top-down position plot in GRID world coordinates (x to the right, y up).
 * Not aligned to the in-game minimap art: orientation is the raw coordinate frame.
 * The floor is the area where players were logged. Callout labels (public valorant-api.com data)
 * share the frame; a label that would cover another one is left out and shown on hover instead.
 * Modes: points (each event, optional line to a second position) or density (binned).
 */
export function MapPlot({
  points,
  bounds,
  floor,
  sites,
  callouts,
  highlightZone,
  mode = "points",
  densityColor = "#338ced",
  showLines = false,
  className,
  ariaLabel,
}: {
  points: PlotPoint[];
  bounds?: Bounds;
  floor?: Floor;
  sites?: SiteMark[];
  callouts?: CalloutMark[];
  highlightZone?: string | null;
  mode?: "points" | "density";
  densityColor?: string;
  showLines?: boolean;
  className?: string;
  ariaLabel: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const width = useWidth(box);
  const [hover, setHover] = useState<{ p: PlotPoint; sx: number; sy: number } | null>(null);
  // Phones start without callouts: at that size they would hide the points.
  const [choice, setChoice] = useState<boolean | null>(null);
  const labels = choice ?? width >= 480;
  // Site callouts are already drawn as site marks.
  const calloutMarks = useMemo(() => (callouts ?? []).filter((c) => !(sites?.length && c.region === "Site")), [callouts, sites]);

  const frame = useMemo<Frame | null>(() => {
    const xs: number[] = [];
    const ys: number[] = [];
    if (bounds && [bounds.min_x, bounds.max_x, bounds.min_y, bounds.max_y].every((v) => v !== null)) {
      xs.push(bounds.min_x!, bounds.max_x!);
      ys.push(bounds.min_y!, bounds.max_y!);
    } else {
      for (const p of points) {
        xs.push(p.x);
        ys.push(p.y);
      }
    }
    // A map with few games can have sites and callouts outside the area that was played in so far.
    for (const m of [...(sites ?? []), ...(callouts ?? [])]) {
      xs.push(m.x);
      ys.push(m.y);
    }
    if (!xs.length) return null;
    const [minX, maxX] = extent(xs);
    const [minY, maxY] = extent(ys);
    const padX = (maxX - minX || 1) * PAD;
    const padY = (maxY - minY || 1) * PAD;
    return { minX: minX - padX, maxX: maxX + padX, minY: minY - padY, maxY: maxY + padY };
  }, [bounds, points, sites, callouts]);

  const H = frame ? Math.round((W * (frame.maxY - frame.minY)) / (frame.maxX - frame.minX)) : 0;
  // Density: square bins, opacity scaled by sqrt(count) relative to the busiest bin.
  const bins = useDensity(mode === "density" ? points : [], frame, W, H);

  if (!frame) return <div className={cn("grid h-64 place-items-center text-xs text-muted-foreground", className)}>No positions</div>;

  const sx = (x: number) => ((x - frame.minX) / (frame.maxX - frame.minX)) * W;
  const sy = (y: number) => ((frame.maxY - y) / (frame.maxY - frame.minY)) * H;
  const px = W / Math.max(320, width || 700); // drawing units per screen pixel
  const names = labels || highlightZone ? placeLabels(calloutMarks, sites ?? [], labels, highlightZone, 11 * px, sx, sy, H) : [];
  const cell = floor ? (floor.size / (frame.maxX - frame.minX)) * W : 0;

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (mode !== "points" || !svg.current) return;
    const rect = svg.current.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    const my = ((e.clientY - rect.top) / rect.height) * H;
    let best: PlotPoint | null = null;
    let bd = (24 * W) / rect.width; // ~24px hit radius in screen space
    bd *= bd;
    for (const p of points) {
      const dx = sx(p.x) - mx;
      const dy = sy(p.y) - my;
      const d = dx * dx + dy * dy;
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    setHover(best ? { p: best, sx: (sx(best.x) / W) * rect.width, sy: (sy(best.y) / H) * rect.height } : null);
  };

  return (
    <div ref={box} className={cn("relative w-full", className)}>
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full rounded-lg ring-1 ring-border"
        style={{ background: GROUND }}
        role="img"
        aria-label={ariaLabel}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        {floor && (
          <g fill={FLOOR} shapeRendering="crispEdges">
            {floor.runs.map(([row, col, n]) => (
              <rect key={`${row}:${col}`} x={sx(floor.x + col * floor.size)} y={sy(floor.y + (row + 1) * floor.size)} width={cell * n} height={cell} />
            ))}
          </g>
        )}
        {mode === "density" &&
          bins.cells.map((c) => (
            <rect key={c.k} x={c.x} y={c.y} width={bins.size} height={bins.size} fill={densityColor} opacity={0.08 + 0.85 * Math.sqrt(c.n / bins.max)} rx={2} />
          ))}
        {mode === "points" &&
          showLines &&
          points.map((p, i) =>
            p.x2 !== null && p.x2 !== undefined && p.y2 !== null && p.y2 !== undefined ? (
              <line key={`l${i}`} x1={sx(p.x)} y1={sy(p.y)} x2={sx(p.x2)} y2={sy(p.y2)} stroke={p.color} strokeOpacity={0.35} strokeWidth={1.5} />
            ) : null,
          )}
        {mode === "points" &&
          points.map((p, i) => (
            <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={(p.r ?? 4) * (W / 600)} fill={p.color} fillOpacity={0.85} stroke={INK.surface} strokeWidth={1.5} />
          ))}
        {hover && <circle cx={sx(hover.p.x)} cy={sy(hover.p.y)} r={9 * (W / 600)} fill="none" stroke={INK.primary} strokeWidth={2} />}
        {names.map((c) => (
          <g key={c.zone} opacity={c.strong ? 1 : 0.9}>
            <circle cx={c.cx} cy={c.cy} r={(c.strong ? 4 : 2) * px} fill={c.strong ? INK.primary : INK.secondary}>
              <title>{c.zone}</title>
            </circle>
            {c.text && (
              <text
                x={c.cx}
                y={c.ty}
                textAnchor="middle"
                fontSize={(c.strong ? 13 : 11) * px}
                fontWeight={c.strong ? 700 : 500}
                fill={c.strong ? INK.primary : "#b4bfcb"}
                style={{ paintOrder: "stroke" }}
                stroke={GROUND}
                strokeWidth={3 * px}
                strokeLinejoin="round"
              >
                {c.zone}
              </text>
            )}
          </g>
        ))}
        {sites?.map((s) => {
          // The zone "A Site" has no callout mark of its own, so its site mark stands out instead.
          const strong = highlightZone === `${s.label} Site`;
          return (
            <g key={s.label}>
              <circle
                cx={sx(s.x)}
                cy={sy(s.y)}
                r={(strong ? 18 : 14) * px}
                fill={GROUND}
                fillOpacity={strong ? 0.85 : 0.55}
                stroke={INK.primary}
                strokeOpacity={strong ? 1 : 0.7}
                strokeWidth={(strong ? 2.5 : 1) * px}
                strokeDasharray={strong ? undefined : `${4 * px} ${3 * px}`}
              />
              <text x={sx(s.x)} y={sy(s.y) + (strong ? 5.5 : 4.5) * px} textAnchor="middle" fontSize={(strong ? 16 : 13) * px} fontWeight={700} fill={INK.primary}>
                {s.label}
              </text>
            </g>
          );
        })}
      </svg>
      {calloutMarks.length > 0 && (
        <button
          type="button"
          onClick={() => setChoice(!labels)}
          aria-pressed={labels}
          className="absolute top-2 right-2 rounded-md bg-background/80 px-2 py-1 text-[11px] text-muted-foreground ring-1 ring-border backdrop-blur hover:text-foreground print:hidden"
        >
          {labels ? "Hide callouts" : "Show callouts"}
        </button>
      )}
      {hover?.p.tip && (
        <div
          className="pointer-events-none absolute z-10 min-w-40 -translate-x-1/2 -translate-y-[calc(100%+12px)] rounded-lg bg-popover px-3 py-2 text-xs shadow-xl ring-1 ring-border"
          style={{ left: Math.max(84, Math.min((width || 700) - 84, hover.sx)), top: hover.sy }}
        >
          {hover.p.tip}
        </div>
      )}
    </div>
  );
}

function extent(values: number[]): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return [min, max];
}

type Label = { zone: string; cx: number; cy: number; ty: number; strong: boolean; text: boolean };

/** Callout labels above or below their point. The highlighted zone goes first; a label without free room keeps only its dot. */
function placeLabels(
  callouts: CalloutMark[],
  sites: SiteMark[],
  all: boolean,
  highlight: string | null | undefined,
  font: number,
  sx: (x: number) => number,
  sy: (y: number) => number,
  H: number,
): Label[] {
  const taken: [number, number, number, number][] = sites.map((s) => [sx(s.x) - font * 1.4, sy(s.y) - font * 1.4, sx(s.x) + font * 1.4, sy(s.y) + font * 1.4]);
  const shown = callouts.filter((c) => all || c.zone === highlight).sort((a, b) => Number(b.zone === highlight) - Number(a.zone === highlight));
  return shown.map((c) => {
    const strong = c.zone === highlight;
    const cx = sx(c.x);
    const cy = sy(c.y);
    const half = (c.zone.length * font * (strong ? 0.66 : 0.55)) / 2;
    for (const ty of [cy - font * 0.6, cy + font * 1.45]) {
      const rect: [number, number, number, number] = [cx - half, ty - font * 0.85, cx + half, ty + font * 0.25];
      const free = strong || !taken.some((t) => rect[0] < t[2] && rect[2] > t[0] && rect[1] < t[3] && rect[3] > t[1]);
      if (free && rect[1] > 0 && rect[3] < H) {
        taken.push(rect);
        return { zone: c.zone, cx, cy, ty, strong, text: true };
      }
    }
    return { zone: c.zone, cx, cy, ty: cy, strong, text: false };
  });
}

function useDensity(points: PlotPoint[], frame: Frame | null, width: number, height: number) {
  return useMemo(() => {
    const size = width / 48;
    const counts = new Map<string, { x: number; y: number; n: number; k: string }>();
    if (!frame) return { cells: [], size, max: 1 };
    for (const p of points) {
      const cx = Math.floor((((p.x - frame.minX) / (frame.maxX - frame.minX)) * width) / size);
      const cy = Math.floor((((frame.maxY - p.y) / (frame.maxY - frame.minY)) * height) / size);
      const k = `${cx}:${cy}`;
      const c = counts.get(k);
      if (c) c.n += 1;
      else counts.set(k, { x: cx * size, y: cy * size, n: 1, k });
    }
    const cells = [...counts.values()];
    return { cells, size, max: Math.max(1, ...cells.map((c) => c.n)) };
  }, [points, frame, width, height]);
}
