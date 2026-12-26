import { ChevronsUpDown, X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

const TONE = { us: "bg-us", them: "bg-them", open: "bg-foreground" } as const;
export type FieldTone = keyof typeof TONE;

/** A team or a player as a big field, in the color that it has on the page. White: nothing is chosen yet. */
export function BoardField({ tone, label, onClear, children }: { tone: FieldTone; label: string; /** Without it the field cannot be emptied. */ onClear?: () => void; /** A picker with a <BoardFieldButton> as its trigger. */ children: ReactNode }) {
  return (
    <div className={cn("on-color flex h-[clamp(3rem,3.6vw,4rem)] min-w-0 flex-1 text-ink phone:w-full phone:flex-none", TONE[tone])}>
      {children}
      {onClear && (
        <button type="button" aria-label={`Clear the ${label.toLowerCase()}`} onClick={onClear} className="grid w-11 shrink-0 place-items-center hover:bg-black/14 focus-visible:-outline-offset-3">
          <X className="size-5" strokeWidth={2.4} aria-hidden />
        </button>
      )}
    </div>
  );
}

/** The chosen name, or what to choose. A click opens the list of the picker around it. */
export function BoardFieldButton({ label, name, placeholder, ...rest }: Omit<ComponentProps<"button">, "name"> & { label: string; name: string | undefined; placeholder: string }) {
  return (
    <button
      type="button"
      aria-label={name ? `${label}: ${name}` : label}
      className="flex min-w-0 flex-1 items-center justify-between gap-3 px-4 text-left text-[clamp(1.0625rem,1.3vw,1.5rem)] font-semibold hover:bg-black/8 focus-visible:-outline-offset-3"
      {...rest}
    >
      <span className="truncate">{name ?? placeholder}</span>
      <ChevronsUpDown className="size-[1.1em] shrink-0" strokeWidth={2.4} aria-hidden />
    </button>
  );
}
