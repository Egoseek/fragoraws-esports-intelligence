import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Check, Equal, Eye, FlaskConical, Play, User, X } from "lucide-react";
import type { ReactNode } from "react";
import { num } from "@/lib/format";
import { tip } from "@/lib/tip";
import { cn } from "@/lib/utils";

const SIGN = {
  up: ArrowUpRight,
  down: ArrowDownRight,
  equal: Equal,
  eye: Eye,
  flask: FlaskConical,
  user: User,
  play: Play,
  go: ArrowRight,
  check: Check,
  cross: X,
  caution: AlertTriangle,
} as const;

const FLAG = {
  good: "bg-good text-ink",
  bad: "bg-bad text-ink",
  warn: "bg-warn text-ink",
  plain: "bg-mid text-ink",
  open: "outline-[1.5px] -outline-offset-[1.5px] outline-dashed outline-muted-foreground text-foreground",
} as const;

export type FlagTone = keyof typeof FLAG;
export type FlagSign = keyof typeof SIGN;

/**
 * A square with a sign, and the word for it. Green, red and amber are verdicts, "plain" is a fact, "open" (dashed) is
 * something to check. The color never stands alone, so always give it words.
 */
export function Flag({ tone = "plain", sign, children, className }: { tone?: FlagTone; sign: FlagSign; children: ReactNode; className?: string }) {
  const Icon = SIGN[sign];
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm leading-5 font-semibold", className)}>
      <span className={cn("grid size-5 shrink-0 place-items-center", FLAG[tone])}>
        <Icon className="size-3.5" strokeWidth={2.4} fill={sign === "play" ? "currentColor" : "none"} aria-hidden />
      </span>
      <span>{children}</span>
    </span>
  );
}

/** Observation = computed directly from data. Hypothesis = an interpretation to verify on VOD. */
export function EvidenceBadge({ kind, children, className }: { kind: "observation" | "hypothesis"; /** What it means here, after a colon. */ children?: ReactNode; className?: string }) {
  const seen = kind === "observation";
  return (
    <Flag tone={seen ? "plain" : "open"} sign={seen ? "eye" : "flask"} className={className}>
      {seen ? "Observation" : "Hypothesis"}
      {children && <>: {children}</>}
    </Flag>
  );
}

/** A strength or a weakness: a rate whose 90% interval stays clear of the average. */
export function StrengthFlag({ good, children, className }: { good: boolean; children?: ReactNode; className?: string }) {
  return (
    <Flag tone={good ? "good" : "bad"} sign={good ? "up" : "down"} className={className}>
      {children ?? (good ? "Strength" : "Weakness")}
    </Flag>
  );
}

/** W or L in a square: filled when it was won, an outline when it was lost. */
export function ResultMark({ won, className }: { won: boolean | null | undefined; className?: string }) {
  if (won === null || won === undefined)
    return (
      <span className={cn("inline-block w-5 text-center text-faint", className)} {...tip("No confirmed winner")}>
        <span aria-hidden>–</span>
        <span className="sr-only">No confirmed winner</span>
      </span>
    );
  return (
    <span className={cn("inline-grid size-5 shrink-0 place-items-center text-xs leading-none font-bold", won ? "bg-good text-ink" : "ring-2 ring-bad ring-inset", className)}>
      <span aria-hidden>{won ? "W" : "L"}</span>
      <span className="sr-only">{won ? "Won" : "Lost"}</span>
    </span>
  );
}

/** How many rounds (or maps) stand behind a number. A small sample gets the caution sign. */
export function SampleSize({ n, unit = "rounds", min = 20, className }: { n: number; unit?: string; min?: number; className?: string }) {
  const small = n < min;
  return (
    <span className={cn("tabular inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground", className)} {...(small ? tip(`Only ${num(n)} ${unit}: too few to trust the rate`) : {})}>
      {small && (
        <span className="grid size-4 place-items-center bg-warn text-xs leading-none font-bold text-ink" aria-hidden>
          !
        </span>
      )}
      {num(n)} {unit}
      {small && ", few"}
    </span>
  );
}

export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground", className)}>{children}</span>;
}

/** Attack or defense, as a small square in front of the word. */
export function SideDot({ side, className }: { side: string | null | undefined; className?: string }) {
  if (side !== "attacker" && side !== "defender") return null;
  return <span aria-hidden className={cn("inline-block size-2.5 shrink-0", side === "attacker" ? "bg-attack" : "bg-defense", className)} />;
}

/** Which league a team plays in. No team plays in both. */
export function CircuitBadge({ circuit, className }: { circuit: string | null | undefined; className?: string }) {
  if (circuit !== "vct" && circuit !== "gc") return null;
  const vct = circuit === "vct";
  return (
    <span
      {...tip(vct ? "VALORANT Champions Tour" : "VCT Game Changers")}
      className={cn("inline-flex h-5 shrink-0 items-center px-1.5 text-xs leading-none font-semibold", vct ? "text-muted-foreground ring-1 ring-line ring-inset" : "bg-mid-dim text-foreground", className)}
    >
      {vct ? "VCT" : "GC"}
    </span>
  );
}
