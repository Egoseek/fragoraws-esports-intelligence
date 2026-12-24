import Link from "next/link";
import { cn } from "@/lib/utils";
import type { NavItem } from "./nav-config";

/** Presentational nav link, shared by the static shell (fallback) and the live client link. */
export function NavLinkView({ item, href, active = false, onNavigate }: { item: NavItem; href: string; active?: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium text-sidebar-foreground/70 transition-colors",
        "hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
        active && "bg-sidebar-accent text-sidebar-foreground",
      )}
    >
      <span
        aria-hidden
        className={cn("absolute top-1/2 left-0 h-4 w-0.5 -translate-y-1/2 rounded-full bg-primary opacity-0 transition-opacity", active && "opacity-100")}
      />
      <Icon className={cn("size-4 shrink-0 text-sidebar-foreground/50 group-hover:text-sidebar-foreground/80", active && "text-primary")} />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}
