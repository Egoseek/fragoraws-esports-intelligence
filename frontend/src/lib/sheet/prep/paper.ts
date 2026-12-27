import type { S } from "../../api";
import { date, mapName, num, pct, plural, points } from "../../format";
import { currentMaps, isClear, isClearMap, MAP_REASONS, mapRecord, mapVerdict, meetingNote, NO_EDGE, prepNotes, SITES_NOTE, sitesOf, situationsOf, verdictOf } from "../../prep";
import { averageOfBoth } from "../../teams";
import { air, board, doubt, FACTS, HALF, heading, kindOf, LEFT, opening, pagesOf, pairs, RIGHT, SEAM, small, stack, words, type Block, type Words } from "../pages";
import { BLUE, INK, mix, ORANGE, PAGE, percent } from "../parts";
import { fit, oneLine, widthOf, type Ink, type Pen } from "../pen";
import { COLOR, underRates, WHO, type Content, type Point, type Who } from "./content";

const { text: TEXT, soft: SOFT, faint: FAINT, line: LINE, track: TRACK, plain: PLAIN } = PAGE;
/** Full color: clearly different. Pale: the numbers are there, but they do not prove a difference. */
const FULL = { us: BLUE, them: ORANGE } as const;
const PALE = { us: mix(BLUE, "#ffffff", 0.6), them: mix(ORANGE, "#ffffff", 0.6) } as const;

const text = (size: number, color: string = TEXT, align?: Ink["align"]): Ink => ({ face: "text", size, color, align });
const bold = (size: number, color: string = TEXT, align?: Ink["align"]): Ink => ({ face: "bold", size, color, align });
const figure = (size: number, color: string = TEXT, align?: Ink["align"]): Ink => ({ face: "figure", size, color, align });
const rule = (pen: Pen, y: number) => pen.rect(LEFT, y, RIGHT - LEFT, 0.5, LINE);
const square = (pen: Pen, x: number, y: number, color: string, size = 6.4) => pen.rect(x, y - size, size, size, color);

/** The whole page of a match prep. */
export function prepPages(content: Content) {
  const { d, trust } = content;
  const [us, them] = [d.us.name, d.them.name];
  const maps = currentMaps(d);
  const rest = d.maps.filter((m) => !maps.includes(m));
  const played = maps.filter((m) => d.sites.some((s) => s.map === m.map));
  const flagged = content.points.some((p) => p.benefit);
  return pagesOf(
    [
      board(content.left, content.right),
      opening(content.title, [content.date, `Based on: ${content.filters}`].join("   ·   ")),
      teams(content),
      heading("The short version", prepNotes(d).join(" ")),
      ...(flagged ? [] : [note(`${NO_EDGE.title}. ${NO_EDGE.say} ${NO_EDGE.next}`, 9.7, TEXT)]),
      ...(content.points.length ? [flagged ? signs : { ...signs, gap: 10 }] : []),
      ...content.points.map((p, i) => point(content, p, i + 1)),
      heading("Ten situations", `${us} first, then the answer of ${them}. Full color means that the 90% interval stays clear of the average.`),
      key(averageOfBoth(d.us.baseline_circuit, d.them.baseline_circuit)),
      ...together([...situationsOf(d).map((m) => situation(content, m)), ...(trust ? [note(trust)] : [])], 3),
      heading("Maps", `The maps that the circuit still played in the last ${d.rotation_days} days of the data. The second line of a map names the agents that ${them} use most there.`),
      ...mapTable(content, maps),
      ...(rest.length ? [label(`Not played by the circuit in the last ${d.rotation_days} days of the data`), ...together(rest.map((m) => mapRow(content, m, reachOf(d.maps))))] : []),
      ...(played.length ? [heading("Bomb sites", SITES_NOTE), siteHead(content), ...together(played.map((m) => siteRow(content, m.map)))] : []),
      heading("Line-ups", "A filled number is the most of the five, among players with at least 100 rounds. All numbers are for this team and the filters above."),
      ...lineups(content),
      operator(content),
      ...(d.head_to_head.length ? [heading("Earlier meetings", "Every bar is one map, split by the rounds that each team won. The full color is the winner."), ...pairs(d.head_to_head, (m) => meeting(content, m), 9)] : []),
      note(content.sample ? "Teams, players and results are fictional sample data." : "Contains figures from GRID match data, licensed for the hackathon only. Keep this inside the team.", 8, FAINT),
    ],
    content,
  );
}

