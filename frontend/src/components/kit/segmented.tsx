"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const ON = {
  plain: "bg-foreground",
  us: "bg-us",
  them: "bg-them",
  attack: "bg-attack",
  defense: "bg-defense",
} as const;

/** One choice out of a few. An option is [value, label], or [value, label, tone] when the choice is a side. */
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
  options: readonly (readonly [T, ReactNode, (keyof typeof ON)?])[];
  className?: string;
}) {
  return (
    <div className={cn("flex w-fit max-w-full flex-wrap gap-0.5", className)} role="radiogroup" aria-label={label}>
      {options.map(([v, text, tone]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "inline-flex h-7.5 items-center gap-1.5 px-3 text-sm font-semibold whitespace-nowrap transition-colors duration-200 focus-visible:z-10",
            value === v ? cn("text-ink", ON[tone ?? "plain"]) : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
