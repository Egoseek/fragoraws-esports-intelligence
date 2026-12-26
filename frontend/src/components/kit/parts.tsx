import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Rate } from "./figure";
import { StatGrid, StatTile } from "./stat-tile";

export type Part = { key: string; label: ReactNode; n: number; /** Without a color the part is only an outline. */ color: string | null; sub?: ReactNode };

/** A whole and its parts: one strip, and below it the share of every part in the same order. */
export function Parts({ parts, className }: { parts: Part[]; className?: string }) {
  const total = parts.reduce((n, p) => n + p.n, 0);
  if (!total) return null;
  const look = (p: Part) => ({ className: cn(!p.color && "border-[1.5px] border-hollow"), style: p.color ? { background: p.color } : {} });
  return (
    <div className={className}>
      <div data-grow="seam" className="flex h-14 gap-0.5" aria-hidden>
        {parts.map((p) => p.n > 0 && <i key={p.key} className={cn("min-w-0.5", look(p).className)} style={{ width: `${((p.n / total) * 100).toFixed(2)}%`, ...look(p).style }} />)}
      </div>
      <StatGrid className="mt-7">
        {parts.map((p) => (
          <StatTile
            key={p.key}
            value={<Rate value={p.n / total} />}
            label={
              <>
                <i className={cn("mr-1 size-3 shrink-0", look(p).className)} style={look(p).style} aria-hidden />
                {p.label}
              </>
            }
            sub={p.sub}
          />
        ))}
      </StatGrid>
    </div>
  );
}