/** Rows that stay on one page. With `least` a page may end between them, when at least so many stand on both sides. */
const together = (rows: Block[], least = rows.length) => rows.map((row, i) => ({ ...row, leads: i < least - 1 || (i >= rows.length - least && i < rows.length - 1) }));

function note(say: string, size = 8.6, color: string = SOFT): Block {
  const lines = words(say, text(size, color), RIGHT - LEFT - 40, size * 1.4);
  return { gap: 12, h: lines.h, draw: (pen, y) => lines.draw(pen, LEFT, y) };
}

const label = (say: string): Block => ({ gap: 10, leads: true, h: 17, draw: (pen, y) => pen.text(say, LEFT, y + 10, bold(8.6, SOFT)) });

/** Where each team has an edge, and from how many matches. */
function teams({ teams }: Content): Block {
  const halves = WHO.map((who) => stack([words(teams[who].edge, bold(10.6), HALF, 14.6), air(1), words(teams[who].matches, small, HALF, 12.2)]));
  return { gap: 13, h: Math.max(...halves.map((h) => h.h)), draw: (pen, y) => halves.forEach((h, i) => h.draw(pen, i ? FACTS : LEFT, y)) };
}

/* ───────────── the short version ───────────── */

/** Three columns, like on the page: what the numbers say, the numbers, and what they may mean. */
const [SAY, PLATE] = [176, 68];
const MIDDLE = LEFT + SAY + 14 + PLATE;
const PLAN = MIDDLE + PLATE + 14;
/** The words under a rate, and how high a line of them is. */
const [UNDER, STEP] = [7.4, 9.6];

const signs: Block = {
  leads: true,
  h: 18,
  draw: (pen, y) => {
    kindOf(pen, "observation", LEFT, y);
    kindOf(pen, "hypothesis", PLAN, y, ", to check on video");
  },
};

function point(content: Content, p: Point, n: number): Block {
  const name = !!p.map || !p.benefit;
  const flag: Words = {
    h: 15,
    draw: (pen, x, y) => {
      const after = x + (n < 10 ? 11 : 15);
      pen.text(String(n), x, y + 8.6, bold(8.6, FAINT));
      square(pen, after, y + 8.8, p.benefit ? COLOR[p.benefit] : TEXT, 7.4);
      pen.text(p.label, after + 12, y + 8.6, bold(8.6));
    },
  };
  const left = stack([
    flag,
    words(p.title, name ? { face: "wide", size: 14, color: TEXT } : bold(11), SAY, name ? 17.5 : 14.2, 3),
    air(2),
    words(p.say, text(9.2, SOFT), SAY, 12.6),
    ...(p.map ? [air(5), reasons(content, p.map)] : []),
  ]);
  const plan = stack([words(p.plan, text(9.7), RIGHT - PLAN - 9, 13.4), ...(p.benefit ? [air(4), words(`Watch: ${p.watch.label}`, bold(8.8, SOFT), RIGHT - PLAN - 9, 12)] : [])]);
  const under = underRates(p, UNDER, PLATE - 12);
  const h = Math.max(8 + Math.max(left.h, plan.h, 52) + 9, 46 + (under.most - 1) * STEP);
  return {
    h,
    draw: (pen, y, first) => {
      if (!first) rule(pen, y);
      left.draw(pen, LEFT, y + 8);
      for (const who of WHO) plate(pen, who, p[who], under, y, h);
      doubt(pen, PLAN, y + 10, y + 8 + plan.h);
      plan.draw(pen, PLAN + 9, y + 8);
    },
  };
}

