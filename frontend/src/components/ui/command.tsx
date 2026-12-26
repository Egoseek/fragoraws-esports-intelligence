"use client";

import { Command as CommandPrimitive } from "cmdk";
import { Search } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A list with a search field, for example to choose one of 160 teams. */
function Command({ className, ...props }: ComponentProps<typeof CommandPrimitive>) {
  return <CommandPrimitive data-slot="command" className={cn("flex size-full flex-col overflow-hidden", className)} {...props} />;
}

function CommandInput({ className, ...props }: ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <label className="flex h-11 shrink-0 items-center gap-2.5 bg-foreground px-3 text-ink">
      <Search className="size-4 shrink-0" strokeWidth={2.4} aria-hidden />
      <CommandPrimitive.Input className={cn("h-full min-w-0 flex-1 bg-transparent text-base font-semibold outline-none placeholder:text-ink/65", className)} {...props} />
    </label>
  );
}

function CommandList({ className, ...props }: ComponentProps<typeof CommandPrimitive.List>) {
  return <CommandPrimitive.List className={cn("scrollbar-thin max-h-[min(20rem,var(--room,100dvh))] scroll-py-2 overflow-x-hidden overflow-y-auto p-2 outline-none", className)} {...props} />;
}

function CommandEmpty({ className, ...props }: ComponentProps<typeof CommandPrimitive.Empty>) {
  return <CommandPrimitive.Empty className={cn("px-2.5 py-4 text-sm text-muted-foreground", className)} {...props} />;
}

function CommandGroup({ className, ...props }: ComponentProps<typeof CommandPrimitive.Group>) {
  return <CommandPrimitive.Group className={cn("**:[[cmdk-group-heading]]:px-2.5 **:[[cmdk-group-heading]]:pt-1.5 **:[[cmdk-group-heading]]:pb-1 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:text-muted-foreground", className)} {...props} />;
}

/** The entry under the pointer or the arrow keys is a white block. */
function CommandItem({ className, ...props }: ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      className={cn(
        "group/command-item flex min-h-8 cursor-default items-center gap-2 px-2.5 py-1 text-sm font-medium outline-hidden select-none data-selected:bg-foreground data-selected:text-ink data-[disabled=true]:pointer-events-none data-[disabled=true]:text-faint [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className,
      )}
      {...props}
    />
  );
}

export { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList };
