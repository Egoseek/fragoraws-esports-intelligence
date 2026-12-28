import { ClipboardList, Cpu, Crosshair, FileText, LayoutDashboard, Map, NotebookPen, ShieldHalf, Sparkles, Swords, UserRound, type LucideIcon } from "lucide-react";

/** `board` is the big name on the board of this page. `machine`: the entry has the lime mark of the AI match analysis. `also`: the search finds it with these words, too. */
export type NavItem = { href: string; label: string; icon: LucideIcon; match?: string[]; board?: string; machine?: boolean; also?: string };

/** In the order of the work: prepare a match, look something up, go deeper into one topic, write it down. */
export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Prepare",
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboard },
      { href: "/prep", label: "Match Prep", icon: ClipboardList },
      { href: "/analysis", label: "AI Matchup", icon: Cpu, machine: true, also: "AI match analysis simulation" },
    ],
  },
  {
    label: "Look up",
    items: [
      { href: "/teams", label: "Teams", icon: ShieldHalf, board: "Teams" },
      { href: "/players", label: "Players", icon: UserRound, board: "Players" },
      { href: "/matches", label: "Match Analysis", icon: Swords, match: ["/games"], board: "Matches" },
      { href: "/maps", label: "Map Analytics", icon: Map, board: "Maps" },
    ],
  },
  {
    label: "Topics",
    items: [
      { href: "/operator", label: "Operator Profiler", icon: Crosshair, board: "Operator" },
      { href: "/utility", label: "Utility Analytics", icon: Sparkles, board: "Utility" },
    ],
  },
  {
    label: "Reports",
    items: [
      { href: "/assistant", label: "Scouting Desk", icon: NotebookPen, board: "Scouting Desk", also: "AI scouting assistant report question" },
      { href: "/reports", label: "Reports & Settings", icon: FileText, board: "Reports & Settings" },
    ],
  },
];

export const NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

export function isActive(item: NavItem, pathname: string) {
  if (item.href === "/") return pathname === "/";
  return [item.href, ...(item.match ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
