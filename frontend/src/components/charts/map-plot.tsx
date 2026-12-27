"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type RefObject } from "react";
import { useCalm } from "@/lib/calm";
import { heatColors, heatPicture } from "@/lib/heat";
import { DOT_OPACITY, LINE_OPACITY, mapChange, warmUp, type MapChange } from "@/lib/map-change";
import type { Outline } from "@/lib/outlines";
import { INK, MAP, SERIES, SIDE } from "@/lib/palette";
import { cn } from "@/lib/utils";

/** `cross` marks the second position, for example the place where the victim died. `id` is for choosing the point from outside. */
export type PlotPoint = { x: number; y: number; color: string; r?: number; tip?: ReactNode; x2?: number | null; y2?: number | null; cross?: boolean; id?: string | number };
export type Bounds = { min_x: number | null; min_y: number | null; max_x: number | null; max_y: number | null } | null | undefined;
export type SiteMark = { label: string; x: number; y: number };
export type CalloutMark = { zone: string; region: string; x: number; y: number };
/** World position to drawing position, and one screen pixel in drawing units. */
export type Scale = { sx: (x: number) => number; sy: (y: number) => number; px: number };

const PAD = 0.035;
const W = 1000;
const REACH = 24; // screen pixels: how far from a point the pointer still picks it

/** For drawing the duels one after the other (see "duels-draw" in globals.css). */
const order = (i: number, part = "") => ({ "data-duel": part, style: { "--i": i } as CSSProperties });

type Frame = { minX: number; maxX: number; minY: number; maxY: number };

function scaleOf(frame: Frame, H: number, width: number, height: number): Scale & { /** World units per drawing unit. */ unit: number } {
  const unit = (frame.maxX - frame.minX) / W;
  return { unit, sx: (x) => (x - frame.minX) / unit, sy: (y) => (frame.maxY - y) / unit, px: 1 / (width && height ? Math.min(width / W, height / H) : 0.7) };
}

const SPAWN = { attacker: "Attacker Side Spawn", defender: "Defender Side Spawn" } as const;

/** Size of the drawing on the screen, so that text keeps a readable size on phones. */
function useSize(ref: RefObject<Element | null>, ready: boolean) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([{ contentRect: r }]) => setSize({ width: Math.round(r.width), height: Math.round(r.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, ready]);
  return size;
}

/**
 * Top-down position plot in GRID world coordinates (x to the right, y up).
 * Not aligned to the in-game minimap art: orientation is the raw coordinate frame.
 * The outline is drawn from the places where players were logged. Callout labels (public valorant-api.com
 * data) share the frame; a label that would cover another one is left out and shown on hover instead.
 * Modes: points (each event, optional line to a second position) or density (a smooth heat map).
 * It is as wide as its box and at most 80% of the window high; `[--map-height:…]` in `className` changes that. A
 * `bare` one is exactly that high, so that the page does not jump when another map is chosen.
 * With `side`, another choice does not just replace the drawing: a ring of light starts at the spawn of each side that
 * is shown now, and the marks change where it passes (lib/map-change.ts).
 */
