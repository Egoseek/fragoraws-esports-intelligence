import { WHO } from "../analysis/data";
import type { Content } from "./content";
import { scoreColors } from "./light";
import { BLUE, brand, INK, legend, mix, ORANGE, percent, plate, plateWidth, row, sign, trail, type RowLook } from "./parts";
import { fit, widthOf, wrap, type Ink, type Pen } from "./pen";

/** The analysis on one sheet of paper, A4 in points. */
export const PAPER = { w: 595.28, h: 841.89 } as const;

const TEXT = "#111418";
const SOFT = "#454c56";
const FAINT = "#6b727c";
const LINE = "#d3d7dc";
const TRACK = "#e6e9ec";
const PLAIN = "#f0f2f4";
const BAR = { us: BLUE, them: ORANGE } as const;
/** Darker for letters, which need more contrast on white. */
const TEAM = { us: "#1560c4", them: "#b5450a" } as const;

const [LEFT, RIGHT, MIDDLE] = [40, PAPER.w - 40, PAPER.w / 2];
const mono = (size: number, color: string): Ink => ({ face: "mono", size, color, track: 0.06 });
const heading: Ink = { face: "wide", size: 13, color: TEXT };

export function drawPaper(pen: Pen, content: Content) {
  const nothing: Pen = { rect() {}, fill() {}, stroke() {}, text() {} };
  // The room that is left on the page goes between its parts.
  const left = PAPER.h - 62 - draw(nothing, content, 0);
  draw(pen, content, Math.min(16, Math.max(0, left / 7)));

  const y = PAPER.h - 44;
  pen.rect(LEFT, y, RIGHT - LEFT, 0.8, TEXT);
  const foot = mono(7.4, SOFT);
  pen.text("AI MATCH ANALYSIS", LEFT, y + 17, foot);
  trail(pen, [content.mark.toUpperCase(), content.date.toUpperCase(), "1 OF 1"], RIGHT, y + 17, foot, FAINT, 9);
}

