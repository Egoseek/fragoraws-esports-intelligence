"use client";

import { Info } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** "i" button with an explanation. Opens on hover, tap and keyboard, so phones can read it too. For one short line, use tip() instead. */
export function InfoTip({ children, label = "How this is calculated" }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  const hovering = useRef(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onPointerEnter={(e) => {
            if (e.pointerType !== "mouse") return;
            hovering.current = true;
            setOpen(true);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType !== "mouse") return;
            hovering.current = false;
            setOpen(false);
          }}
          // The mouse already opened it by hovering: a click should not close it again.
          onClick={(e) => hovering.current && e.preventDefault()}
          className="no-print relative inline-grid size-5 shrink-0 place-items-center text-muted-foreground after:absolute after:-inset-1 hover:text-foreground data-[state=open]:text-foreground"
        >
          <Info className="size-4" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        sideOffset={6}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        className="block w-auto max-w-80 bg-foreground px-3 py-2 font-sans text-xs leading-normal font-medium tracking-normal text-pretty text-ink shadow-none ring-0 [font-stretch:100%]"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

/** The "i" at the end of a heading. It stays with the last word when the heading takes two lines. */
export function InlineInfo({ children }: { children: ReactNode }) {
  return (
    <span className="ml-2 inline-flex align-middle leading-none">
      <InfoTip>{children}</InfoTip>
    </span>
  );
}