/** The two plates meet in the middle. */
function plate(pen: Pen, who: Who, side: Point[Who], under: ReturnType<typeof underRates>, y: number, h: number) {
  const [x, inner, align] = who === "us" ? ([MIDDLE - PLATE, MIDDLE - 7, "right"] as const) : ([MIDDLE, MIDDLE + 7, "left"] as const);
  pen.rect(x, y, PLATE, h, side.rate === null ? PLAIN : (side.lit ? FULL : PALE)[who]);
  percent(pen, pct(side.rate, 1), inner, y + 26, figure(22, INK, align), 0.66, PLATE - 14);
  under[who].forEach((line, i) => pen.text(line, inner, y + h - 7.5 - (under.most - 1 - i) * STEP, { face: under.face, size: UNDER, color: INK, align }));
}

/** Where the difference on a map comes from. */
function reasons({ d }: Content, map: string): Words {
  const m = d.maps.find((x) => x.map === map);
  const column = (who: Who) => 50 + WHO.indexOf(who) * 64;
  return {
    h: 12 + MAP_REASONS.length * 13,
    draw: (pen, x, y) => {
      for (const who of WHO) {
        square(pen, x + column(who), y + 7.6, FULL[who], 5.6);
        oneLine(pen, d[who].name, x + column(who) + 9, y + 7.6, bold(7.8), "figure", 52);
      }
      MAP_REASONS.forEach((r, i) => {
        const line = y + 21.5 + i * 13;
        pen.rect(x, line - 9.4, SAY, 0.5, LINE);
        pen.text(r.name, x, line, text(8.4, SOFT));
        for (const who of WHO) {
          const t = m?.[who];
          if (t) share(pen, r.rate(t), r.n(t), x + column(who), line, 11);
        }
      });
    },
  };
}

/** "41.0% of 61" */
function share(pen: Pen, rate: number | null, n: number, x: number, y: number, size: number) {
  const ink = figure(size);
  percent(pen, pct(rate, 1), x, y, ink, 0.72, widthOf("88.8", ink) + size * 0.5);
  pen.text(`of ${num(n)}`, x + widthOf("88.8", ink) + size * 0.62, y, text(size * 0.36 + 4, SOFT));
}

/* ───────────── ten situations ───────────── */

/** How to read the bars. */
const key = (average: string): Block => ({
  leads: true,
  h: 15,
  draw: (pen, y) => {
    const ink = text(8.2, SOFT);
    let x = LEFT;
    const word = (say: string) => {
      pen.text(say, x, y + 8, ink);
      x += widthOf(say, ink) + 18;
    };
    pen.rect(x, y + 2.4, 20, 6, FULL.us);
    pen.rect(x + 13, y + 5.1, 15, 0.8, TEXT);
    x += 33;
    word("Rate, with its 90% interval");
    pen.rect(x, y, 1.2, 11, TEXT);
    x += 6;
    word(average[0].toUpperCase() + average.slice(1));
  },
});

type Rate = { label: string; rate: number | null; low?: number | null; high?: number | null; average: number | null; lit: boolean; count: string; recent?: string };

/** Two rates against each other: the bars grow from the middle of the page to the side of their team. */
function duel(pen: Pen, y: number, title: string, sides: Record<Who, Rate>, verdict: { say: string; color?: string }) {
  const room = 118;
  pen.text(title, SEAM, y + 12.4, { ...fit(title, ["bold", "figure"], 9.4, 2 * room), color: TEXT, align: "center" });
  for (const who of WHO) {
    const s = sides[who];
    const [edge, inner, align] = who === "us" ? ([LEFT, 1, "left"] as const) : ([RIGHT, -1, "right"] as const);
    percent(pen, pct(s.rate, 1), edge, y + 24, figure(21, TEXT, align), 0.66, 46);
    const beside = edge + inner * 51;
    oneLine(pen, s.label, beside, y + 12, bold(7.7, TEXT, align), "figure", 86);
    pen.text(s.count, beside, y + 22, text(7.8, SOFT, align));
    if (s.recent) pen.text(s.recent, beside, y + 31.6, text(7.8, FAINT, align));

    const at = (v: number) => SEAM - inner * (1 + v * (room - 1));
    const part = (from: number, to: number, top: number, h: number, color: string) => pen.rect(Math.min(at(from), at(to)), top, Math.abs(at(to) - at(from)), h, color);
    const top = y + 18;
    part(0, 1, top, 7, TRACK);
    if (s.rate !== null) part(0, s.rate, top, 7, (s.lit ? FULL : PALE)[who]);
    if (s.low != null && s.high != null) {
      part(s.low, s.high, top + 3.1, 0.8, TEXT);
      for (const end of [s.low, s.high]) pen.rect(at(end) - 0.4, top + 1.4, 0.8, 4.2, TEXT);
    }
    if (s.average !== null) pen.rect(at(s.average) - 0.6, top - 2.4, 1.2, 11.8, TEXT);
  }
  const ink = verdict.color ? bold(8) : text(8, FAINT);
  if (verdict.color) square(pen, SEAM - widthOf(verdict.say, ink) / 2 - 10, y + 36.4, verdict.color);
  pen.text(verdict.say, SEAM, y + 36, { ...ink, align: "center" });
}

function situation({ d }: Content, m: S["Matchup"]): Block {
  const side = (s: S["MatchupSide"]): Rate => ({
    label: s.label,
    rate: s.rate,
    low: s.low,
    high: s.high,
    average: s.league,
    lit: isClear(s),
    count: s.n ? `${num(s.successes)} of ${num(s.n)}` : "no rounds",
    recent: s.recent.n > 0 && s.recent.n < s.n ? `Last ${d.recent_maps} maps: ${pct(s.recent.rate)} of ${num(s.recent.n)}` : undefined,
  });
  const { text: say, benefit } = verdictOf(m, d);
  return {
    h: 43,
    draw: (pen, y, first) => {
      if (!first) rule(pen, y);
      duel(pen, y, m.title, { us: side(m.us), them: side(m.them) }, { say, color: benefit && COLOR[benefit] });
    },
  };
}

/* ───────────── maps ───────────── */

/** Where the columns of the table begin. The last two end there. */
const MAP = { us: 138, them: 236, gap: 374, better: 420, recent: RIGHT } as const;
const REACH = 38;

const reachOf = (maps: S["PrepMap"][]) => Math.max(0.2, ...maps.flatMap((m) => (m.gap ? [Math.abs(m.gap.low), Math.abs(m.gap.high)] : [])));

function mapTable(content: Content, maps: S["PrepMap"][]): Block[] {
  const { d } = content;
  const head: Block = {
    leads: true,
    h: 24,
    draw: (pen, y) => {
      const ink = text(7.6, SOFT);
      for (const who of WHO) {
        square(pen, MAP[who], y + 7.4, FULL[who], 5.6);
        oneLine(pen, d[who].name, MAP[who] + 9, y + 7.4, bold(8), "figure", 78);
        pen.text("rounds won", MAP[who], y + 17.6, ink);
        pen.text("maps", MAP[who] + 66, y + 17.6, ink);
      }
      pen.text("Difference with its 90% interval", MAP.gap - REACH, y + 7.4, bold(8));
      oneLine(pen, `${d.us.name} better to the left`, MAP.gap - REACH, y + 17.6, ink, "figure", 128);
      oneLine(pen, "In the last", RIGHT, y + 7.4, { ...bold(8), align: "right" }, "figure", 60);
      oneLine(pen, `${d.recent_series} series of ${d.them.name}`, RIGHT, y + 17.6, { ...ink, align: "right" }, "figure", 76);
    },
  };
  return [head, ...together(maps.map((m) => mapRow(content, m, reachOf(d.maps))))];
}

