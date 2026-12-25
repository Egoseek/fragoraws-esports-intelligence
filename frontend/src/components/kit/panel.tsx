import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { InfoTip } from "./info-tip";

/** Card section with a title row. `info` adds a methodology tooltip next to the title. */
export function Panel({
  title,
  description,
  info,
  action,
  footer,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  description?: ReactNode;
  info?: ReactNode;
  action?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("fade-in flex min-w-0 flex-col rounded-xl bg-card ring-1 ring-border print:block", className)}>
      {(title || action) && (
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-4 pt-4 print:break-after-avoid">
          <div className="min-w-0 grow basis-56">
            {title && (
              <h2 className="flex items-center gap-1.5 text-sm font-semibold tracking-tight">
                {title}
                {info && <InfoTip>{info}</InfoTip>}
              </h2>
            )}
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="flex max-w-full flex-wrap items-center gap-2">{action}</div>}
        </div>
      )}
      <div className={cn("min-w-0 flex-1 p-4", bodyClassName)}>{children}</div>
      {footer && <div className="border-t border-border px-4 py-2.5 text-[11px] text-muted-foreground">{footer}</div>}
    </section>
  );
}
