import { ArrowDownRight, ArrowUpRight, Eye, FlaskConical, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Observation = computed directly from data. Hypothesis = an interpretation to verify on VOD. */
export function EvidenceBadge({ kind, className }: { kind: "observation" | "hypothesis"; className?: string }) {
  const obs = kind === "observation";
  const Icon = obs ? Eye : FlaskConical;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide uppercase ring-1",
        obs ? "bg-primary/10 text-primary ring-primary/25" : "bg-warn/10 text-warn ring-warn/25",
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {obs ? "Observation" : "Hypothesis"}
    </span>
  );
}

/** Sample size chip. Small samples get a caution tone. */
export function SampleSize({ n, unit = "rounds", min = 20, className }: { n: number; unit?: string; min?: number; className?: string }) {
  const small = n < min;
  return (
    <span
      className={cn("tabular inline-flex items-center rounded px-1.5 py-px text-[10.5px] font-medium ring-1", small ? "text-warn ring-warn/30" : "text-muted-foreground ring-border", className)}
      title={small ? `Small sample (${n} ${unit}): treat as anecdotal` : `${n} ${unit}`}
    >
      n={n.toLocaleString("en-US")}
      {small && <span className="ml-1">· small</span>}
    </span>
  );
}

/**
 * Direction marker with icon + label (never color alone). `muted` keeps the arrow
 * but drops the good/bad color, for differences that are not statistically separated.
 */
export function Delta({
  value,
  goodWhenUp = true,
  muted,
  children,
  className,
}: {
  value: number | null | undefined;
  goodWhenUp?: boolean;
  muted?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  if (value === null || value === undefined) return <span className={cn("text-muted-foreground", className)}>–</span>;
  const up = value > 0;
  const flat = Math.abs(value) < 1e-9;
  const good = flat || muted ? null : up === goodWhenUp;
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    // The text sets the baseline, not the icon, so the label lines up with the text beside it.
    <span className={cn("tabular inline-flex items-baseline gap-0.5 text-xs font-medium", good === null ? "text-muted-foreground" : good ? "text-good" : "text-bad", className)}>
      <Icon className="size-3.5 shrink-0 self-center" aria-hidden />
      {children}
    </span>
  );
}

export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground", className)}>{children}</span>;
}

export function SideDot({ side, className }: { side: string | null | undefined; className?: string }) {
  if (side !== "attacker" && side !== "defender") return null;
  return <span aria-hidden className={cn("inline-block size-2 rounded-full", side === "attacker" ? "bg-attack" : "bg-defense", className)} />;
}

/** Which league a team plays in. No team plays in both. */
export function CircuitBadge({ circuit, className }: { circuit: string | null | undefined; className?: string }) {
  if (circuit !== "vct" && circuit !== "gc") return null;
  const vct = circuit === "vct";
  return (
    <span
      title={vct ? "VALORANT Champions Tour" : "VCT Game Changers"}
      className={cn("inline-flex shrink-0 items-center rounded px-1 py-px text-[10px] font-semibold tracking-wide ring-1", vct ? "text-primary ring-primary/30" : "text-chart-5 ring-chart-5/35", className)}
    >
      {vct ? "VCT" : "GC"}
    </span>
  );
}
