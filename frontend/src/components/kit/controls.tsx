import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The choices of one page or one part of it, in a row: pickers, <Segmented>, <Select>. They all get the same height. The filters for every page stand in the strip. */
export function Controls({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("no-print flex flex-wrap items-end gap-x-5 gap-y-3 [&_[role=radio]]:h-9", className)}>{children}</div>;
}

/** One choice with its name above it. Give the control inside the same `aria-label`. */
export function Control({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="text-xs text-muted-foreground" aria-hidden>
        {label}
      </span>
      {children}
    </div>
  );
}
