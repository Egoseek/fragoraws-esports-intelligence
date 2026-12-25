import {
  Bot,
  ClipboardList,
  Crosshair,
  FileText,
  LayoutDashboard,
  Map,
  ShieldHalf,
  Sparkles,
  Swords,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; group: "analyze" | "scout" | "system"; match?: string[] };

export const NAV: NavItem[] = [
  { href: "/", label: "Overview", icon: LayoutDashboard, group: "analyze" },
  { href: "/teams", label: "Teams", icon: ShieldHalf, group: "analyze" },
  { href: "/players", label: "Players", icon: UserRound, group: "analyze" },
  { href: "/matches", label: "Match Analysis", icon: Swords, group: "analyze", match: ["/games"] },
  { href: "/maps", label: "Map Analytics", icon: Map, group: "analyze" },
  { href: "/prep", label: "Match Prep", icon: ClipboardList, group: "scout" },
  { href: "/utility", label: "Utility Analytics", icon: Sparkles, group: "scout" },
  { href: "/operator", label: "Operator Profiler", icon: Crosshair, group: "scout" },
  { href: "/assistant", label: "AI Scouting Assistant", icon: Bot, group: "scout" },
  { href: "/reports", label: "Reports & Settings", icon: FileText, group: "system" },
];

export const NAV_GROUPS: { id: NavItem["group"]; label: string }[] = [
  { id: "analyze", label: "Analyze" },
  { id: "scout", label: "Scout" },
  { id: "system", label: "Workspace" },
];

export function isActive(item: NavItem, pathname: string) {
  if (item.href === "/") return pathname === "/";
  return [item.href, ...(item.match ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
