"use client";

import { Fragment } from "react";
import { Logo } from "./logo";
import { MenuButton } from "./menu";
import { NAV_GROUPS } from "./nav-config";
import { NavLink } from "./nav-link";
import { SearchButton } from "./search";

/** The bar at the top of the page. It scrolls away: then the board carries the menu and the search. */
export function Header() {
  return (
    <header className="no-print flex h-14 items-center gap-[clamp(0.75rem,1.25vw,1.875rem)] px-(--m)">
      <MenuButton className="-ml-2 xl:hidden" />
      <Logo className="xl:max-[1379px]:hidden" />
      <nav aria-label="Main" className="hidden min-w-0 xl:block">
        <ul className="flex items-center">
          {NAV_GROUPS.map((g, i) => (
            <Fragment key={g.label}>
              {i > 0 && <li aria-hidden className="mx-[clamp(0.2rem,0.42vw,0.75rem)] h-4.5 w-px bg-border" />}
              {g.items.map((item) => (
                <li key={item.href}>
                  <NavLink item={item} look="bar" />
                </li>
              ))}
            </Fragment>
          ))}
        </ul>
      </nav>
      <SearchButton className="ml-auto" />
    </header>
  );
}