function mapRow({ d, agent }: Content, m: S["PrepMap"], reach: number): Block {
  const comp = d.them.comps.find((c) => c.map === m.map);
  const agents = comp && `${d.them.name}: ${comp.composition.map(agent).join(", ")} (${comp.played} of ${plural(m.them?.maps ?? comp.played, "map")}, won ${comp.won})`;
  const last = !m.in_rotation && m.league_last_played ? `last played ${date(m.league_last_played)}` : undefined;
  const more = [agents, last].filter(Boolean).join("   ·   ");
  return {
    h: 31,
    draw: (pen, y, first) => {
      if (!first) rule(pen, y);
      const line = y + 13.4;
      pen.text(mapName(m.map), LEFT, line, { ...fit(mapName(m.map), ["wide", "bold"], 10.6, 92), color: TEXT });
      if (isClearMap(m)) square(pen, LEFT, y + 24.6, FULL[m.edge], 5.6);
      oneLine(pen, mapVerdict(m, d), LEFT + (isClearMap(m) ? 9 : 0), y + 24.4, isClearMap(m) ? bold(7.8) : text(7.8, SOFT), "figure", 84);
      for (const who of WHO) {
        const t = m[who];
        if (!t) pen.text("not played", MAP[who], line, text(8, FAINT));
        else {
          share(pen, t.round_win_rate, t.rounds_played, MAP[who], line, 13.4);
          pen.text(mapRecord(t), MAP[who] + 66, line, text(8.8));
        }
      }
      if (m.gap) {
        const at = (v: number) => MAP.gap - (v / reach) * REACH;
        const part = (a: number, b: number, top: number, h: number, color: string) => pen.rect(Math.min(at(a), at(b)), top, Math.max(0.8, Math.abs(at(a) - at(b))), h, color);
        const { diff, low, high } = m.gap;
        const better: Who = diff > 0 ? "us" : "them";
        pen.rect(MAP.gap - REACH, line - 7, 2 * REACH, 7, TRACK);
        part(0, diff, line - 7, 7, (isClearMap(m) ? FULL : PALE)[better]);
        part(low, high, line - 3.9, 0.8, TEXT);
        for (const end of [low, high]) pen.rect(at(end) - 0.4, line - 5.6, 0.8, 4.2, TEXT);
        pen.rect(MAP.gap - 0.5, line - 9.2, 1, 11.4, TEXT);
        const level = Math.abs(diff) < 0.0005;
        oneLine(pen, level ? "Level" : `${d[better].name} +${points(Math.abs(diff))}`, MAP.better, line, isClearMap(m) ? bold(8.6) : text(8.6), "figure", 74);
      } else pen.text("one team only", MAP.gap - REACH, line, text(8, FAINT));
      pen.text(`${m.them?.recent_series ?? 0} of ${d.recent_series}`, RIGHT, line, text(8.8, TEXT, "right"));
      if (more) oneLine(pen, more, MAP.us, y + 24.4, text(7.8, SOFT), "figure", RIGHT - MAP.us);
    },
  };
}

/** Both directions next to each other: the opponent's attack first, because it is what we defend against. */
const SITE = [
  { attacker: "them", defender: "us", x: 108 },
  { attacker: "us", defender: "them", x: 335 },
] as const;

const siteHead = ({ d }: Content): Block => ({
  leads: true,
  h: 24,
  draw: (pen, y) => {
    const ink = text(7.6, SOFT);
    for (const { attacker, defender, x } of SITE) {
      square(pen, x, y + 7.4, FULL[attacker], 5.6);
      oneLine(pen, `When ${d[attacker].name} attack`, x + 9, y + 7.4, bold(8), "figure", 200);
      pen.text("where the spike goes", x, y + 17.6, ink);
      oneLine(pen, `${d[defender].name} retakes`, x + 158, y + 17.6, ink, "figure", 62);
    }
  },
});