/** Draws everything between the edges. `air` is more room before each part. The answer is where it ends. */
function draw(pen: Pen, content: Content, air: number): number {
  const { chance, names } = content;
  const rule = (y: number) => pen.rect(LEFT, y, RIGHT - LEFT, 0.6, LINE);
  const small = mono(7.4, SOFT);

  brand(pen, LEFT, 43, 11.5, TEXT);
  trail(pen, ["VALORANT", ...(chance ? [`BEST OF ${chance.bestOf}`] : [])], RIGHT, 42.5, mono(8, SOFT), FAINT, 11);
  pen.rect(LEFT, 57, RIGHT - LEFT, 1, TEXT);

  let y = 82 + air * 0.6;
  pen.text("TEAM COMPARISON", LEFT, y, mono(8, SOFT));
  const title = `${names.us} vs ${names.them}`;
  y += 34;
  pen.text(title, LEFT - 1, y, { ...fit(title, ["wide", "bold"], 34, RIGHT - LEFT), color: TEXT });
  const text: Ink = { face: "text", size: 11.6, color: SOFT };
  y += 21;
  const summary = wrap(chance ? `${content.verdict}. ${content.summary}` : content.summary, text, RIGHT - LEFT - 40, 4);
  summary.forEach((line, i) => pen.text(line, LEFT, y + i * 16.4, text));
  y += (summary.length - 1) * 16.4 + 30 + air;

  /* ── the chance ── */
  pen.text(chance ? "Series win probability" : "Rounds won, each team in its own circuit", LEFT, y, heading);
  if (chance) pen.text(`${chance.matches.toLocaleString("en-US")} SIMULATIONS`, RIGHT, y, { ...small, align: "right" });
  y += 16;
  const h = 52;
  for (const who of WHO) {
    const [edge, inner, align] = who === "us" ? ([LEFT, 1, "left"] as const) : ([RIGHT, -1, "right"] as const);
    if (who === "them") pen.text("vs", MIDDLE, y + h / 2 + 3.4, { face: "bold", size: 11, color: FAINT, align: "center" });
    plate(pen, who, content.letters[who], edge, y, h);
    const x = edge + inner * (plateWidth(h) + 13);
    pen.text(names[who], x, y + 9.4, { ...fit(names[who], ["bold", "figure"], 11.5, MIDDLE - LEFT - plateWidth(h) - 40), color: TEAM[who], align });
    percent(pen, content.figures[who].share, x - inner, y + h, { face: "figure", size: 50, color: TEXT, align }, 0.72);
    pen.text(content.figures[who].long, edge, y + h + 17, { face: "text", size: 9.4, color: SOFT, align });
  }
  pen.rect(MIDDLE - 0.3, y, 0.6, 16, LINE);
  pen.rect(MIDDLE - 0.3, y + h - 16, 0.6, 16, LINE);
  y += h + 26;
  if (chance) {
    strip(pen, chance.scores, y, 28);
    y += 28 + 14;
    pen.text(`Each score shows the map wins of ${names.us} first.`, LEFT, y, { face: "text", size: 8.6, color: FAINT });
  } else if (content.reason) {
    const lines = wrap(content.reason, { face: "text", size: 9.4 }, RIGHT - LEFT, 3);
    y += 11;
    lines.forEach((line, i) => pen.text(line, LEFT, y + i * 13, { face: "text", size: 9.4, color: SOFT }));
    y += (lines.length - 1) * 13;
  }
  y += 15 + air / 2;
  rule(y);

  /* ── the numbers ── */
  y += 23 + air / 2;
  pen.text("Past performance", LEFT, y, heading);
  legend(pen, names, RIGHT, y, { face: "bold", size: 9.6, color: TEXT }, BAR);
  y += 25;
  const look: RowLook = { left: LEFT, right: RIGHT, bar: 118, gap: 82, h: 5, track: TRACK, ...BAR, value: { face: "bold", size: 11.4, color: TEXT }, label: { face: "text", size: 10.6, color: TEXT } };
  content.rows.forEach((r, i) => {
    row(pen, r, y + i * 25, look);
    if (i) rule(y + i * 25 - 16.2);
  });
  y += (content.rows.length - 1) * 25 + 15 + air / 2;
  rule(y);

  /* ── what stands out ── */
  if (content.facts.length) {
    y += 24 + air / 2;
    const half = (RIGHT - LEFT - 20) / 2;
    content.facts.forEach((f, i) => {
      const x = i ? RIGHT - half : LEFT;
      sign(pen, f.sign, x, y - 8.4, 17, TEAM[f.who]);
      pen.text(f.head, x + 25, y, { ...fit(f.head, ["bold", "figure"], 10.8, half - 25), color: TEXT });
      pen.text(f.more, x + 25, y + 14.4, { ...fit(f.more, ["text", "figure"], 10.4, half - 25), color: SOFT });
    });
    y += 14.4;
  }

  /* ── the best maps ── */
  if (content.maps.best.length) {
    y += 34 + air;
    pen.text("Best maps by team", LEFT, y, heading);
    pen.text(content.maps.title.toUpperCase(), RIGHT, y, { ...small, align: "right" });
    y += 13;
    const card = { w: (RIGHT - LEFT - 14) / 2, h: 58 };
    for (const m of content.maps.best) {
      const x = m.who === "us" ? LEFT : RIGHT - card.w;
      pen.rect(x, y, card.w, card.h, PLAIN);
      pen.rect(x, y, card.h + 10, card.h, mix("#ffffff", BAR[m.who], 0.2));
      if (m.outline) {
        const scale = (card.h - 10) / Math.max(m.outline.width, m.outline.height);
        pen.fill(m.outline.path, BAR[m.who], { x: x + (card.h + 10 - m.outline.width * scale) / 2, y: y + (card.h - m.outline.height * scale) / 2, scale });
      } else pen.text(m.name[0], x + (card.h + 10) / 2, y + card.h / 2 + 11, { face: "wide", size: 31, color: BAR[m.who], align: "center" });
      const start = x + card.h + 21;
      const room = card.w - card.h - 21 - 62;
      pen.text(m.team, start, y + 22, { ...fit(m.team, ["bold", "figure"], 9.4, room), color: TEAM[m.who] });
      pen.text(m.name, start, y + 41, { ...fit(m.name, ["wide", "bold"], 16, room), color: TEXT });
      percent(pen, m.rate, x + card.w - 13, y + 40, { face: "figure", size: 31, color: TEXT, align: "right" }, 0.72);
    }
    y += card.h;
  }

  /* ── how good the model is ── */
  y += 30 + air;
  pen.text(content.check ? "Model check" : "Data", LEFT, y, heading);
  trail(pen, content.learned.map((w) => w.toUpperCase()), RIGHT, y, small, FAINT, 9);
  y += 17;
  const note: Ink = { face: "text", size: 10, color: SOFT };
  const data = content.check ? `Data: ${content.data}.` : `${content.data[0].toUpperCase()}${content.data.slice(1)}.`;
  const lines = [...(content.check ? wrap(content.check, note, RIGHT - LEFT - 20, 3) : []), ...wrap(data, note, RIGHT - LEFT - 20, 2)];
  lines.forEach((line, i) => pen.text(line, LEFT, y + i * 14.4, note));
  return y + (lines.length - 1) * 14.4;
}

/** The possible results next to each other, each as wide as it is likely. */
function strip(pen: Pen, scores: NonNullable<Content["chance"]>["scores"], y: number, h: number) {
  const tones = scoreColors(scores, (color, step) => mix(color, "#ffffff", 0.5 + step * 0.56));
  let x = LEFT;
  scores.forEach((s, i) => {
    const from = x;
    x += s.share * (RIGHT - LEFT);
    pen.rect(from + (i ? 0.8 : 0), y, x - from - (i ? 0.8 : 0) - (i < scores.length - 1 ? 0.8 : 0), h, tones[i]);
    const [score, share] = [s.text, `${Math.round(s.share * 100)}%`];
    const [one, two] = [widthOf(score, { face: "bold", size: 11.6 }), widthOf(share, { face: "text", size: 10.6 })];
    const [middle, line] = [(from + x) / 2, y + h / 2 + 4.1];
    if (one + 7 + two <= x - from - 6) {
      const start = middle - (one + 7 + two) / 2;
      pen.text(score, start, line, { face: "bold", size: 11.6, color: INK });
      pen.text(share, start + one + 7, line, { face: "text", size: 10.6, color: INK });
    } else if (one <= x - from - 3) pen.text(score, middle, line, { face: "bold", size: 11.6, color: INK, align: "center" });
  });
}
