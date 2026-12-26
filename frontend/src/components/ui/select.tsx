"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { Select as SelectPrimitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { field } from "./input";
import { raised } from "./popover";

const Select = SelectPrimitive.Root;
const SelectValue = SelectPrimitive.Value;

function SelectGroup({ className, ...props }: ComponentProps<typeof SelectPrimitive.Group>) {
  return <SelectPrimitive.Group className={cn("pt-1", className)} {...props} />;
}

function SelectTrigger({ className, size = "default", children, ...props }: ComponentProps<typeof SelectPrimitive.Trigger> & { size?: "sm" | "default" }) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      className={cn(field, "flex w-fit items-center justify-between gap-2 text-sm whitespace-nowrap select-none data-placeholder:text-muted-foreground [&>span]:min-w-0 [&>span]:truncate [&_svg]:pointer-events-none [&_svg]:shrink-0", size === "sm" ? "h-7.5 px-2.5" : "h-9", className)}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDown className="size-4 opacity-60" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

function SelectContent({ className, children, position = "popper", align = "start", sideOffset = 4, ...props }: ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        data-slot="select-content"
        position={position}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={8}
        className={cn(raised, "relative max-h-[min(26rem,var(--radix-select-content-available-height))] min-w-[max(11rem,var(--radix-select-trigger-width))] overflow-hidden", className)}
        {...props}
      >
        <SelectPrimitive.ScrollUpButton className="flex h-6 items-center justify-center">
          <ChevronUp className="size-4" />
        </SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="p-2">{children}</SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="flex h-6 items-center justify-center">
          <ChevronDown className="size-4" />
        </SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

function SelectLabel({ className, ...props }: ComponentProps<typeof SelectPrimitive.Label>) {
  return <SelectPrimitive.Label className={cn("px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground", className)} {...props} />;
}

/** `note` stands at the right edge, for example how many maps an event has. The chosen entry is a white block. */
function SelectItem({ className, children, note, ...props }: ComponentProps<typeof SelectPrimitive.Item> & { note?: ReactNode }) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        "group/item flex min-h-8 cursor-default items-center justify-between gap-6 px-2.5 py-1 text-sm font-medium outline-hidden select-none data-disabled:pointer-events-none data-disabled:text-faint data-highlighted:bg-accent data-[state=checked]:bg-foreground data-[state=checked]:font-semibold data-[state=checked]:text-ink data-[state=checked]:data-highlighted:bg-mid",
        className,
      )}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      {note !== undefined && <span className="tabular text-xs text-muted-foreground group-data-[state=checked]/item:text-ink">{note}</span>}
    </SelectPrimitive.Item>
  );
}

export { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue };
