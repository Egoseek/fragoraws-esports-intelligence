import { plural } from "@/lib/format";
import { markTip } from "@/lib/tip";
import { cn } from "@/lib/utils";

export type FormGame = { key: string; won: boolean | null; own: number; opp: number; /** "Won Lotus 13–11 against NRG, Aug 30" */ label: string };

/** Half the height of the drawing is a map that was won or lost 13–0. */
const FULL = 13;

/**
 * The latest maps, the newest on the right: won maps above the line, lost maps below it as an outline. The height is
 * the number of rounds between the two scores. It takes the text color, so it works on the colored halves too.
 * `--form` is its height and `--bar` the width of one map.
 */
export function FormBars({ games, caption = true, className }: { /** Newest first. */ games: FormGame[]; caption?: boolean; className?: string }) {
  const list = [...games].reverse();
  const won = list.filter((g) => g.won).length;
  return (
    <figure className={cn("w-fit", className)}>
      <div className="relative flex h-[var(--form,5.25rem)] gap-[3px]">
        <i className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-current" aria-hidden />
        {list.map((g) => {
          const height = `${((Math.min(FULL, Math.max(1, Math.abs(g.own - g.opp))) / FULL) * 48).toFixed(1)}%`;
          return (
            <span key={g.key} className="relative w-[var(--bar,clamp(0.5rem,0.9vw,1.0625rem))]" {...markTip(g.label)}>
              {g.won ? <i data-grow="up" className="absolute inset-x-0 bottom-1/2 bg-current" style={{ height }} /> : <i data-grow="down" className="absolute inset-x-0 top-1/2 shadow-[inset_0_0_0_2px_currentcolor]" style={{ height }} />}
            </span>
          );
        })}
      </div>
      {caption && (
        <figcaption className="mt-2.5 text-sm leading-tight">
          Last {plural(list.length, "map")}: {won} won, {list.length - won} lost
        </figcaption>
      )}
    </figure>
  );
}
