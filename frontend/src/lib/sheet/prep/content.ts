import type { S } from "../../api";
import { localDate, num, pct } from "../../format";
import { edgesOf, playerPoint, prepPoints, record, type Benefit, type PrepPoint } from "../../prep";
import { BLUE, markOf, ORANGE, type Half } from "../parts";
import type { Face } from "../faces";
import { wrap } from "../pen";

export type Who = "us" | "them";
export const WHO = ["us", "them"] as const;

export type PrepInput = {
  d: S["PrepOut"];
  /** How far the flags can be trusted, in words. */
  trust: string | null;
  /** The filters in words. */
  filters: string;
  /** The name of an agent, from its id. */
  agent: (id: string) => string;
  /** The matches in the database are invented. */
  sample: boolean;
};

/** Without `benefit` it is about a player: worth a plan, but no edge for anybody. */
export type Point = Omit<PrepPoint, "benefit"> & { benefit?: Benefit };

/** What both sheets say. All other numbers are only on the paper, straight from `d`. */
export type Content = PrepInput & {
  kind: string;
  title: string;
  date: string;
  mark: string;
  left: Half;
  right: Half;
  /** Where the data gives a team an edge, and which matches that comes from. */
  teams: Record<Who, { edge: string; matches: string }>;
  /** Series that each team won against the other one. */
  score?: string;
  points: Point[];
};

/** The words under both rates of a point, as lines of the width `room`. Both sides have the same typeface: the narrow one when that saves a line. */
export function underRates(p: Point, size: number, room: number) {
  const [wide, narrow] = (["bold", "figure"] as const).map((face: Face) => {
    const [us, them] = WHO.map((who) => p[who].lines.flatMap((line) => wrap(line, { face, size }, room, 2)));
    return { face, us, them, most: Math.max(us.length, them.length) };
  });
  return narrow.most < wide.most ? narrow : wide;
}

/** The color of whom a point helps. */
export const COLOR: Record<Benefit, string> = { us: BLUE, them: ORANGE, both: "#ffc83d" };

export function contentOf(input: PrepInput): Content {
  const { d, sample } = input;
  const team = (who: Who) => {
    const t = d[who];
    const edges = edgesOf(d, who).map((e) => e.text);
    const named = edges.length > 3 ? [...edges.slice(0, 3), `${edges.length - 3} more`] : edges;
    return {
      edge: named.length ? `Edge ${new Intl.ListFormat("en-GB").format(named)}` : "No clear edge",
      matches: `${t.maps_won}–${t.maps - t.maps_won} maps, ${pct(t.rounds ? t.rounds_won / t.rounds : null, 1)} of ${num(t.rounds)} rounds won`,
    };
  };
  const player = playerPoint(d);
  return {
    ...input,
    kind: "Match prep",
    title: `${d.us.name} vs ${d.them.name}: match prep`,
    date: localDate(new Date().toISOString()),
    mark: markOf(sample),
    left: { tone: "us", name: d.us.name },
    right: { tone: "them", name: d.them.name },
    teams: { us: team("us"), them: team("them") },
    score: d.head_to_head.length ? record(d).join("–") : undefined,
    points: [...prepPoints(d), ...(player ? [player] : [])],
  };
}
