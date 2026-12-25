"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Inputs that keep what is being typed to themselves and report a value only when it is complete
 * (Enter, leaving the field, or a pick in the calendar). Typing "2025" must not search the years 2, 20 and 202.
 * `key={value}` at the call site is not needed: the inner field restarts when the value changes from outside.
 */
export function NumberField({
  value,
  onCommit,
  min = 0,
  max = 99999,
  label,
  className,
}: {
  value: number;
  onCommit: (v: number) => void;
  min?: number;
  max?: number;
  label: string;
  className?: string;
}) {
  return <NumberDraft key={value} {...{ value, onCommit, min, max, label, className }} />;
}

function NumberDraft({ value, onCommit, min, max, label, className }: { value: number; onCommit: (v: number) => void; min: number; max: number; label: string; className?: string }) {
  const [draft, setDraft] = useState(String(value));
  const commit = () => {
    const n = Math.round(Number(draft));
    if (draft.trim() === "" || !Number.isFinite(n)) return setDraft(String(value));
    const next = Math.max(min, Math.min(max, n));
    setDraft(String(next));
    if (next !== value) onCommit(next);
  };
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      aria-label={label}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      className={cn("tabular h-8 w-20 rounded-lg bg-transparent px-2.5 text-xs ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
    />
  );
}

type DateFieldProps = { value: string | undefined; onCommit: (v: string | null) => void; min?: string; max?: string; label: string; className?: string };

export function DateField(props: DateFieldProps) {
  return <DateDraft key={props.value ?? ""} {...props} />;
}

function DateDraft({ value, onCommit, min, max, label, className }: DateFieldProps) {
  const [draft, setDraft] = useState(value ?? "");
  const commit = (v: string) => {
    if (v === (value ?? "")) return;
    if (v === "") onCommit(null);
    else if ((!min || v >= min) && (!max || v <= max)) onCommit(v);
  };
  return (
    <input
      type="date"
      aria-label={label}
      value={draft}
      min={min}
      max={max}
      onChange={(e) => {
        const v = e.target.value;
        setDraft(v);
        // A year is typed digit by digit (0002, 0020, ...): wait until the date lies in the data's range.
        if (v && (!min || v >= min) && (!max || v <= max)) commit(v);
      }}
      onBlur={() => (draft && ((min && draft < min) || (max && draft > max)) ? setDraft(value ?? "") : commit(draft))}
      onKeyDown={(e) => e.key === "Enter" && commit(draft)}
      className={className}
    />
  );
}
