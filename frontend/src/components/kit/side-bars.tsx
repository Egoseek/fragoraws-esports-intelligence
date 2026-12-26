import { pct, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { RateBar } from "./interval";

export type SideRate = { rate: number | null | undefined; n: number };

/**
 * Attack to the left and defense to the right, two rates that meet at the seam. The white lines are 50%. A rate from
 * fewer than `min` rounds is a dashed outline. Name the two directions once above the rows with
 * `<SeamHead left="Attack" right="Defense" tones={["attack", "defense"]} />`.
 */
export function SideBars({ attack, defense, line = 0.5, min = 20, className }: { attack: SideRate; defense: SideRate; line?: number | null; min?: number; className?: string }) {
  const words = (name: string, r: SideRate) => (r.n === 0 ? `No ${name.toLowerCase()} rounds` : `${name}: ${pct(r.rate, 1)} of ${plural(r.n, "round")} won${r.n < min ? ", few" : ""}`);
  return (
    <div className={cn("grid h-5 grid-cols-2", className)}>
      <RateBar from="right" tone="attack" lit rate={attack.rate} few={attack.n < min} average={line} label={words("Attack", attack)} className="h-full" />
      <RateBar tone="defense" lit rate={defense.rate} few={defense.n < min} average={line} label={words("Defense", defense)} className="h-full" />
    </div>
  );
}
