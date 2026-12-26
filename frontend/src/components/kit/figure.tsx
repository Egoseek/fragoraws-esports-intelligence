import { ScopedLink } from "@/components/domain/links";
import { DASH, num } from "@/lib/format";
import { tip } from "@/lib/tip";
import { cn } from "@/lib/utils";

/** A rate as "51.4%" with a small percent sign. It takes the size and the typeface of the text around it. */
export function Rate({ value, digits = 1, className }: { value: number | null | undefined; digits?: number; className?: string }) {
  if (value === null || value === undefined) return <span className={cn("text-faint", className)}>{DASH}</span>;
  return (
    <span className={cn("whitespace-nowrap", className)}>
      {(value * 100).toFixed(digits)}
      <span className="ml-[0.04em] text-[0.62em]">%</span>
    </span>
  );
}

/** A rate above the number of rounds it comes from, for tables. From fewer than `min` rounds it is gray. */
export function RateOf({ rate, n, min = 20, digits = 1, left }: { rate: number | null; n: number; min?: number; digits?: number; left?: boolean }) {
  return (
    <span className={cn("flex flex-col gap-1", left ? "items-start" : "items-end")}>
      <Rate value={rate} digits={digits} className={cn("type-figure text-[1.375rem]", n < min && "text-faint")} />
      <span className="tabular text-xs leading-none whitespace-nowrap text-muted-foreground">of {num(n)}</span>
    </span>
  );
}

/** What a rate counts: "35 of 50 rounds". With `href` it opens the list of them. */
export function Count({ hits, n, unit, href, title, className }: { hits?: number | null; n: number; unit?: string; href?: string; title?: string; className?: string }) {
  const text = `${hits === undefined || hits === null ? "" : `${num(hits)} `}of ${num(n)}${unit ? ` ${unit}` : ""}`;
  if (!href || n === 0) return <span className={cn("tabular whitespace-nowrap", className)}>{text}</span>;
  return (
    <ScopedLink href={href} {...tip(title ?? "Open the list of these rounds")} className={cn("tabular quiet-link whitespace-nowrap", className)}>
      {text}
    </ScopedLink>
  );
}
