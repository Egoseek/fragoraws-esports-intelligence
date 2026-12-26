import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { InlineInfo } from "./info-tip";

/**
 * A part inside a section, for example one of two columns: a line, a title and what to know before reading it.
 * `major` gives it the heading of a section, for columns that stand side by side on the top level.
 */
export function Panel({
  title,
  description,
  info,
  action,
  footer,
  major,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  description?: ReactNode;
  /** How the numbers are made, behind an "i". */
  info?: ReactNode;
  action?: ReactNode;
  footer?: ReactNode;
  major?: boolean;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  const Title = major ? "h2" : "h3";
  return (
    <section className={cn("flex min-w-0 flex-col print:block", className)}>
      {(title || action) && (
        <div className={cn("mb-3.5 flex flex-wrap items-start justify-between gap-x-5 gap-y-2 print:break-inside-avoid print:break-after-avoid", major ? "part-line border-t-2 border-foreground pt-4" : "border-t border-line pt-3")}>
          <div className="min-w-0 grow basis-56">
            {title && (
              <Title className={cn(major ? "type-wide text-[clamp(1.25rem,1.75vw,1.875rem)] leading-[1.05] tracking-[-0.02em]" : "text-lg leading-snug font-bold")}>
                {title}
                {info && <InlineInfo>{info}</InlineInfo>}
              </Title>
            )}
            {description && <p className="mt-1 max-w-172 text-sm text-pretty text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="flex max-w-full flex-wrap items-center gap-2">{action}</div>}
        </div>
      )}
      <div className={cn("min-w-0 flex-1", bodyClassName)}>{children}</div>
      {footer && <div className="mt-3 max-w-[92ch] text-xs text-pretty text-faint">{footer}</div>}
    </section>
  );
}

/** Small print under a chart or a table: how to read it, and what it leaves out. */
export function Note({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("mt-3.5 max-w-[92ch] text-xs text-pretty text-faint", className)}>{children}</p>;
}
