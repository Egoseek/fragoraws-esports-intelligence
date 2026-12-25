"use client";

import { Info } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** "i" button with an explanation. Opens on hover, tap and keyboard, so phones can read it too. */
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
          className="relative inline-grid size-4 place-items-center rounded-full text-muted-foreground/80 after:absolute after:-inset-1.5 hover:text-foreground"
        >
          <Info className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        sideOffset={6}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        className="block w-auto max-w-80 px-3 py-2 text-xs leading-relaxed font-normal tracking-normal text-pretty normal-case"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
