import Link from "next/link";
import type { ReactNode } from "react";
import { SERIES } from "@/lib/palette";
import { cn } from "@/lib/utils";

export type BarRow = {
  key: string;
  label: ReactNode;
  value: number | null;
  display: ReactNode;
  sub?: ReactNode;
  href?: string;
  color?: string;
  title?: string;
};

/**
 * Horizontal bars in HTML: thin rounded bars from one baseline, value printed at
 * the tip, optional dashed reference line (e.g. league baseline) named in the legend.
 */
export function BarList({
  rows,
  max,
  reference,
  referenceLabel,
  className,
  barHeight = 8,
}: {
  rows: BarRow[];
  max?: number;
  reference?: number | null;
  referenceLabel?: string;
  className?: string;
  barHeight?: number;
}) {
  const top = max ?? Math.max(1e-9, ...rows.map((r) => r.value ?? 0), reference ?? 0);
  return (
    <div className={cn("flex flex-col gap-2.5", className)}>
      {rows.map((r) => {
        const w = r.value === null ? 0 : Math.max(0, Math.min(1, r.value / top));
        const label = r.href ? (
          <Link href={r.href} className="truncate hover:text-primary hover:underline">
            {r.label}
          </Link>
        ) : (
          <span className="truncate">{r.label}</span>
        );
        return (
          <div key={r.key} className="group grid grid-cols-[minmax(0,9.5rem)_1fr_auto] items-center gap-3" title={r.title}>
            <div className="flex min-w-0 flex-col text-[13px]">
              {label}
              {r.sub && <span className="truncate text-[11px] text-muted-foreground">{r.sub}</span>}
            </div>
            <div className="relative h-4">
              <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border" aria-hidden />
              <div
                className="absolute top-1/2 left-0 -translate-y-1/2 rounded-r-[4px] transition-[width] duration-500 group-hover:brightness-110"
                style={{ width: `${w * 100}%`, height: barHeight, background: r.color ?? SERIES[0] }}
                aria-hidden
              />
              {reference !== undefined && reference !== null && (
                <div
                  className="absolute -top-0.5 -bottom-0.5 border-l-[1.5px] border-dashed border-muted-foreground"
                  style={{ left: `${Math.min(1, reference / top) * 100}%` }}
                  aria-hidden
                />
              )}
            </div>
            <div className="tabular min-w-12 text-right text-[13px] font-medium">{r.display}</div>
          </div>
        );
      })}
      {reference !== undefined && reference !== null && referenceLabel && (
        <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="inline-block h-3 border-l-[1.5px] border-dashed border-muted-foreground" aria-hidden />
          {referenceLabel}
        </div>
      )}
    </div>
  );
}

/** Inline rate meter for table cells: thin bar + optional baseline tick. */
export function RateMeter({ value, baseline, color = SERIES[0], className }: { value: number | null | undefined; baseline?: number | null; color?: string; className?: string }) {
  return (
    <div className={cn("relative h-1.5 w-16 rounded-full bg-muted", className)} aria-hidden>
      {value !== null && value !== undefined && (
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }} />
      )}
      {baseline !== null && baseline !== undefined && (
        <div className="absolute -top-0.5 -bottom-0.5 w-px bg-foreground/70" style={{ left: `${Math.max(0, Math.min(1, baseline)) * 100}%` }} />
      )}
    </div>
  );
}
