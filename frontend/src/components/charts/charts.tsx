"use client";

import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  useChartWidth,
  type TooltipContentProps,
  type XAxisTickContentProps,
} from "recharts";
import { INK, SERIES } from "@/lib/palette";

const AXIS_TICK = { fill: INK.secondary, fontSize: 11 };

export type SeriesDef = { key: string; label: string; color?: string };

type Fmt = (v: number) => string;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

type TipLabel = (row: Row) => ReactNode;

function ChartTooltip({
  active,
  payload,
  label,
  fmt,
  labelFmt,
  tipLabel,
}: Partial<TooltipContentProps<number, string>> & { fmt: Fmt; labelFmt?: (l: unknown) => ReactNode; tipLabel?: TipLabel }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="max-w-72 min-w-36 rounded-lg bg-popover px-3 py-2 text-xs shadow-xl ring-1 ring-border">
      <div className="mb-1 font-medium text-foreground">{tipLabel ? tipLabel(payload[0].payload as Row) : labelFmt ? labelFmt(label) : String(label)}</div>
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center justify-between gap-4 text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2 rounded-[2px]" style={{ background: p.color }} aria-hidden />
            {p.name}
          </span>
          <span className="tabular font-medium text-foreground">{typeof p.value === "number" ? fmt(p.value) : "–"}</span>
        </div>
      ))}
    </div>
  );
}

const Y_AXIS_WIDTH = 48;
/** Average glyph width of the 11px axis font; enough to tell whether a label fits its column. */
const GLYPH = 6.1;

/** Up to two lines of at most `max` characters, broken at spaces where possible. */
function wrapLabel(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const cut = text.lastIndexOf(" ", max);
  if (cut <= 0) return [`${text.slice(0, max - 1)}…`];
  const rest = text.slice(cut + 1);
  return [text.slice(0, cut), rest.length > max ? `${rest.slice(0, max - 1)}…` : rest];
}

/**
 * Category axis that labels every column without overlaps: names wrap onto two lines, and turn
 * when the columns are narrower than a word (phones, many categories).
 */
function CategoryAxis({ dataKey, labels, fmt, marginRight }: { dataKey: string; labels: string[]; fmt: (v: unknown) => string; marginRight: number }) {
  const width = useChartWidth() ?? 0;
  const max = Math.floor(((width - Y_AXIS_WIDTH - marginRight) / Math.max(1, labels.length) - 6) / GLYPH);
  const longestWord = Math.max(1, ...labels.flatMap((l) => l.split(" ").map((w) => w.length)));
  const turn = longestWord > max;
  const longest = Math.min(14, Math.max(1, ...labels.map((l) => l.length)));
  const height = turn ? Math.round(longest * GLYPH * 0.72) + 14 : labels.some((l) => l.length > max) ? 38 : 24;
  return (
    <XAxis
      dataKey={dataKey}
      tickLine={false}
      axisLine={{ stroke: INK.axis }}
      interval={0}
      minTickGap={0}
      height={height}
      tick={({ x, y, payload }: XAxisTickContentProps) => {
        const text = fmt(payload.value);
        if (turn)
          return (
            <text transform={`translate(${Number(x) + 4},${Number(y) + 4}) rotate(-45)`} textAnchor="end" fill={INK.secondary} fontSize={11}>
              {text.length > 14 ? `${text.slice(0, 13)}…` : text}
            </text>
          );
        return (
          <text x={x} y={Number(y) + 6} textAnchor="middle" fill={INK.secondary} fontSize={11}>
            {wrapLabel(text, max).map((line, i) => (
              <tspan key={i} x={x} dy={i ? 13 : 5}>
                {line}
              </tspan>
            ))}
          </text>
        );
      }}
    />
  );
}

/**
 * Columns over categories. One axis only. Bars capped at 24px with 4px rounded
 * data-ends; grouped series sit 2px apart.
 */
export function ColumnChart({
  data,
  x,
  series,
  height = 220,
  fmt = (v) => v.toLocaleString("en-US"),
  xFmt,
  yDomain,
  reference,
  allTicks,
  tickFmt: axisFmt,
  tipLabel,
}: {
  data: Row[];
  x: string;
  series: SeriesDef[];
  height?: number;
  fmt?: Fmt;
  xFmt?: (v: unknown) => string;
  yDomain?: [number | "auto", number | "auto"];
  reference?: { value: number; label: string };
  /** Label every category (long names wrap or turn; the tooltip shows the full name). */
  allTicks?: boolean;
  /** Shorter axis-tick label than the tooltip's (defaults to xFmt). */
  tickFmt?: (v: unknown) => string;
  /** Tooltip title from the whole data row, e.g. opponent, event and full date. */
  tipLabel?: TipLabel;
}) {
  const tickFmt = (v: unknown) => (axisFmt ? axisFmt(v) : xFmt ? xFmt(v) : String(v));
  const marginRight = reference ? 72 : 8;
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: marginRight, bottom: 0, left: -8 }} barGap={2} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke={INK.grid} />
          {allTicks ? (
            <CategoryAxis dataKey={x} labels={data.map((r) => tickFmt(r[x]))} fmt={tickFmt} marginRight={marginRight - 8} />
          ) : (
            <XAxis dataKey={x} tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: INK.axis }} tickFormatter={tickFmt} interval="preserveStartEnd" minTickGap={8} />
          )}
          <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(v) => fmt(v)} domain={yDomain} width={Y_AXIS_WIDTH} />
          <Tooltip
            cursor={{ fill: "rgba(160,180,210,0.06)" }}
            content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} fmt={fmt} labelFmt={xFmt as ((l: unknown) => ReactNode) | undefined} tipLabel={tipLabel} />}
          />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color ?? SERIES[i]} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          ))}
          {reference && (
            <ReferenceLine
              y={reference.value}
              stroke={INK.secondary}
              strokeWidth={1.5}
              strokeDasharray="6 4"
              ifOverflow="extendDomain"
              label={{ value: `${reference.label} ${fmt(reference.value)}`, position: "right", fill: INK.secondary, fontSize: 10.5 }}
            />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Lines over an ordered x (dates, series). 2px lines, >=8px markers with a surface ring. */
export function LineTrend({
  data,
  x,
  series,
  height = 220,
  fmt = (v) => v.toLocaleString("en-US"),
  xFmt,
  yDomain,
  reference,
  tipLabel,
}: {
  data: Row[];
  x: string;
  series: SeriesDef[];
  height?: number;
  fmt?: Fmt;
  xFmt?: (v: unknown) => string;
  yDomain?: [number | "auto" | "dataMin" | "dataMax", number | "auto" | "dataMin" | "dataMax"];
  reference?: { value: number; label: string };
  /** Tooltip title from the whole data row, e.g. opponent, event and full date. */
  tipLabel?: TipLabel;
}) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: reference ? 72 : 12, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} stroke={INK.grid} />
          <XAxis dataKey={x} tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: INK.axis }} tickFormatter={xFmt} minTickGap={24} />
          <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(v) => fmt(v)} domain={yDomain} width={Y_AXIS_WIDTH} />
          <Tooltip
            cursor={{ stroke: INK.axis, strokeWidth: 1 }}
            content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} fmt={fmt} labelFmt={xFmt as ((l: unknown) => ReactNode) | undefined} tipLabel={tipLabel} />}
          />
          {reference && (
            <ReferenceLine
              y={reference.value}
              stroke={INK.secondary}
              strokeWidth={1.5}
              strokeDasharray="6 4"
              ifOverflow="extendDomain"
              label={{ value: `${reference.label} ${fmt(reference.value)}`, position: "right", fill: INK.secondary, fontSize: 10.5 }}
            />
          )}
          {series.map((s, i) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={s.color ?? SERIES[i]}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              dot={{ r: 4, fill: s.color ?? SERIES[i], stroke: INK.surface, strokeWidth: 2 }}
              activeDot={{ r: 5.5, stroke: INK.surface, strokeWidth: 2 }}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
