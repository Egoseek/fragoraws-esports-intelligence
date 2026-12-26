import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { InfoTip } from "./info-tip";

/** One big figure with what it counts below it. Put it into a <StatGrid>. */
export function StatTile({
  label,
  value,
  sub,
  info,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  /** A second line: the sample size, or what the figure is compared with. */
  sub?: ReactNode;
  info?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col-reverse justify-end gap-3.5", className)}>
      <dt className="text-sm leading-snug text-muted-foreground">
        <span className="flex items-center gap-1 text-[0.9375rem] font-semibold text-foreground">
          {label}
          {info && <InfoTip>{info}</InfoTip>}
        </span>
        {sub && <span className="block">{sub}</span>}
      </dt>
      <dd className="type-figure text-(length:--stat) leading-[0.74]">{value}</dd>
    </div>
  );
}

/** Figures side by side. `big` is for the few numbers that open a page. */
export function StatGrid({ children, big, className }: { children: ReactNode; big?: boolean; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-[repeat(auto-fit,minmax(min(9.5rem,45%),1fr))] gap-x-(--g) gap-y-8", big ? "[--stat:clamp(2.75rem,4.6vw,5.5rem)]" : "[--stat:clamp(2.25rem,3.2vw,3.75rem)]", className)}>
      {children}
    </dl>
  );
}
