"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { INK } from "@/lib/palette";
import { cn } from "@/lib/utils";

export type PlotPoint = { x: number; y: number; color: string; r?: number; tip?: ReactNode; x2?: number | null; y2?: number | null };
export type Bounds = { min_x: number | null; min_y: number | null; max_x: number | null; max_y: number | null } | null | undefined;
export type SiteMark = { label: string; x: number; y: number };
export type CalloutMark = { zone: string; region: string; x: number; y: number };

const PAD = 0.04;

/**
 * Top-down position plot in GRID world coordinates (x to the right, y up).
 * Not aligned to the in-game minimap art: orientation is the raw coordinate frame.
 * Callout labels (public valorant-api.com data) share that frame and are drawn as faint text.
 * Modes: points (each event, optional line to a second position) or density (binned).
 */
export function MapPlot({
  points,
  bounds,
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
  sites?: SiteMark[];
  callouts?: CalloutMark[];
  highlightZone?: string | null;
  mode?: "points" | "density";
  densityColor?: string;
  showLines?: boolean;
  className?: string;
  ariaLabel: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<{ p: PlotPoint; sx: number; sy: number } | null>(null);
  const [labels, setLabels] = useState(true);
  // Site callouts are already drawn as site marks.
  const calloutMarks = useMemo(
    () => (callouts ?? []).filter((c) => !(sites?.length && c.region === "Site")),
    [callouts, sites],
  );

  const frame = useMemo(() => {
    let minX = bounds?.min_x ?? Infinity;
    let maxX = bounds?.max_x ?? -Infinity;
    let minY = bounds?.min_y ?? Infinity;
    let maxY = bounds?.max_y ?? -Infinity;
    if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minY) || !Number.isFinite(maxY)) {
      for (const p of points) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      }
    }
    if (!Number.isFinite(minX)) return null;
    const w = maxX - minX || 1;
    const h = maxY - minY || 1;
    const padX = w * PAD;
    const padY = h * PAD;
    return { minX: minX - padX, maxX: maxX + padX, minY: minY - padY, maxY: maxY + padY };
  }, [bounds, points]);

  const W = 1000;
  const H = frame ? Math.round((W * (frame.maxY - frame.minY)) / (frame.maxX - frame.minX)) : 0;
  // Density: square bins, opacity scaled by sqrt(count) relative to the busiest bin.
  const bins = useDensity(mode === "density" ? points : [], frame, W, H);

  if (!frame) return <div className={cn("grid h-64 place-items-center text-xs text-muted-foreground", className)}>No positions</div>;

  const sx = (x: number) => ((x - frame.minX) / (frame.maxX - frame.minX)) * W;
  const sy = (y: number) => ((frame.maxY - y) / (frame.maxY - frame.minY)) * H;

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (mode !== "points" || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const py = ((e.clientY - rect.top) / rect.height) * H;
    let best: PlotPoint | null = null;
    let bd = (24 * W) / rect.width; // ~24px hit radius in screen space
    bd *= bd;
    for (const p of points) {
      const dx = sx(p.x) - px;
      const dy = sy(p.y) - py;
      const d = dx * dx + dy * dy;
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    setHover(best ? { p: best, sx: ((sx(best.x) / W) * rect.width), sy: ((sy(best.y) / H) * rect.height) } : null);
  };

  return (
    <div className={cn("relative w-full", className)}>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full rounded-lg bg-[#081019] ring-1 ring-border"
        role="img"
        aria-label={ariaLabel}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <pattern id="mp-grid" width={W / 20} height={W / 20} patternUnits="userSpaceOnUse">
            <path d={`M ${W / 20} 0 L 0 0 0 ${W / 20}`} fill="none" stroke={INK.grid} strokeWidth={1} />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#mp-grid)" />
        {labels &&
          calloutMarks.map((c) => {
            const hi = highlightZone === c.zone;
            return (
              <g key={c.zone} opacity={hi ? 1 : 0.5}>
                <circle cx={sx(c.x)} cy={sy(c.y)} r={hi ? 5 : 2.5} fill={hi ? INK.primary : INK.secondary} />
                <text
                  x={sx(c.x)}
                  y={sy(c.y) - 7}
                  textAnchor="middle"
                  fontSize={hi ? 19 : 15}
                  fontWeight={hi ? 700 : 500}
                  fill={hi ? INK.primary : INK.secondary}
                  style={{ paintOrder: "stroke" }}
                  stroke="#081019"
                  strokeWidth={4}
                >
                  {c.zone}
                </text>
              </g>
            );
          })}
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
        {sites?.map((s) => (
          <g key={s.label}>
            <circle cx={sx(s.x)} cy={sy(s.y)} r={22} fill="none" stroke={INK.primary} strokeOpacity={0.55} strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={sx(s.x)} y={sy(s.y) + 6} textAnchor="middle" fontSize={18} fontWeight={700} fill={INK.primary}>
              {s.label}
            </text>
          </g>
        ))}
      </svg>
      {calloutMarks.length > 0 && (
        <button
          type="button"
          onClick={() => setLabels((v) => !v)}
          aria-pressed={labels}
          className="absolute top-2 right-2 rounded-md bg-background/70 px-2 py-1 text-[11px] text-muted-foreground ring-1 ring-border backdrop-blur hover:text-foreground"
        >
          {labels ? "Hide callouts" : "Show callouts"}
        </button>
      )}
      {hover?.p.tip && (
        <div
          className="pointer-events-none absolute z-10 min-w-40 -translate-x-1/2 -translate-y-[calc(100%+12px)] rounded-lg bg-popover px-3 py-2 text-xs shadow-xl ring-1 ring-border"
          style={{ left: hover.sx, top: hover.sy }}
        >
          {hover.p.tip}
        </div>
      )}
    </div>
  );
}

function useDensity(points: PlotPoint[], frame: { minX: number; maxX: number; minY: number; maxY: number } | null, W: number, H: number) {
  return useMemo(() => {
    const size = W / 48;
    const counts = new Map<string, { x: number; y: number; n: number; k: string }>();
    if (!frame) return { cells: [], size, max: 1 };
    for (const p of points) {
      const cx = Math.floor((((p.x - frame.minX) / (frame.maxX - frame.minX)) * W) / size);
      const cy = Math.floor((((frame.maxY - p.y) / (frame.maxY - frame.minY)) * H) / size);
      const k = `${cx}:${cy}`;
      const c = counts.get(k);
      if (c) c.n += 1;
      else counts.set(k, { x: cx * size, y: cy * size, n: 1, k });
    }
    const cells = [...counts.values()];
    return { cells, size, max: Math.max(1, ...cells.map((c) => c.n)) };
  }, [points, frame, W, H]);
}
