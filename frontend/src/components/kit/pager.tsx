import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { num } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Which part of a long list is on the screen, and the buttons to the next one. Pages count from 1. */
export function Pager({ from, to, of, unit, page, pages, onOpen, labels = ["Newer", "Older"], className }: { from: number; to: number; of: number; /** "rounds" */ unit: string; page: number; pages: number; onOpen: (page: number) => void; labels?: [string, string]; className?: string }) {
  return (
    <nav aria-label="Pages" className={cn("no-print mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground", className)}>
      <span className="tabular">
        {num(from)}–{num(to)} of {num(of)} {unit}
      </span>
      {pages > 1 && (
        <span className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onOpen(page - 1)}>
            <ChevronLeft /> {labels[0]}
          </Button>
          <span className="tabular px-2">
            Page {num(page)} of {num(pages)}
          </span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onOpen(page + 1)}>
            {labels[1]} <ChevronRight />
          </Button>
        </span>
      )}
    </nav>
  );
}
