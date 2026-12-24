import { Suspense } from "react";
import { Logo } from "./logo";
import { NAV, NAV_GROUPS } from "./nav-config";
import { NavLink } from "./nav-link";
import { NavLinkView } from "./nav-link-view";

/** Navigation list. Links render statically first, then hydrate with active state + scope. */
export function NavList({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-5">
      {NAV_GROUPS.map((g) => (
        <div key={g.id} className="flex flex-col gap-0.5">
          <div className="px-3 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-sidebar-foreground/35 uppercase">{g.label}</div>
          {NAV.filter((n) => n.group === g.id).map((item) => (
            <Suspense key={item.href} fallback={<NavLinkView item={item} href={item.href} />}>
              <NavLink href={item.href} onNavigate={onNavigate} />
            </Suspense>
          ))}
        </div>
      ))}
    </nav>
  );
}

export function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar/95 lg:flex">
      <div className="flex h-14 items-center px-4">
        <Logo />
      </div>
      <div className="scrollbar-thin flex-1 overflow-y-auto px-2.5 py-4">
        <NavList />
      </div>
      <div className="border-t border-sidebar-border px-4 py-3 text-[11px] leading-relaxed text-sidebar-foreground/40">
        Data: GRID esports feed (hackathon license, local only). Not affiliated with Riot Games.
      </div>
    </aside>
  );
}
