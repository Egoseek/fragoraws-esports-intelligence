"use client";

import { Menu as MenuIcon, X } from "lucide-react";
import { SeasonChoices } from "@/components/season/switch";
import { Dialog, DialogClose, DialogTitle, PaneContent } from "@/components/ui/dialog";
import { menuOverlay, useOverlay } from "@/lib/overlays";
import { cn } from "@/lib/utils";
import { DataNote } from "./data-source";
import { NAV_GROUPS } from "./nav-config";
import { NavLink } from "./nav-link";

export function MenuButton({ className }: { className?: string }) {
  return (
    <button type="button" aria-label="Open the menu" aria-haspopup="dialog" onClick={() => menuOverlay.set(true)} className={cn("grid size-10 shrink-0 place-items-center hover:bg-accent", className)}>
      <MenuIcon className="size-5" aria-hidden />
    </button>
  );
}

/** The whole menu, for narrow windows and for the closed board. It opens on our side of the seam. */
export function MenuPane() {
  const open = useOverlay(menuOverlay);
  const close = () => menuOverlay.set(false);
  return (
    <Dialog open={open} onOpenChange={menuOverlay.set}>
      <PaneContent
        side="left"
        className="menu-pane"
        aria-describedby={undefined}
        onCloseAutoFocus={menuOverlay.restoreFocus}
        onOpenAutoFocus={(e) => {
          const here = (e.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>("[aria-current]");
          if (!here) return;
          e.preventDefault();
          here.focus();
        }}
      >
        <div className="on-color flex h-14 shrink-0 items-center justify-between bg-us pr-(--g) pl-(--m) text-ink">
          <DialogTitle className="type-wide text-xl">Menu</DialogTitle>
          <DialogClose className="-mr-2.5 flex h-8 items-center gap-2 px-2.5 text-sm font-semibold hover:bg-black/14">
            Close <X className="size-4" strokeWidth={2.4} aria-hidden />
          </DialogClose>
        </div>
        <nav aria-label="Main">
          {NAV_GROUPS.map((g) => (
            <ul key={g.label} aria-label={g.label} className="border-b border-border py-3 pr-(--g) pl-(--m)">
              {g.items.map((item) => (
                <li key={item.href}>
                  <NavLink item={item} look="list" onNavigate={close} />
                </li>
              ))}
            </ul>
          ))}
        </nav>
        <div className="mt-auto pt-5 pr-(--g) pl-(--m)">
          <p className="mb-2 text-sm text-muted-foreground" aria-hidden>
            Season style
          </p>
          <SeasonChoices look="row" />
        </div>
        <p className="py-4 pr-(--g) pl-(--m) text-xs text-pretty text-faint">
          <DataNote />
        </p>
      </PaneContent>
    </Dialog>
  );
}
