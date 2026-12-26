import type { Outline } from "@/lib/outlines";
import { INK } from "@/lib/palette";

export type SiteShare = { site: string; /** Share of the plants on this map. */ share: number; /** Share of these rounds that were won, or null when it does not matter here. */ won?: number | null };

/** The hole keeps its size, so the letter always fits. */
const HOLE = 9;
/** The area of a ring that stands for all plants of a map, in square pixels. */
const FULL = 3400;

/** The part of a ring from the top clockwise, as an SVG path. A full ring has no such path. */
function arc(x: number, y: number, inner: number, outer: number, share: number): string {
  const angle = 2 * Math.PI * share;
  const at = (r: number, a: number) => `${(x + r * Math.sin(a)).toFixed(2)} ${(y - r * Math.cos(a)).toFixed(2)}`;
  const large = share > 0.5 ? 1 : 0;
  return `M${at(outer, 0)}A${outer} ${outer} 0 ${large} 1 ${at(outer, angle)}L${at(inner, angle)}A${inner} ${inner} 0 ${large} 0 ${at(inner, 0)}Z`;
}

/**
 * Plants on the outline of a map: a ring on every site. Its area is the number of plants there, its solid part the
 * rounds that were won after them. Draw it inside <MapShape>.
 */
export function SiteRings({
  outline,
  sites,
  tone,
  box = [230, 170],
}: {
  outline: Outline;
  sites: SiteShare[];
  /** Whose color: a side of the game or a team. */
  tone: "attack" | "defense" | "us" | "them";
  /** About the size of the drawing on the screen, in pixels. */
  box?: [number, number];
}) {
  const px = Math.max(outline.width / box[0], outline.height / box[1]);
  return sites.map(({ site, share, won }) => {
    const at = outline.sites.find((s) => s.site === site);
    if (!at) return null;
    const inner = HOLE * px;
    const outer = Math.sqrt(HOLE * HOLE + (FULL * share) / Math.PI) * px;
    return (
      <g key={site}>
        <circle cx={at.x} cy={at.y} r={outer + 2 * px} fill={INK.surface} />
        <circle cx={at.x} cy={at.y} r={(inner + outer) / 2} fill="none" stroke={won === 1 ? `var(--${tone})` : `var(--${tone}-dim)`} strokeWidth={outer - inner} />
        {won !== null && won !== undefined && won > 0 && won < 1 && <path d={arc(at.x, at.y, inner, outer, won)} fill={`var(--${tone})`} />}
        <text x={at.x} y={at.y + 4.6 * px} textAnchor="middle" fontSize={13 * px} fontWeight={700} fill={INK.primary}>
          {site}
        </text>
      </g>
    );
  });
}
