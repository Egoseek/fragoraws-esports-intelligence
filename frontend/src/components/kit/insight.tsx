import type { S } from "@/lib/api";
import { cn } from "@/lib/utils";
import { EvidenceBadge } from "./badges";

type Insight = S["Insight"];

/** What the fixed rules found, as the headline of the graphic that shows it. The sample stands in the second line. */
export function InsightHead({ insight, className }: { insight: Insight; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <EvidenceBadge kind={insight.kind} />
      <h3 className="mt-2.5 text-[clamp(1.1875rem,1.55vw,1.75rem)] leading-[1.15] font-bold text-balance">{insight.title}</h3>
      <p className="mt-1 max-w-[60ch] text-pretty text-muted-foreground">{insight.detail}</p>
    </div>
  );
}

/** One or two headlines side by side above a graphic. */
export function InsightHeads({ insights, className }: { insights: Insight[]; className?: string }) {
  if (!insights.length) return null;
  return (
    <div className={cn("halves mb-6.5 gap-y-6", className)}>
      {insights.map((i) => (
        <InsightHead key={i.title} insight={i} />
      ))}
    </div>
  );
}
