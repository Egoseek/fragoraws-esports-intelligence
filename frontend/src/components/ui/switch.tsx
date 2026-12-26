"use client";

import { Switch as SwitchPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Off: an outline with the block on the left. On: filled, with the block on the right. */
function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn("relative inline-flex h-5 w-9 shrink-0 items-center ring-2 ring-line ring-inset after:absolute after:-inset-2 hover:ring-muted-foreground disabled:opacity-50 data-[state=checked]:bg-foreground data-[state=checked]:ring-foreground", className)}
      {...props}
    >
      <SwitchPrimitive.Thumb className="block size-3 translate-x-1 bg-muted-foreground transition-transform data-[state=checked]:translate-x-5 data-[state=checked]:bg-ink" />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
