import type { CSSProperties, ReactNode } from "react";
import { num, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Rate } from "./figure";
import { RateBar, type BarTone } from "./interval";

export type DuelSide = {
  tone: BarTone;
  /** The name of this side's metric. */
  label?: ReactNode;
  rate: number | null;
  low?: number | null;
  high?: number | null;
  average?: number | null;
  /** The same rate in the latest maps. */
  recent?: { name: string; rate: number | null; n: number } | null;
  /** A clear difference from the average: full color. */
  lit?: boolean;
  /** Too few rounds to trust the rate. */
  few?: boolean;
  /** What the rate counts, for example <Count …/>. */
  count: ReactNode;
  /** Everything about the bar in words. */
  tip?: string;
};

/** Two rates that meet at the seam: ours grows to the left, theirs to the right. */
export function Duels({ children, className }: { children: ReactNode; className?: string }) {
  return <ul className={cn("border-b border-border", className)}>{children}</ul>;
}

export function Duel({ title, left, right, verdict, verdictLength = 14, lit, averageName = "avg", figureColumn }: { title: ReactNode; left: DuelSide; right: DuelSide; verdict?: ReactNode; /** How many letters the verdict has. The averages next to it make room, and a long one gets its own line. */ verdictLength?: number; /** A row with a clear edge is bigger. */ lit?: boolean; /** The name of the white lines. null: it stands above the rows, because it is the same for all of them. */ averageName?: string | null; /** Width of the columns with the figures. */ figureColumn?: string }) {
  return (
    <li className="duel" data-lit={lit ? "" : undefined} style={figureColumn ? ({ "--figure-column": figureColumn } as CSSProperties) : undefined}>
      <div className="duel-names">
        <span>
          {left.label && <b className="mr-3.5 font-medium text-foreground">{left.label}</b>}
          <Recent of={left.recent} />
        </span>
        <h3>{title}</h3>
        <span>
          <Recent of={right.recent} />
          {right.label && <b className="ml-3.5 font-medium text-foreground">{right.label}</b>}
        </span>
      </div>
      <div className="duel-bars">
        <Rate value={left.rate} className="duel-figure type-figure" />
        <Bar side={left} from="right" />
        <Bar side={right} from="left" />
        <Rate value={right.rate} className="duel-figure type-figure" />
      </div>
      <div className="duel-counts" data-long={verdict && verdictLength > 20 ? "" : undefined} style={{ "--verdict": verdictLength } as CSSProperties}>
        <span>{left.count}</span>
        <Average of={left.average} name={averageName} />
        <Average of={right.average} name={averageName} />
        <span>{right.count}</span>
        {verdict && <span className="duel-verdict">{verdict}</span>}
      </div>
    </li>
  );
}

function Recent({ of }: { of: DuelSide["recent"] }) {
  if (!of || of.rate === null) return null;
  return (
    <span className="text-faint phone:block">
      {of.name} {pct(of.rate)} of {num(of.n)}
    </span>
  );
}

function Average({ of, name }: { of: number | null | undefined; name: string | null }) {
  const text = name && of !== null && of !== undefined ? `${name} ${pct(of, 1)}` : "";
  return (
    <span className="duel-average" style={{ "--x": `${((of ?? 0) * 100).toFixed(2)}%`, "--label": text.length } as CSSProperties}>
      {text && <span>{text}</span>}
    </span>
  );
}

function Bar({ side, from }: { side: DuelSide; from: "left" | "right" }) {
  return <RateBar className="duel-bar" rate={side.rate} low={side.low} high={side.high} average={side.average} recent={side.recent?.rate} tone={side.tone} lit={side.lit} few={side.few} from={from} label={side.tip} />;
}
