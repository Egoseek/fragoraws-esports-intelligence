"use client";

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

const linkCls = "font-medium text-foreground hover:text-primary hover:underline underline-offset-2";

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
