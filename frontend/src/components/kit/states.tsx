"use client";

import type { UseQueryResult } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useRef, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { useOpening } from "@/lib/opening";
import { cn } from "@/lib/utils";
import { Flag } from "./badges";

/** Nothing here: dashed, like everything that is open. */
export function EmptyState({ title = "Nothing to show", children, className }: { title?: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col justify-center gap-1.5 border-[1.5px] border-dashed border-line px-5 py-7", className)}>
      <div className="text-lg leading-snug font-bold">{title}</div>
      {children && <div className="max-w-xl text-sm text-pretty text-muted-foreground">{children}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: Error; onRetry?: () => void; className?: string }) {
  const api = error instanceof ApiError ? error : null;
  const offline = api?.status === 0 || api?.code === "database_unavailable";
  const notFound = api?.status === 404;
  return (
    <div role="alert" className={cn("flex flex-col items-start justify-center gap-2 bg-card px-5 py-6", className)}>
      <Flag tone="bad" sign={offline ? "caution" : "cross"}>
        {notFound ? "Not found" : offline ? "Data service unavailable" : "Something went wrong"}
      </Flag>
      <div className="max-w-xl text-sm text-pretty text-muted-foreground">{error.message}</div>
      {onRetry && !notFound && (
        <Button size="sm" variant="outline" onClick={onRetry} className="mt-1">
          <RefreshCw /> Retry
        </Button>
      )}
    </div>
  );
}

export function LoadingBlock({ className, rows = 4 }: { className?: string; rows?: number }) {
  return (
    <div className={cn("loading-block flex flex-col gap-px", className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className="flex h-11 items-center border-t border-border">
          <Skeleton className="h-3.5" style={{ width: `${72 - ((i * 17) % 35)}%` }} />
        </span>
      ))}
    </div>
  );
}

/** What was loaded opens like the other parts of the page, also when it comes later than they do. */
function Loaded(props: ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  useOpening(ref);
  return <div ref={ref} {...props} />;
}

/**
 * Renders a query's loading / error / empty / data states. While a filter change
 * refetches, the previous data stays on screen at reduced opacity (no skeleton flash).
 */
export function QueryView<T>({
  query,
  children,
  loading,
  isEmpty,
  empty,
  className,
}: {
  query: UseQueryResult<T, Error>;
  children: (data: T) => ReactNode;
  loading?: ReactNode;
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  className?: string;
}) {
  if (query.error && !query.data) return <ErrorState error={query.error} onRetry={() => query.refetch()} className={className} />;
  if (query.data === undefined) return <>{loading ?? <LoadingBlock className={className} />}</>;
  if (isEmpty?.(query.data)) return <>{empty ?? <EmptyState className={className}>Nothing matches the current filters. Try widening them.</EmptyState>}</>;
  return (
    <Loaded className={cn("transition-opacity duration-200", query.isPlaceholderData && "pointer-events-none opacity-55", className)} aria-busy={query.isFetching}>
      {children(query.data)}
    </Loaded>
  );
}
