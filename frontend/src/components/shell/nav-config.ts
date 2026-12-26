import { Bot, ClipboardList, Crosshair, FileText, LayoutDashboard, Map, ShieldHalf, Sparkles, Swords, UserRound, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; match?: string[] };

/** In the order of the work: prepare a match, look something up, go deeper into one topic, write it down. */
export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Prepare",
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboard },
      { href: "/prep", label: "Match Prep", icon: ClipboardList },
    ],
  },
  {
    label: "Look up",
    items: [
      { href: "/teams", label: "Teams", icon: ShieldHalf },
      { href: "/players", label: "Players", icon: UserRound },
      { href: "/matches", label: "Match Analysis", icon: Swords, match: ["/games"] },
      { href: "/maps", label: "Map Analytics", icon: Map },
    ],
  },
  {
    label: "Topics",
    items: [
      { href: "/operator", label: "Operator Profiler", icon: Crosshair },
      { href: "/utility", label: "Utility Analytics", icon: Sparkles },
    ],
  },
  {
    label: "Reports",
    items: [
      { href: "/assistant", label: "AI Scouting Assistant", icon: Bot },
      { href: "/reports", label: "Reports & Settings", icon: FileText },
    ],
  },
];

export const NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

export function isActive(item: NavItem, pathname: string) {
  if (item.href === "/") return pathname === "/";
  return [item.href, ...(item.match ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