export function MapPlot({
  points,
  bounds,
  outline,
  sites,
  callouts,
  highlightZone,
  mode = "points",
  densityColor = SERIES[0],
  showLines = false,
  overlay,
  bare,
  side,
  ring,
  active,
  onActive,
  className,
  ariaLabel,
}: {
  points: PlotPoint[];
  bounds?: Bounds;
  outline?: Outline | null;
  sites?: SiteMark[];
  callouts?: CalloutMark[];
  highlightZone?: string | null;
  mode?: "points" | "density";
  densityColor?: string;
  showLines?: boolean;
  /** Extra marks above the points and below the labels, such as numbers. */
  overlay?: (scale: Scale) => ReactNode;
  /** On the page itself: no ground around the map. */
  bare?: boolean;
  /** Whose marks are drawn. */
  side?: "all" | "attacker" | "defender";
  /** The color of the rings when the marks do not have the colors of the sides. */
  ring?: string;
  /** The `id` of a point that is chosen outside, for example in a list next to the map. */
  active?: string | number | null;
  /** The point under the pointer, or null. */
  onActive?: (id: string | number | null) => void;
  className?: string;
  ariaLabel: string;
}) {
  const clip = useId();
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<{ p: PlotPoint; left: number; top: number } | null>(null);
  // Phones start without callouts: at that size they would hide the points.
  const [choice, setChoice] = useState<boolean | null>(null);
  // Site callouts are already drawn as site marks.
  const calloutMarks = useMemo(() => (callouts ?? []).filter((c) => !(sites?.length && c.region === "Site")), [callouts, sites]);

  const frame = useMemo<Frame | null>(() => {
    const xs: number[] = [];
    const ys: number[] = [];
    if (outline) {
      xs.push(outline.min_x, outline.min_x + outline.width * outline.unit);
      ys.push(outline.max_y, outline.max_y - outline.height * outline.unit);
    }
    if (bounds && [bounds.min_x, bounds.max_x, bounds.min_y, bounds.max_y].every((v) => v !== null)) {
      xs.push(bounds.min_x!, bounds.max_x!);
      ys.push(bounds.min_y!, bounds.max_y!);
    } else if (!outline) {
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
    const pad = (Math.max(maxX - minX, maxY - minY) || 1) * PAD;
    return { minX: minX - pad, maxX: maxX + pad, minY: minY - pad, maxY: maxY + pad };
  }, [bounds, outline, points, sites, callouts]);

  const { width, height } = useSize(svg, frame !== null);
  const labels = choice ?? width >= 480;
  const H = frame ? Math.round((W * (frame.maxY - frame.minY)) / (frame.maxX - frame.minX)) : 0;
  const scale = useMemo(() => frame && scaleOf(frame, H, width, height), [frame, H, width, height]);
  const heat = useMemo(() => {
    if (mode !== "density" || !frame) return null;
    const { sx, sy } = scaleOf(frame, H, 0, 0);
    const places = points.map((p) => ({ x: sx(p.x), y: sy(p.y) }));
    const canvas = heatPicture(places, W, H, densityColor);
    return canvas && { canvas, href: canvas.toDataURL(), id: [densityColor, places.length, places.reduce((sum, p) => sum + p.x * p.y, 0)].join() };
  }, [mode, points, frame, H, densityColor]);

  // The next drawing, its size, and the places where the rings start.
  const calm = useCalm();
  const next = useMemo(() => {
    if (!side || !scale || !width || !height) return null;
    const { sx, sy, unit } = scale;
    const from = (s: keyof typeof SPAWN) => {
      const spawn = callouts?.find((c) => c.zone === SPAWN[s]);
      return { x: spawn ? sx(spawn.x) : W / 2, y: spawn ? sy(spawn.y) : H / 2, color: ring ?? SIDE[s] };
    };
    return {
      picture: {
        marks: mode === "points" ? points.map((p) => ({ x: sx(p.x), y: sy(p.y), r: radius(p, scale.px), color: p.color, end: showLines ? endOf(p, scale) : undefined })) : [],
        heat,
      },
      view: { width, height, W, H, floor: outline ? { d: outline.path, x: sx(outline.min_x), y: sy(outline.max_y), scale: outline.unit / unit } : null },
      waves: calm ? [] : side === "all" ? [from("attacker"), from("defender")] : [from(side)],
    };
  }, [side, ring, scale, width, height, H, callouts, mode, points, showLines, heat, outline, calm]);
  const change = useRef<MapChange | null>(null);
  const marks = useRef<SVGGElement>(null);
  const heatImage = useRef<SVGImageElement>(null);
  const stage = useCallback((canvas: HTMLCanvasElement) => {
    // As long as it moves, it stands in the place of the drawing of the page.
    const own = mapChange(canvas, (moving) => {
      for (const e of [marks.current, heatImage.current]) if (e) e.style.visibility = moving ? "hidden" : "";
    });
    change.current = own;
    const cool = warmUp(canvas);
    return () => {
      cool();
      own.stop();
      change.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    if (next) change.current?.show(next.picture, next.view, next.waves);
  }, [next]);

  if (!frame || !scale) return <div className={cn("grid h-64 place-items-center bg-card text-sm text-muted-foreground", className)}>No positions</div>;

  const { unit, sx, sy, px } = scale;
  const names = labels || highlightZone ? placeLabels(calloutMarks, sites ?? [], labels, highlightZone, 12 * px, sx, sy, H) : [];
  const shape = outline && {
    d: outline.path,
    fillRule: "evenodd" as const,
    transform: `translate(${sx(outline.min_x)} ${sy(outline.max_y)}) scale(${outline.unit / unit})`,
  };
  const dot = (p: PlotPoint) => radius(p, px);
  const line = (p: PlotPoint) => {
    const end = endOf(p, scale);
    return end && { x1: sx(p.x), y1: sy(p.y), x2: end.x, y2: end.y };
  };

  const onMove = (e: MouseEvent<SVGSVGElement>) => {
    const matrix = mode === "points" ? svg.current?.getScreenCTM() : null;
    if (!matrix || !box.current) return;
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    let best: PlotPoint | null = null;
    let near = (REACH / matrix.a) ** 2;
    for (const p of points) {
      const d = (sx(p.x) - at.x) ** 2 + (sy(p.y) - at.y) ** 2;
      if (d < near) {
        near = d;
        best = p;
      }
    }
    onActive?.(best?.id ?? null);
    if (!best) return setHover(null);
    const place = new DOMPoint(sx(best.x), sy(best.y)).matrixTransform(matrix);
    const frameBox = box.current.getBoundingClientRect();
    setHover({ p: best, left: place.x - frameBox.left, top: place.y - frameBox.top });
  };
  const leave = () => {
    setHover(null);
    onActive?.(null);
  };
  const chosen = hover?.p ?? (active === null || active === undefined ? null : (points.find((p) => p.id === active) ?? null));
  const chosenLine = chosen && showLines && line(chosen);
  const ground = bare ? INK.surface : MAP.ground;
  const cross = (p: PlotPoint, strong?: boolean) => {
    const ends = p.cross && line(p);
    return ends && <path d="M-4.5 -4.5 4.5 4.5M4.5 -4.5 -4.5 4.5" transform={`translate(${ends.x2} ${ends.y2}) scale(${px})`} stroke={strong ? INK.primary : p.color} strokeWidth={strong ? 3.2 : 2.4} fill="none" />;
  };

  // Names and sites. Numbered marks lie on top of them, plain dots below.
  const labelLayer = (
    <>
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
              fontSize={(c.strong ? 14 : 12) * px}
              fontWeight={c.strong ? 700 : 500}
              fill={c.strong ? INK.primary : MAP.label}
              style={{ paintOrder: "stroke" }}
              stroke={ground}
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
              fill={ground}
              fillOpacity={strong ? 0.85 : 0.6}
              stroke={INK.primary}
              strokeOpacity={strong ? 1 : 0.75}
              strokeWidth={(strong ? 2.5 : 1.25) * px}
            />
            <text x={sx(s.x)} y={sy(s.y) + (strong ? 5.5 : 4.5) * px} textAnchor="middle" fontSize={(strong ? 16 : 13) * px} fontWeight={700} fill={INK.primary}>
              {s.label}
            </text>
          </g>
        );
      })}
    </>
  );

  return (
    <div ref={box} className={cn("relative w-full phone:flex phone:flex-col", className)}>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" style={bare ? undefined : { background: ground }} aria-hidden>
          {shape && (
            <>
              <clipPath id={clip}>
                <path {...shape} clipRule="evenodd" />
              </clipPath>
              <path {...shape} fill={MAP.floor} />
            </>
          )}
          {heat && <image ref={heatImage} href={heat.href} width={W} height={H} preserveAspectRatio="none" clipPath={shape ? `url(#${clip})` : undefined} />}
          {shape && <path {...shape} fill="none" stroke={MAP.wall} strokeWidth={1.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
        </svg>
        {side && <canvas ref={stage} className="pointer-events-none absolute inset-0 size-full" aria-hidden />}
        <svg
          ref={svg}
          viewBox={`0 0 ${W} ${H}`}
          className={cn("relative w-full", bare ? "h-(--map-height,32rem)" : "h-auto max-h-(--map-height,max(24rem,80vh))")}
          role="img"
          aria-label={ariaLabel}
          onMouseMove={onMove}
          onMouseLeave={leave}
        >
          {overlay && labelLayer}
          {mode === "points" && (
            <g ref={marks} opacity={chosenLine ? (chosen.cross ? 0.22 : 0.45) : 1} className="transition-opacity duration-150">
              {showLines &&
                points.map((p, i) => {
                  const ends = line(p);
                  return ends && <line key={`l${i}`} {...ends} {...(p.cross ? order(i) : {})} pathLength={1} stroke={p.color} strokeOpacity={p.cross ? 0.8 : LINE_OPACITY} strokeWidth={(p.cross ? 1.5 : 1.2) * px} />;
                })}
              {points.map((p, i) => p.cross && <g key={`x${i}`} {...order(i, "end")}>{cross(p)}</g>)}
              {points.map((p, i) => (
                <circle key={i} {...(p.cross ? order(i) : {})} cx={sx(p.x)} cy={sy(p.y)} r={dot(p)} fill={p.color} fillOpacity={p.cross ? 1 : DOT_OPACITY} stroke={INK.surface} strokeWidth={px} />
              ))}
            </g>
          )}
          {overlay?.({ sx, sy, px })}
          {!overlay && labelLayer}
          {chosen && (
            <g pointerEvents="none">
              {chosenLine && <line {...chosenLine} stroke={chosen.cross ? chosen.color : INK.primary} strokeWidth={(chosen.cross ? 3 : 2) * px} strokeLinecap="round" />}
              {cross(chosen, true)}
              {chosen.cross && <circle cx={sx(chosen.x)} cy={sy(chosen.y)} r={dot(chosen)} fill={chosen.color} />}
              <circle cx={sx(chosen.x)} cy={sy(chosen.y)} r={dot(chosen) + 4 * px} fill="none" stroke={INK.primary} strokeWidth={2 * px} />
            </g>
          )}
        </svg>
      </div>
      {calloutMarks.length > 0 && (
        <button
          type="button"
          onClick={() => setChoice(!labels)}
          aria-pressed={labels}
          className="absolute top-0 right-0 h-7.5 bg-muted px-3 text-xs font-semibold text-muted-foreground hover:bg-accent hover:text-foreground phone:static phone:order-first phone:mb-2 phone:self-end print:hidden"
        >
          {labels ? "Hide callouts" : "Show callouts"}
        </button>
      )}
      {hover?.p.tip && (
        <div
          className="pointer-events-none absolute z-10 min-w-40 -translate-x-1/2 -translate-y-[calc(100%+14px)] bg-foreground px-3 py-2 text-xs font-medium text-ink [&_.text-foreground]:text-ink [&_.text-muted-foreground]:text-ink/75"
          style={{ left: Math.max(84, Math.min((width || 700) - 84, hover.left)), top: hover.top }}
        >
          {hover.p.tip}
        </div>
      )}
    </div>
  );
}

/** The size of a dot in drawing units: a little larger on small screens. */
const radius = (p: PlotPoint, px: number) => (p.r ?? 4) * Math.max(px, 1.1);

/** The other end of the line of a point, if it has one. */
const endOf = (p: PlotPoint, { sx, sy }: Scale) => (p.x2 !== null && p.x2 !== undefined && p.y2 !== null && p.y2 !== undefined ? { x: sx(p.x2), y: sy(p.y2) } : undefined);

/** The steps of the heat map from few to many. `what` names the counted things, e.g. "deaths". */
export function HeatLegend({ color, what }: { color: string; what: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      Few
      <span className="inline-flex" aria-hidden>
        {heatColors(color).map((c) => (
          <span key={c.join()} className="h-2.5 w-3.5" style={{ background: `rgb(${c.join(" ")})` }} />
        ))}
      </span>
      Many {what}
    </span>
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
