"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { takeOff } from "@/lib/flight";
import { mergeScope, scopeQuery } from "@/lib/scope";
import { cn } from "@/lib/utils";
import { MachineMark } from "@/components/domain/analysis-door";
import { isActive, type NavItem } from "./nav-config";

type Look = "bar" | "list";

const LOOK: Record<Look, { base: string; active: string }> = {
  bar: {
    base: "relative block h-8 px-[clamp(0.3rem,0.38vw,0.8rem)] text-sm leading-8 whitespace-nowrap text-muted-foreground transition-colors duration-150 hover:text-foreground min-[1535px]:max-[1640px]:px-[0.33vw]",
    active: "font-semibold text-ink hover:text-ink",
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
    <Link
      href={href}
      onClick={(e) => {
        if (!active && !e.ctrlKey && !e.metaKey && !e.shiftKey) takeOff(e.currentTarget);
        onNavigate?.();
      }}
      aria-current={active ? "page" : undefined}
      className={cn(LOOK[look].base, active && LOOK[look].active)}
    >
      {active && look === "bar" && <i className="nav-mark absolute inset-0 bg-foreground" aria-hidden />}
      {item.machine && <MachineMark className={look === "bar" ? "mr-1.5" : "mr-3"} />}
      <span data-fly={item.board} className="relative inline-block">
        {item.label}
      </span>
    </Link>
  );
}
