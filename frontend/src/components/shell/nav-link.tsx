"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { mergeScope, scopeQuery } from "@/lib/scope";
import { cn } from "@/lib/utils";
import { isActive, type NavItem } from "./nav-config";

type Look = "bar" | "list";

const LOOK: Record<Look, { base: string; active: string }> = {
  bar: {
    base: "block h-8 px-[clamp(0.3rem,0.52vw,0.8rem)] text-sm leading-8 whitespace-nowrap text-muted-foreground hover:text-foreground",
    active: "bg-foreground font-semibold text-ink hover:text-ink",
  },
  list: {
    base: "type-wide -mx-3 flex h-12 items-center px-3 text-[clamp(1.375rem,2vw,2.125rem)] tracking-[-0.02em] hover:bg-muted",
    active: "bg-foreground text-ink hover:bg-foreground",
  },
};

/** A link of the main menu. It marks the open page and takes the filters along. */
export function NavLink(props: { item: NavItem; look: Look; onNavigate?: () => void }) {
  // The address is unknown while the page is built ahead of time: the plain link stands in until then.
  return (
    <Suspense fallback={<View {...props} href={props.item.href} active={false} />}>
      <Live {...props} />
    </Suspense>
  );
}

function Live(props: { item: NavItem; look: Look; onNavigate?: () => void }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  return <View {...props} href={mergeScope(props.item.href, scopeQuery(sp))} active={isActive(props.item, pathname)} />;
}

function View({ item, look, href, active, onNavigate }: { item: NavItem; look: Look; href: string; active: boolean; onNavigate?: () => void }) {
  return (
    <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} className={cn(LOOK[look].base, active && LOOK[look].active)}>
      {item.label}
    </Link>
  );
}
