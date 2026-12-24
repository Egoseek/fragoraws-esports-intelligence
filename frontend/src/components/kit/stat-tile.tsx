import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { InfoTip } from "./info-tip";

/** Stat tile: label, value (proportional figures), optional sub-line (sample size, context). */
export function StatTile({
  label,
  value,
  sub,
  info,
  accent,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  info?: ReactNode;
  accent?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("fade-in relative overflow-hidden rounded-xl bg-card px-4 py-3.5 ring-1 ring-border", className)}>
      {accent && <div aria-hidden className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent" />}
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {label}
        {info && <InfoTip>{info}</InfoTip>}
      </div>
      <div className="mt-1.5 text-2xl font-semibold tracking-tight">{value}</div>
      {sub && <div className="mt-1 text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function StatGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6", className)}>{children}</div>;
}
