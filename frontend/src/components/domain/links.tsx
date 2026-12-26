"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { takeOff } from "@/lib/flight";
import { mapName } from "@/lib/format";
import { useScope } from "@/lib/scope";
import { cn } from "@/lib/utils";

/** Internal link that keeps the current analysis scope. The clicked name flies to the board of the page that it opens (src/lib/flight.ts). */
export function ScopedLink({ href, className, children, onClick, ...rest }: Omit<ComponentProps<typeof Link>, "href"> & { href: string; children: ReactNode }) {
  const { withScope } = useScope();
  return (
    <Link
      href={withScope(href)}
      className={className}
      onClick={(e) => {
        if (!e.ctrlKey && !e.metaKey && !e.shiftKey) takeOff(e.currentTarget);
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </Link>
  );
}

const linkCls = "font-semibold text-foreground underline-offset-3 hover:underline";

export function TeamLink({ id, name, className, ...rest }: { id: string | null | undefined; name: string | null | undefined; className?: string; "data-fly"?: boolean; "data-seat"?: "left" | "right" }) {
  if (!id) return <span className={className}>{name ?? "–"}</span>;
  return (
    <ScopedLink href={`/teams/${encodeURIComponent(id)}`} className={cn(linkCls, className)} {...rest}>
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
      {children ?? mapName(map)}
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
          <span data-fly className="inline-block max-w-full truncate align-bottom">
            {name}
          </span>
        </ScopedLink>
        {sub && <span className="block truncate text-xs leading-tight text-muted-foreground">{sub}</span>}
      </span>
    </span>
  );
}
