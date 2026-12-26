"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { useScope } from "@/lib/scope";
import { cn } from "@/lib/utils";

/** Internal link that keeps the current analysis scope. */
export function ScopedLink({ href, className, children, ...rest }: Omit<ComponentProps<typeof Link>, "href"> & { href: string; children: ReactNode }) {
  const { withScope } = useScope();
  return (
    <Link href={withScope(href)} className={className} {...rest}>
      {children}
    </Link>
  );
}

const linkCls = "font-semibold text-foreground underline-offset-3 hover:underline";

export function TeamLink({ id, name, className }: { id: string | null | undefined; name: string | null | undefined; className?: string }) {
  if (!id) return <span className={className}>{name ?? "–"}</span>;
  return (
    <ScopedLink href={`/teams/${encodeURIComponent(id)}`} className={cn(linkCls, className)}>
      {name ?? id}
    </ScopedLink>
  );
}

export function PlayerLink({ id, name, className }: { id: string; name: string; className?: string }) {
  return (
    <ScopedLink href={`/players/${encodeURIComponent(id)}`} className={cn(linkCls, className)}>
      {name}
    </ScopedLink>
  );
}

export function MapLink({ map, className, children }: { map: string; className?: string; children?: ReactNode }) {
  return (
    <ScopedLink href={`/maps/${encodeURIComponent(map)}`} className={cn(linkCls, className)}>
      {children ?? map.charAt(0).toUpperCase() + map.slice(1)}
    </ScopedLink>
  );
}

/** "All players →": the way from a short list to the whole page. */
export function MoreLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <ScopedLink href={href} className={cn("no-print inline-flex min-h-7 shrink-0 items-center gap-2 text-sm font-semibold underline-offset-3 hover:underline", className)}>
      {children} <ArrowRight className="size-3.5" strokeWidth={2.4} aria-hidden />
    </ScopedLink>
  );
}

/** The first cell of a list of teams or players: the name in wide letters, a second line below it, and the place in the list. */
export function NameCell({ href, name, sub, rank, className }: { href: string; name: ReactNode; sub?: ReactNode; rank?: number; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-3.5", className)}>
      {rank !== undefined && <span className={cn("type-figure grid h-9 w-8 shrink-0 place-items-center text-xl", rank === 1 ? "bg-foreground text-ink" : "bg-muted text-muted-foreground")}>{rank}</span>}
      <span className="min-w-0">
        <ScopedLink href={href} className="type-wide block truncate text-base leading-tight underline-offset-3 hover:underline">
          {name}
        </ScopedLink>
        {sub && <span className="block truncate text-xs leading-tight text-muted-foreground">{sub}</span>}
      </span>
    </span>
  );
}
