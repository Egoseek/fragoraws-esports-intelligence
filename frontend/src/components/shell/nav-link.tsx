"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { mergeScope, scopeQuery } from "@/lib/scope";
import { isActive, NAV } from "./nav-config";
import { NavLinkView } from "./nav-link-view";

/** Live nav link: highlights the active route and carries the global scope (URL params). */
export function NavLink({ href, onNavigate }: { href: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const item = NAV.find((n) => n.href === href)!;
  return <NavLinkView item={item} href={mergeScope(href, scopeQuery(sp))} active={isActive(item, pathname)} onNavigate={onNavigate} />;
}
