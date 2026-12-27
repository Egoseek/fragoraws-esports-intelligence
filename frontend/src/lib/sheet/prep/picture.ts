import { pct } from "../../format";
import { isClear, NO_EDGE, situationsOf } from "../../prep";
import { BELOW, FOOT, foot, head, LEFT, mark, RIGHT, SEAM } from "../night";
import { BLUE, INK, mix, NIGHT, ORANGE, percent } from "../parts";
import { canvasPen, fit, oneLine, widthOf, wrap, type Ink, type Pen } from "../pen";
import { legend, row, type RowLook } from "../rows";
import { COLOR, underRates, WHO, type Content, type Point, type Who } from "./content";

const { ground: GROUND, text: TEXT, soft: SOFT, faint: FAINT, line: LINE } = NIGHT;

/** Three columns, like on the page: what the numbers say, the rates of both teams, and what it may mean. */
const SAY = 350;
const PLATE = 154;
const MIDDLE = 424 + PLATE;
const PLAN = MIDDLE + PLATE + 24;
const PAD = 19;
/** From the line of the heading to the first row. */
const HEAD = 33;
/** The situations: what stands above them with the room below, one of them, and how few are worth a heading. */
const BARS = { head: 104, h: 48, least: 4 };

const FULL = { us: BLUE, them: ORANGE } as const;
const DIM = { us: mix(GROUND, BLUE, 0.5), them: mix(GROUND, ORANGE, 0.5) } as const;

const heading: Ink = { face: "wide", size: 25, color: TEXT };
const say: Ink = { face: "text", size: 18.5, color: SOFT };
const plan: Ink = { face: "text", size: 19.5, color: TEXT };
/** The words under a rate, and how high a line of them is. */
const [UNDER, STEP] = [15, 20];

/** The short version of a match prep as a picture. */
export function drawPicture(c: CanvasRenderingContext2D, content: Content) {
  const pen = canvasPen(c);
  head(pen, content.kind, content.left, content.right);
  const top = answers(pen, content) + 46;

  /* ── what fits ── */
  const all = content.points.map(rowOf);
  let room = FOOT - top - HEAD;
  const rows = all.filter((r) => {
    if (r.h > room) return false;
    room -= r.h;
    return true;
  });
  let y = top + HEAD;
  if (!rows.length) {
    pen.text(NO_EDGE.title, LEFT, y + 46, { face: "bold", size: 24, color: TEXT });
    const lines = wrap(NO_EDGE.say, plan, RIGHT - LEFT - 120);
    lines.forEach((line, i) => pen.text(line, LEFT, y + 82 + i * 28, { ...plan, color: SOFT }));
    y += 82 + lines.length * 28;
    room = FOOT - y;
  }
  /** Few points leave room for the situations behind them. */
  const fitting = Math.floor((room - BARS.head) / BARS.h);
  const bars = fitting < BARS.least ? 0 : Math.min(fitting, content.d.matchups.length);
  /** What is left goes into the rows, but not more than looks good. */
  const air = Math.min(bars ? 34 : 80, Math.max(0, (room - (bars && BARS.head + bars * BARS.h)) / Math.max(1, rows.length)));

  pen.rect(LEFT, top - 32, RIGHT - LEFT, 1, LINE);
  pen.text("The short version", LEFT, top + 12, heading);
  if (rows.length < all.length) pen.text(`${rows.length} of ${all.length} points`, RIGHT, top + 11, { ...say, color: FAINT, align: "right" });
  if (rows.length) {
    const small: Ink = { face: "bold", size: 18, color: SOFT };
    mark(pen, "observation", MIDDLE - PLATE, top - 7, 22);
    pen.text("Observation", MIDDLE - PLATE + 31, top + 11, small);
    mark(pen, "hypothesis", PLAN, top - 7, 22);
    pen.text("Hypothesis", PLAN + 31, top + 11, small);
  }
  rows.forEach((r, i) => {
    pen.rect(LEFT, y, RIGHT - LEFT, 1, LINE);
    r.draw(pen, y + 1, r.h + air - 1, i + 1);
    y += r.h + air;
  });
  if (bars) situations(pen, content, y, bars);
  foot(pen, wrap(content.filters, { face: "mono", size: 15.5, track: 0.06 }, 580, 1)[0], [content.mark, content.date]);
}

