import type { CSSProperties, ReactNode } from "react";
import { num } from "@/lib/format";
import { cn } from "@/lib/utils";

const HEAD = { us: "bg-us", them: "bg-them", attack: "bg-attack", defense: "bg-defense", average: "bg-mid", plain: "bg-[#aab0ba]" } as const;
const BAR = { us: "bg-us", them: "bg-them", attack: "bg-attack", defense: "bg-defense", average: "bg-mid", plain: "bg-[#646c78]" } as const;
export type SeamTone = keyof typeof HEAD;

/** Two colored blocks that meet at the seam and name what grows to the left and to the right below them. */
export function SeamHead({ left, right, tones, className }: { left: ReactNode; right: ReactNode; tones: [SeamTone, SeamTone]; className?: string }) {
  return (
    <div data-grow="seam" className={cn("grid grid-cols-2 text-sm font-semibold text-ink", className)}>
      <span className={cn("px-3 py-1.5 text-right", HEAD[tones[0]])}>{left}</span>
      <span className={cn("px-3 py-1.5", HEAD[tones[1]])}>{right}</span>
    </div>
  );
}

export type TallyRow = { key: string; label: ReactNode; /** The figure that the row is about, for example a win rate. */ figure?: ReactNode; left: number; right: number; /** What stands at the bars instead of the plain counts. */ leftText?: ReactNode; rightText?: ReactNode; note?: ReactNode };

/** Two counts per row that grow away from the seam: rounds won and lost, kills and deaths. */
export function Tally({ rows, left, right, tones = ["us", "plain"], fmt = (v) => num(v), className }: { rows: TallyRow[]; left: ReactNode; right: ReactNode; tones?: [SeamTone, SeamTone]; fmt?: (v: number) => ReactNode; className?: string }) {
  const most = Math.max(1e-9, ...rows.flatMap((r) => [r.left, r.right]));
  // The longest bar leaves room for its number.
  const at = (v: number) => ({ "--v": ((v / most) * 78).toFixed(2) }) as CSSProperties;
  return (
    <div className={className}>
      <SeamHead left={left} right={right} tones={tones} className="mb-2.5 wide:mx-[25%]" />
      <ul className="tally">
        {rows.map((r) => (
          <li key={r.key} className="tally-row">
            <h3>{r.label}</h3>
            <span className="type-figure text-[1.625rem] text-foreground">{r.figure}</span>
            <span className="tally-bar" data-from="right" style={at(r.left)}>
              <i data-grow="left" className={BAR[tones[0]]} />
              <b>{r.leftText ?? fmt(r.left)}</b>
            </span>
            <span className="tally-bar" data-from="left" style={at(r.right)}>
              <i data-grow="right" className={BAR[tones[1]]} />
              <b>{r.rightText ?? fmt(r.right)}</b>
            </span>
            <span>{r.note}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
