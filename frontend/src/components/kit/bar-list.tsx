import type { CSSProperties, ReactNode } from "react";
import { ScopedLink } from "@/components/domain/links";
import { INK } from "@/lib/palette";
import { tip } from "@/lib/tip";
import { cn } from "@/lib/utils";

export type BarRow = {
  key: string;
  label: ReactNode;
  value: number | null;
  display: ReactNode;
  sub?: ReactNode;
  href?: string;
  /** Only when the color means something: a team, a side. Counts stay gray. */
  color?: string;
  /** Too few rounds: the bar is only an outline. */
  few?: boolean;
  title?: string;
};

/** Flat bars from one baseline with the figure at the end of the row, and an optional white line to compare with. */
export function BarList({
  rows,
  max,
  reference,
  referenceLabel,
  className,
  barHeight = 12,
  wide,
}: {
  rows: BarRow[];
  max?: number;
  reference?: number | null;
  referenceLabel?: string;
  className?: string;
  barHeight?: number;
  /** More room for the names and their second line. */
  wide?: boolean;
}) {
  const top = max ?? Math.max(1e-9, ...rows.map((r) => r.value ?? 0), reference ?? 0);
  const line = reference !== undefined && reference !== null;
  return (
    <div className={className}>
      <ul className="border-b border-border">
        {rows.map((r) => {
          const w = r.value === null ? 0 : Math.max(0, Math.min(1, r.value / top)) * 100;
          const color = r.color ?? INK.bar;
          return (
            <li key={r.key} className={cn("grid min-h-11 items-center gap-3.5 border-t border-border py-1.5", wide ? "grid-cols-[minmax(0,13.5rem)_1fr_auto] phone:grid-cols-[minmax(0,10rem)_1fr_auto]" : "grid-cols-[minmax(0,10rem)_1fr_auto]")} {...(r.title ? tip(r.title) : {})}>
              <span className="flex min-w-0 flex-col text-[0.9375rem] leading-tight font-semibold">
                {r.href ? (
                  <ScopedLink href={r.href} className={cn("hover:underline", wide ? "text-balance" : "truncate")}>
                    {r.label}
                  </ScopedLink>
                ) : (
                  <span className={wide ? "text-balance" : "truncate"}>{r.label}</span>
                )}
                {r.sub && <span className={cn("text-xs leading-snug font-normal text-muted-foreground", wide ? "wide:truncate" : "truncate")}>{r.sub}</span>}
              </span>
              <span className="relative" style={{ height: barHeight }} aria-hidden>
                <i data-grow="right" className={cn("absolute inset-y-0 left-0", r.few && "sketched")} style={{ width: `${w.toFixed(2)}%`, ...(r.few ? { "--sketch": color } : { background: color }) } as CSSProperties} />
                {line && <i className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-foreground" style={{ left: `${Math.min(1, reference / top) * 100}%` }} />}
              </span>
              <span className="type-figure min-w-14 text-right text-[1.375rem]">{r.display}</span>
            </li>
          );
        })}
      </ul>
      {line && referenceLabel && (
        <p className="mt-2.5 flex items-center gap-2 text-xs text-muted-foreground">
          <i className="h-3.5 w-0.5 bg-foreground" aria-hidden />
          {referenceLabel}
        </p>
      )}
    </div>
  );
}

/** A small rate bar for table cells, with an optional line to compare with. */
export function RateMeter({ value, baseline, color = INK.bar, className }: { value: number | null | undefined; baseline?: number | null; color?: string; className?: string }) {
  const at = (v: number) => `${(Math.max(0, Math.min(1, v)) * 100).toFixed(2)}%`;
  return (
    <span className={cn("relative block h-2 w-16 bg-muted", className)} aria-hidden>
      {value !== null && value !== undefined && <i data-grow="right" className="absolute inset-y-0 left-0" style={{ width: at(value), background: color }} />}
      {baseline !== null && baseline !== undefined && <i className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 bg-foreground" style={{ left: at(baseline) }} />}
    </span>
  );
}