function siteRow({ d }: Content, map: string): Block {
  const sides = SITE.map((s) => ({ ...s, ...sitesOf(d, map, s.attacker) }));
  const line = 11.8;
  return {
    h: 6 + Math.max(...sides.map((s) => (s.all ? s.rows.length : 1))) * line + 3,
    draw: (pen, y, first) => {
      if (!first) rule(pen, y);
      pen.text(mapName(map), LEFT, y + 14, { ...fit(mapName(map), ["wide", "bold"], 9.6, 62), color: TEXT });
      for (const { attacker, x, all, rows } of sides) {
        if (!all) pen.text("no plants logged", x, y + 14, text(8, FAINT));
        else
          rows.forEach((r, i) => {
            const base = y + 14 + i * line;
            pen.text(r.site, x, base, bold(8.6));
            pen.rect(x + 11, base - 6.2, 36, 6, TRACK);
            pen.rect(x + 11, base - 6.2, 36 * r.share, 6, FULL[attacker]);
            percent(pen, pct(r.share), x + 52, base, figure(10.6), 0.74);
            pen.text(`${plural(r.plants.n, "plant")}, won ${num(r.plants.successes)}`, x + 78, base, text(8, SOFT));
            pen.text(r.retakes.n ? `${num(r.retakes.successes)} of ${num(r.retakes.n)}` : "none", x + 158, base, text(8, SOFT));
          });
      }
    },
  };
}

/* ───────────── line-ups ───────────── */

type Player = S["PrepPlayer"];
/** The columns from the right edge on, each with its width. */
const NUMBERS: { name: string; w: number; tag?: Player["tags"][number]; cell: (p: Player) => string }[] = [
  { name: "Rounds", w: 32, cell: (p) => num(p.rounds) },
  { name: "Op", w: 22, tag: "operator", cell: (p) => num(p.operator_rounds) },
  { name: "FD", w: 24, cell: (p) => num(p.fdpr, 2) },
  { name: "FK", w: 24, tag: "opener", cell: (p) => num(p.fkpr, 2) },
  { name: "KAST", w: 27, cell: (p) => pct(p.kast) },
  { name: "K/D", w: 25, cell: (p) => num(p.kd, 2) },
  { name: "ADR", w: 0, tag: "damage", cell: (p) => num(p.adr, 1) },
];

function lineups({ d, agent }: Content): Block[] {
  const sides = WHO.map((who, i) => ({ who, x: i ? FACTS : LEFT, team: d[who] }));
  /** Calls `each` with the right edge of every column. */
  const columns = (x: number, each: (c: (typeof NUMBERS)[number], right: number) => void) => {
    let right = x + HALF;
    for (const c of NUMBERS) {
      each(c, right);
      right -= c.w;
    }
  };
  const head: Block = {
    leads: true,
    h: 36,
    draw: (pen, y) => {
      for (const { who, x, team } of sides) {
        pen.rect(x, y, HALF, 19, FULL[who]);
        pen.text(team.name, x + 7, y + 13.4, { ...fit(team.name, ["wide", "bold"], 11, HALF - 14), color: INK });
        pen.text("Their latest five", x, y + 31, text(7.6, SOFT));
        columns(x, (c, right) => pen.text(c.name, right, y + 31, text(7.6, SOFT, "right")));
      }
    },
  };
  const rows = Array.from({ length: Math.max(...sides.map((s) => s.team.lineup.length)) }, (_, i): Block => ({
    h: 27,
    draw: (pen, y) => {
      for (const { who, x, team } of sides) {
        const p = team.lineup[i];
        if (!p) continue;
        pen.rect(x, y, HALF, 0.5, LINE);
        pen.text(p.name, x, y + 12, { ...fit(p.name, ["wide", "bold", "figure"], 9.8, 56), color: TEXT });
        pen.text(p.agents.map(agent).join(", "), x, y + 21.6, text(7.8, SOFT));
        columns(x, (c, right) => {
          const [value, ink] = [c.cell(p), c.name === "ADR" ? figure(13, TEXT, "right") : text(8.6, TEXT, "right")];
          const most = c.tag && p.tags.includes(c.tag);
          if (most) pen.rect(right - widthOf(value, ink) - 3, y + 2, widthOf(value, ink) + 6, 13, FULL[who]);
          pen.text(value, right, y + 12, most ? { ...ink, face: ink.face === "text" ? "bold" : ink.face, color: INK } : ink);
        });
      }
    },
  }));
  return [head, ...together([...rows, note("ADR: average damage per round. KAST: share of rounds with a kill, an assist, a survival or a traded death. FK and FD: first kills and first deaths per round. Op: rounds with an Operator.")])];
}

