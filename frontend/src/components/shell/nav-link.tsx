"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { scopeQuery } from "@/lib/scope";
import { isActive, NAV } from "./nav-config";
import { NavLinkView } from "./nav-link-view";

/** Live nav link: highlights the active route and carries the global scope (URL params). */
export function NavLink({ href, onNavigate }: { href: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const item = NAV.find((n) => n.href === href)!;
  const q = scopeQuery(sp);
  return <NavLinkView item={item} href={q ? `${href}?${q}` : href} active={isActive(item, pathname)} onNavigate={onNavigate} />;
}
