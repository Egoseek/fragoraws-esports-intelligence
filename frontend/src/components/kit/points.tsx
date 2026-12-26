import { ArrowRight, Play } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { MapShape } from "@/components/charts/map-shape";
import { ScopedLink } from "@/components/domain/links";
import type { Outline } from "@/lib/outlines";
import { cn } from "@/lib/utils";
import { EvidenceBadge } from "./badges";
import { Rate } from "./figure";

export type PointSide = {
  tone: "us" | "them" | "average";
  rate: number | null;
  /** What it is compared with, as a white line. Leave it out when the other block is the average. */
  average?: number | null;
  /** A clear difference: full color. */
  lit?: boolean;
  /** The map it is about, drawn in the block. */
  outline?: Outline | null;
  /** What the rate counts: "250 of 475 rounds". */
  lines: ReactNode[];
};

/**
 * What stands out, as numbered strips: on the left what it is, in the middle two rates that meet at the seam, on the
 * right what it may mean and what to watch. Solid blocks are counted, the dashed line starts what is only an idea.
 */
export function Points({ actions, plan, children }: { /** Buttons above the left column. */ actions?: ReactNode; /** The heading of the right column. */ plan?: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="points-head">
        <div className="no-print flex flex-wrap items-center gap-x-4 gap-y-1 xl:flex-nowrap">{actions}</div>
        {/* Only as wide as its words: the buttons may reach into this column and must stay in reach of the mouse. */}
        <div className="points-key justify-self-center">
          <EvidenceBadge kind="observation">counted from the rounds</EvidenceBadge>
        </div>
        <div className="points-key pl-3.5">{plan ?? <EvidenceBadge kind="hypothesis">to check on video</EvidenceBadge>}</div>
      </div>
      <ol className="points">{children}</ol>
    </>
  );
}

export function Point({
  id,
  n,
  flag,
  title,
  isName,
  children,
  detail,
  left,
  right,
  plan,
  idea = true,
  follow,
}: {
  /** For links to this strip. */
  id?: string;
  n: number;
  flag: ReactNode;
  title: ReactNode;
  /** The title is the name of a map or a player: it gets the wide letters. */
  isName?: boolean;
  /** One or two sentences: what the numbers say. */
  children: ReactNode;
  /** The numbers behind it, for example a small table. */
  detail?: ReactNode;
  left: PointSide;
  right: PointSide;
  plan?: ReactNode;
  /** The right column is a hypothesis. Set it to false when it only explains the number. */
  idea?: boolean;
  /** Where to look at it. */
  follow?: { href: string; label: string; watch?: boolean };
}) {
  const shown = left.outline ? left : right.outline ? right : null;
  return (
    <li id={id} className="point scroll-mt-(--below-header)" data-lead={shown ? "" : undefined}>
      <div className="point-what">
        <div className="flex items-center gap-2.5">
          <span className="mr-0.5 text-[0.9375rem] font-semibold text-faint">{n}</span>
          {flag}
        </div>
        {shown?.outline && (
          <div className="point-silhouette" data-tone={shown.tone}>
            <MapShape outline={shown.outline} pad={0} className="size-full fill-current" />
          </div>
        )}
        <h3 className={cn("point-title", isName && "type-wide")} data-name={isName ? "" : undefined}>
          {title}
        </h3>
        <p className="text-sm leading-[1.4] text-pretty text-muted-foreground">{children}</p>
      </div>
      <div className="point-pair">
        <Side side="left" {...left} />
        <Side side="right" {...right} />
      </div>
      {detail && <div className="point-detail">{detail}</div>}
      <div className="point-plan">
        {idea && plan && (
          <span className="point-phone">
            <EvidenceBadge kind="hypothesis">to check on video</EvidenceBadge>
          </span>
        )}
        {plan && <div className="text-base leading-[1.4] text-pretty">{plan}</div>}
        {follow && <Follow {...follow} className="mt-auto phone:mt-1.5" />}
      </div>
    </li>
  );
}

/** The share of the track that the text needs. The figure gets a little smaller when it is still too wide (see kit.css). */
const ROOM = 0.36;

/** Where the text stands, as shares of the track from the seam: on the block, beyond it, or between it and the average line. */
function placeText(rate: number, average: number): { on: boolean; from: number; room: number } {
  const end = Math.max(rate, average);
  const places = [
    { on: true, from: 0, room: rate },
    { on: false, from: end, room: 1 - end },
    { on: false, from: rate, room: average - rate },
  ];
  return places.find((p) => p.room >= ROOM) ?? places.reduce((best, p) => (p.room > best.room ? p : best));
}

function Side({ side, tone, rate, average, lit, outline, lines }: PointSide & { /** Where it grows from the seam. */ side: "left" | "right" }) {
  const share = (v: number | null | undefined) => Math.max(0, Math.min(1, v ?? 0));
  const text = placeText(share(rate), share(average));
  const at = (v: number) => (v * 100).toFixed(2);
  return (
    <div
      className="point-side"
      data-tone={tone}
      data-lit={lit ? "" : undefined}
      data-beside={text.on ? undefined : ""}
      style={{ "--r": at(share(rate)), "--a": at(share(average)), "--from": at(text.from), "--room": at(text.room) } as CSSProperties}
    >
      <div className="point-track" aria-hidden>
        <i data-grow={side} />
        {average !== null && average !== undefined && <i />}
      </div>
      <div className="point-text">
        <Rate value={rate} className="point-figure type-figure" />
        {outline && (
          <span className="point-map">
            <MapShape outline={outline} pad={0} className="fill-current" />
          </span>
        )}
        <span>
          {lines.map(
            (line, i) =>
              line && (
                <span key={i} className="block">
                  <span className="point-line">{line}</span>
                </span>
              ),
          )}
        </span>
      </div>
    </div>
  );
}

/** A link to the rounds or the page behind a statement, with a square sign. */
export function Follow({ href, label, watch, className }: { href: string; label: string; watch?: boolean; className?: string }) {
  const Icon = watch ? Play : ArrowRight;
  return (
    <ScopedLink href={href} className={cn("no-print group inline-flex min-h-7 items-center gap-2.5 text-sm leading-tight font-semibold", className)}>
      <span className="grid size-6 shrink-0 place-items-center bg-foreground text-ink">
        <Icon className="size-3" strokeWidth={2.6} fill={watch ? "currentColor" : "none"} aria-hidden />
      </span>
      <span className="underline-offset-3 group-hover:underline">{label}</span>
    </ScopedLink>
  );
}
