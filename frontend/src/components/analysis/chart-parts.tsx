import type { CSSProperties, ReactNode } from "react";
import type { Who } from "@/lib/analysis/data";
import { PACE } from "@/lib/analysis/script";
import { cn } from "@/lib/utils";

/** The moment of the stage at which a part appears. The page animates it by itself, with the time of a watch. */
export const at = (ms: number): CSSProperties => ({ "--at": `${Math.round(ms / PACE)}ms` }) as CSSProperties;

/** What a color stands for: a team, a side, or nothing special. */
export type Tone = Who | "attack" | "defense" | "none";
const GROUND: Record<Tone, string> = { us: "bg-us", them: "bg-them", attack: "bg-attack", defense: "bg-defense", none: "bg-foreground" };
export type Named = { tone: Tone; name: string };

export const Swatch = ({ tone, className }: { tone: Tone; className?: string }) => <i className={cn("size-2.5 shrink-0", GROUND[tone], className)} aria-hidden />;

/** Which color is what, and a sentence about the chart. */
export function Legend({ of, children, className }: { of: readonly Named[]; children?: ReactNode; className?: string }) {
  return (
    <p className={cn("flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-muted-foreground", className)}>
      {of.map(({ tone, name }) => (
        <span key={name} className="flex items-center gap-1.5">
          <Swatch tone={tone} />
          {name}
        </span>
      ))}
      {children}
    </p>
  );
}

/** A figure at the end of a pile stands on its color when the data shows a clear difference. */
export const litGround = (tone: Tone) => cn(GROUND[tone], "text-ink");
