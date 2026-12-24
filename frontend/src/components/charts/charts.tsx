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
  type TooltipContentProps,
} from "recharts";
import { INK, SERIES } from "@/lib/palette";

const AXIS_TICK = { fill: INK.secondary, fontSize: 11 };

export type SeriesDef = { key: string; label: string; color?: string };

type Fmt = (v: number) => string;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

function ChartTooltip({ active, payload, label, fmt, labelFmt }: Partial<TooltipContentProps<number, string>> & { fmt: Fmt; labelFmt?: (l: unknown) => ReactNode }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-36 rounded-lg bg-popover px-3 py-2 text-xs shadow-xl ring-1 ring-border">
      <div className="mb-1 font-medium text-foreground">{labelFmt ? labelFmt(label) : String(label)}</div>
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
}: {
  data: Row[];
  x: string;
  series: SeriesDef[];
  height?: number;
  fmt?: Fmt;
  xFmt?: (v: unknown) => string;
  yDomain?: [number | "auto", number | "auto"];
  reference?: { value: number; label: string };
  /** Label every category (long names are truncated; the tooltip shows the full name). */
  allTicks?: boolean;
  /** Shorter axis-tick label than the tooltip's (defaults to xFmt). */
  tickFmt?: (v: unknown) => string;
}) {
  const maxChars = allTicks ? Math.max(6, Math.floor(70 / Math.max(1, data.length)) + 6) : 99;
  const tickFmt = (v: unknown) => {
    const s = axisFmt ? axisFmt(v) : xFmt ? xFmt(v) : String(v);
    return s.length > maxChars ? `${s.slice(0, maxChars - 1)}…` : s;
  };
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: reference ? 72 : 8, bottom: 0, left: -8 }} barGap={2} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke={INK.grid} />
          <XAxis
            dataKey={x}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={{ stroke: INK.axis }}
            tickFormatter={tickFmt}
            interval={allTicks ? 0 : "preserveStartEnd"}
            minTickGap={allTicks ? 0 : 8}
          />
          <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(v) => fmt(v)} domain={yDomain} width={48} />
          <Tooltip
            cursor={{ fill: "rgba(160,180,210,0.06)" }}
            content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} fmt={fmt} labelFmt={xFmt as ((l: unknown) => ReactNode) | undefined} />}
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
}: {
  data: Row[];
  x: string;
  series: SeriesDef[];
  height?: number;
  fmt?: Fmt;
  xFmt?: (v: unknown) => string;
  yDomain?: [number | "auto" | "dataMin" | "dataMax", number | "auto" | "dataMin" | "dataMax"];
  reference?: { value: number; label: string };
}) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: reference ? 72 : 12, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} stroke={INK.grid} />
          <XAxis dataKey={x} tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: INK.axis }} tickFormatter={xFmt} minTickGap={24} />
          <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(v) => fmt(v)} domain={yDomain} width={48} />
          <Tooltip
            cursor={{ stroke: INK.axis, strokeWidth: 1 }}
            content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} fmt={fmt} labelFmt={xFmt as ((l: unknown) => ReactNode) | undefined} />}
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
