import { ArrowRight } from "lucide-react";
import { monogram } from "@/lib/monogram";
import { cn } from "@/lib/utils";
import { ScopedLink } from "./links";

/** The lime square is the sign of the machine: the AI match analysis. */
export const MachineMark = ({ className }: { className?: string }) => <i className={cn("machine-mark", className)} aria-hidden />;

export const analysisHref = (us: string, them: string) => `/analysis?us=${encodeURIComponent(us)}&them=${encodeURIComponent(them)}`;

/** From the board of two teams to their analysis. */
export function AnalysisLink({ us, them }: { us: string; them: string }) {
  return (
    <ScopedLink href={analysisHref(us, them)} className="machine-link">
      <MachineMark /> AI match analysis <ArrowRight className="size-3.5" strokeWidth={2.6} aria-hidden />
    </ScopedLink>
  );
}

export function AnalysisButton({ us, them, className }: { us: string; them: string; className?: string }) {
  return (
    <ScopedLink href={analysisHref(us, them)} className={cn("machine-button", className)}>
      AI match analysis <ArrowRight className="size-4" strokeWidth={2.6} aria-hidden />
    </ScopedLink>
  );
}

type Side = { id: string; name: string };

/** The way to the analysis on the start page: a small picture of what happens there, for our latest opponent. */
export function AnalysisTeaser({ us, them }: { us: Side; them: Side }) {
  return (
    <ScopedLink href={analysisHref(us.id, them.id)} className="teaser no-print group/teaser">
      <span className="teaser-picture" aria-hidden>
        {[us, them].map((team, i) => (
          <span key={team.id} className="teaser-side" data-side={i ? "them" : "us"}>
            <span className="teaser-plate" data-letters={monogram(team.name).length}>
              {monogram(team.name)}
            </span>
            <span className="teaser-stream">
              <i />
              <i />
              <i />
            </span>
          </span>
        ))}
        <span className="teaser-core">
          <i />
          <i />
        </span>
      </span>
      <span className="min-w-0">
        <span className="type-wide block text-[clamp(1.125rem,1.5vw,1.625rem)] leading-tight">AI match analysis</span>
        <span className="mt-1 block text-sm text-pretty text-muted-foreground">
          Watch {us.name} against {them.name}: every round, ten situations, players, maps, form and 10,000 simulated matches.
        </span>
      </span>
      <span className="machine-button">
        Start <ArrowRight className="size-4" strokeWidth={2.6} aria-hidden />
      </span>
    </ScopedLink>
  );
}
