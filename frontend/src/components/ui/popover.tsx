"use client";

import { Popover as PopoverPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const Popover = PopoverPrimitive.Root;
const PopoverTrigger = PopoverPrimitive.Trigger;

/** What opens over the page: raised, with a deep shadow instead of a frame. */
export const raised = "z-50 bg-popover text-popover-foreground shadow-[0_1.25rem_3.75rem_rgb(0_0_0/0.55)] outline-hidden data-[state=open]:animate-in data-[state=open]:duration-100 data-[state=open]:fade-in-0";

function PopoverContent({ className, align = "center", sideOffset = 4, ...props }: ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content data-slot="popover-content" align={align} sideOffset={sideOffset} className={cn(raised, "flex w-72 flex-col gap-2.5 p-3 text-sm", className)} {...props} />
    </PopoverPrimitive.Portal>
  );
}

export { Popover, PopoverContent, PopoverTrigger };
