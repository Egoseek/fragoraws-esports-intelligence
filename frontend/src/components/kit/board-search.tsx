"use client";

import { Search, X } from "lucide-react";
import { useRef } from "react";

/** The big search field on the board of a list. It filters the list below while someone types. */
export function BoardSearch({ value, onChange, label, note, maxLength = 60 }: { value: string; onChange: (v: string) => void; /** What to search: "Search teams". It is also the placeholder. */ label: string; /** At the right end, for example how many there are. */ note?: string; maxLength?: number }) {
  const field = useRef<HTMLInputElement>(null);
  return (
    <div className="flex h-[clamp(3rem,3.6vw,4rem)] shrink-0 items-center gap-3 bg-foreground px-4 text-[clamp(1.0625rem,1.3vw,1.5rem)] text-ink focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-foreground">
      <Search className="size-[1.1em] shrink-0" strokeWidth={2.4} aria-hidden />
      <input
        ref={field}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onChange("")}
        maxLength={maxLength}
        autoComplete="off"
        spellCheck={false}
        aria-label={label}
        placeholder={label}
        className="h-full min-w-0 flex-1 bg-transparent font-semibold !outline-none placeholder:text-ink placeholder:opacity-100"
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear the search"
          onClick={() => {
            onChange("");
            field.current?.focus();
          }}
          className="-mr-2 grid size-9 place-items-center hover:bg-black/14 focus-visible:-outline-offset-3 focus-visible:outline-ink"
        >
          <X className="size-5" strokeWidth={2.4} aria-hidden />
        </button>
      ) : (
        note && (
          <span className="text-sm font-medium whitespace-nowrap" aria-hidden>
            {note}
          </span>
        )
      )}
    </div>
  );
}
