"use client";

import type { ReactNode } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

/** A long list of choices on a half of the board: it looks like the chosen <Choice>, and opens. */
export function BoardSelect<T extends string>({ label, value, onChange, options, align, className }: { label: string; value: T; onChange: (v: T) => void; options: readonly { value: T; label: string; note?: ReactNode }[]; align?: "start" | "end"; className?: string }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger
        size="sm"
        aria-label={label}
        className={cn("min-w-0 border-0 bg-ink px-2.5 font-semibold text-(--half) hover:bg-ink hover:text-(--half) data-[state=open]:text-(--half) dark:bg-ink dark:hover:bg-ink [&>svg]:text-current [&>svg]:opacity-100", className)}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align={align}>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} note={o.note}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
