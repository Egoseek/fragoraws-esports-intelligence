"use client";

import type { UseQueryResult } from "@tanstack/react-query";
import { AlertTriangle, DatabaseZap, Inbox, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

export function EmptyState({ title = "Nothing to show", children, className }: { title?: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border px-6 py-10 text-center", className)}>
      <Inbox className="size-5 text-muted-foreground" aria-hidden />
      <div className="text-sm font-medium">{title}</div>
      {children && <div className="max-w-md text-xs text-muted-foreground">{children}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: Error; onRetry?: () => void; className?: string }) {
  const api = error instanceof ApiError ? error : null;
  const offline = api?.status === 0 || api?.code === "database_unavailable";
  const notFound = api?.status === 404;
  const Icon = offline ? DatabaseZap : AlertTriangle;
  return (
    <div role="alert" className={cn("flex flex-col items-center justify-center gap-2 rounded-lg border border-bad/30 bg-bad/5 px-6 py-8 text-center", className)}>
      <Icon className="size-5 text-bad" aria-hidden />
      <div className="text-sm font-medium">{notFound ? "Not found" : offline ? "Data service unavailable" : "Something went wrong"}</div>
      <div className="max-w-md text-xs text-muted-foreground">{error.message}</div>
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
    <div className={cn("flex flex-col gap-2.5", className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-6" style={{ width: `${92 - ((i * 17) % 35)}%` }} />
      ))}
    </div>
  );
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
  if (isEmpty?.(query.data)) return <>{empty ?? <EmptyState className={className}>No data matches the current scope. Try widening the filters.</EmptyState>}</>;
  return (
    <div className={cn("transition-opacity duration-200", query.isPlaceholderData && "pointer-events-none opacity-55", className)} aria-busy={query.isFetching}>
      {children(query.data)}
    </div>
  );
}