function operator({ d }: Content): Block {
  const side = (who: Who): Rate => {
    const { team, league } = d[who].operator;
    return { label: d[who].name, rate: team.op_round_share, average: league.op_round_share, lit: false, count: `${num(team.with_op)} of ${num(team.team_rounds)}` };
  };
  return {
    gap: 12,
    h: 43,
    draw: (pen, y, first) => {
      if (!first) rule(pen, y);
      duel(pen, y, "Rounds with an Operator after the buy phase", { us: side("us"), them: side("them") }, { say: `Upright mark: ${averageOfBoth(d.us.baseline_circuit, d.them.baseline_circuit)}` });
    },
  };
}

/* ───────────── earlier meetings ───────────── */

function meeting({ d }: Content, m: S["Meeting"]): Words {
  const us = d.us.team_id;
  const ours = (of: Pick<S["MapScore"], "team1_score" | "team2_score">) => (m.team1_id === us ? { us: of.team1_score, them: of.team2_score } : { us: of.team2_score, them: of.team1_score });
  const color = (who: Who, winner: string | null) => (winner === d[who].team_id ? FULL : PALE)[who];
  const who = words(meetingNote(d, m), text(7.8, SOFT), HALF, 10.8);
  const [bar, line] = [62, 12.6];
  return {
    h: 13 + 23 + 5 + m.maps.length * line + 3 + who.h,
    draw: (pen, x, y) => {
      const day = date(m.scheduled_start);
      pen.text(day, x + HALF, y + 7.4, text(8, SOFT, "right"));
      oneLine(pen, m.event, x, y + 7.4, text(8, SOFT), "figure", HALF - widthOf(day, text(8)) - 10);
      const [score, half] = [ours(m), HALF / 2];
      for (const side of WHO) {
        const [left, inner, outer, align, other] = side === "us" ? ([x, x + half - 8, x + 7, "right", "left"] as const) : ([x + half, x + half + 8, x + HALF - 7, "left", "right"] as const);
        pen.rect(left, y + 13, half, 23, color(side, m.winner_team_id));
        pen.text(num(score[side]), inner, y + 31, figure(19, INK, align));
        pen.text(d[side].name, outer, y + 28, { ...fit(d[side].name, ["wide", "bold", "figure"], 9.6, half - 36), color: INK, align: other });
      }
      m.maps.forEach((g, i) => {
        const base = y + 41 + i * line;
        const rounds = ours(g);
        const all = (rounds.us ?? 0) + (rounds.them ?? 0);
        const cut = (HALF - bar) * (all ? (rounds.us ?? 0) / all : 0.5);
        oneLine(pen, `${mapName(g.map)}${g.valid ? "" : " (invalid)"}`, x, base + 8, text(8.4), "figure", bar - 6);
        pen.rect(x + bar, base, cut, 10.6, color("us", g.winner_team_id));
        pen.rect(x + bar + cut, base, HALF - bar - cut, 10.6, color("them", g.winner_team_id));
        pen.text(num(rounds.us), x + bar + 4, base + 8.2, bold(8.4, INK));
        pen.text(num(rounds.them), x + HALF - 4, base + 8.2, bold(8.4, INK, "right"));
      });
      who.draw(pen, x, y + 44 + m.maps.length * line);
    },
  };
}