/** The rates of both teams in as many situations as there is room for, from the line at `y` to the lower edge. */
function situations(pen: Pen, { d }: Content, y: number, count: number) {
  const all = situationsOf(d);
  const list = all.slice(0, count);
  const some = count < all.length;
  pen.rect(LEFT, y, RIGHT - LEFT, 1, LINE);
  pen.text(some ? "Situations" : "Ten situations", LEFT, y + 45, heading);
  legend(pen, { us: d.us.name, them: d.them.name }, RIGHT, y + 44, { face: "bold", size: 20, color: TEXT }, FULL);
  pen.text(`${some ? `${count} of ${all.length}. ` : ""}Full color: clearly different from the average.`, LEFT, y + 75, { ...say, color: FAINT });
  // All names have the same size: the one that the longest name needs.
  const [size, gap] = [20.5, 232];
  const longest = Math.max(...list.map((m) => widthOf(m.title, { face: "text", size })));
  const label: Ink = { face: "text", size: size * Math.min(1, Math.max(0.8, (2 * gap - 38) / longest)), color: TEXT };
  const look = { left: LEFT, right: RIGHT, bar: 165, gap, h: 11, track: NIGHT.track, value: { face: "bold", size: 23, color: TEXT }, label } satisfies Partial<RowLook>;
  const step = Math.min(58, (FOOT - y - BARS.head) / count);
  list.forEach((m, i) => {
    const [us, them] = WHO.map((who) => ({ share: m[who].rate, text: pct(m[who].rate, 1) }));
    const color = (who: Who) => (isClear(m[who]) ? FULL : DIM)[who];
    row(pen, { label: m.title, us, them }, y + 92 + (i + 0.5) * step + 7, { ...look, us: color("us"), them: color("them") });
  });
}

/** Where each team has an edge, with the series between them in the middle. The answer is where it ends. */
function answers(pen: Pen, { teams, score }: Content): number {
  const edge: Ink = { face: "bold", size: 24, color: TEXT };
  const room = SEAM - LEFT - (score ? 90 : 24);
  const lines = WHO.map((who) => wrap(teams[who].edge, edge, room, 2));
  const below = BELOW + 47 + Math.max(...lines.map((l) => l.length - 1)) * 30;
  WHO.forEach((who, i) => {
    const align = i ? "right" : "left";
    lines[i].forEach((line, k) => pen.text(line, i ? RIGHT : LEFT, BELOW + 47 + k * 30, { ...edge, align }));
    oneLine(pen, teams[who].matches, i ? RIGHT : LEFT, below + 30, { ...say, align }, "figure", room);
  });
  if (score) {
    pen.text(score, SEAM, BELOW + 58, { face: "figure", size: 48, color: TEXT, align: "center" });
    pen.text("series", SEAM, BELOW + 82, { ...say, color: FAINT, align: "center" });
  }
  return below + 62;
}

type Row = { h: number; draw: (pen: Pen, y: number, h: number, n: number) => void };

function rowOf(p: Point): Row {
  const isName = !!p.map || !p.benefit;
  const title: Ink = isName ? { ...fit(p.title, ["wide", "bold"], 27, SAY), color: TEXT } : { face: "bold", size: 22, color: TEXT };
  const names = wrap(p.title, title, SAY, isName ? 1 : 2);
  const says = wrap(p.say, say, SAY, 5);
  const plans = wrap(p.plan, plan, RIGHT - PLAN, 6);
  const watch = p.benefit ? wrap(`Watch: ${p.watch.label}`, { face: "bold", size: 17 }, RIGHT - PLAN, 2) : [];
  /** The first line of the title. The wide letters of a name are higher. */
  const first = isName ? 52 : 47;
  const left = first + names.length * 28 - 19 + says.length * 25;
  const right = plans.length * 27 + 10 + watch.length * 23;
  const under = underRates(p, UNDER, PLATE - 20);
  return {
    h: Math.max(Math.max(left, right, 104) + 2 * PAD, 92 + (under.most - 1) * STEP),
    draw: (pen, y, h, n) => {
      const top = y + (h - Math.max(left, right, 104)) / 2;
      pen.text(String(n), LEFT, top + 14, { face: "bold", size: 17, color: FAINT });
      pen.rect(LEFT + 20, top + 1, 14, 14, p.benefit ? COLOR[p.benefit] : TEXT);
      pen.text(p.label, LEFT + 43, top + 14, { face: "bold", size: 17, color: TEXT });
      names.forEach((line, i) => pen.text(line, LEFT, top + first + i * 28, title));
      says.forEach((line, i) => pen.text(line, LEFT, top + first + names.length * 28 + i * 25, say));
      for (const who of WHO) plate(pen, who, p[who], under, y, h);
      plans.forEach((line, i) => pen.text(line, PLAN, top + 16 + i * 27, plan));
      watch.forEach((line, i) => pen.text(line, PLAN, top + plans.length * 27 + 26 + i * 23, { face: "bold", size: 17, color: SOFT }));
    },
  };
}

/** The rate of one team. Full color: clearly different from the average. The two plates meet in the middle. */
function plate(pen: Pen, who: Who, side: Point[Who], under: ReturnType<typeof underRates>, y: number, h: number) {
  const [x, inner, align] = who === "us" ? ([MIDDLE - PLATE, MIDDLE - 12, "right"] as const) : ([MIDDLE, MIDDLE + 12, "left"] as const);
  const color = side.lit ? INK : TEXT;
  pen.rect(x, y, PLATE, h, side.rate === null ? NIGHT.track : (side.lit ? FULL : DIM)[who]);
  percent(pen, pct(side.rate, 1), inner, y + 54, { face: "figure", size: 48, color, align }, 0.62, PLATE - 24);
  under[who].forEach((line, i) => pen.text(line, inner, y + h - 15 - (under.most - 1 - i) * STEP, { face: under.face, size: UNDER, color, align }));
}
