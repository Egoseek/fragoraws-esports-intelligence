"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Compact single-choice control (radiogroup). Options are [value, label] pairs. */
export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: [T, ReactNode][];
  className?: string;
}) {
  return (
    <div className={cn("flex w-fit rounded-md p-0.5 ring-1 ring-border", className)} role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] whitespace-nowrap text-muted-foreground hover:text-foreground",
            value === v && "bg-muted text-foreground",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
