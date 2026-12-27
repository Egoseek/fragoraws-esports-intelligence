"use client";

import { Fragment } from "react";
import { SeasonButton } from "@/components/season/switch";
import { Logo } from "./logo";
import { MenuButton } from "./menu";
import { NAV_GROUPS } from "./nav-config";
import { NavLink } from "./nav-link";
import { SearchButton } from "./search";

/**
 * The bar at the top of the page. It scrolls away: then the board carries the menu and the search.
 * On laptops of 1536 to 1640 pixels the name and the whole menu just fit in one line, so the words stand a little closer there.
 */
export function Header() {
  return (
    <header className="site-header no-print relative flex h-14 items-center gap-[clamp(0.75rem,1.25vw,1.875rem)] px-(--m)">
      <i className="header-ground absolute inset-0 -z-1 bg-background" aria-hidden />
      <MenuButton className="-ml-2 xl:hidden" />
      <Logo className="xl:max-[1535px]:hidden" />
      <nav aria-label="Main" className="hidden min-w-0 xl:block">
        <ul className="flex items-center">
          {NAV_GROUPS.map((g, i) => (
            <Fragment key={g.label}>
              {i > 0 && <li aria-hidden className="mx-[clamp(0.2rem,0.3vw,0.75rem)] h-4.5 w-px shrink-0 bg-border min-[1535px]:max-[1640px]:mx-[0.2vw]" />}
              {g.items.map((item) => (
                <li key={item.href}>
                  <NavLink item={item} look="bar" />
                </li>
              ))}
            </Fragment>
          ))}
        </ul>
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        <SeasonButton className="max-xl:size-10 phone:bg-transparent phone:text-foreground" />
        <SearchButton />
      </div>
    </header>
  );
}
