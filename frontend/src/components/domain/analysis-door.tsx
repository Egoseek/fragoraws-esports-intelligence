import { ArrowRight } from "lucide-react";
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
