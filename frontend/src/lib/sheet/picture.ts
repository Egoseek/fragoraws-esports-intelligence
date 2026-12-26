import { WHO, type Analysis } from "../analysis/data";
import type { Content } from "./content";
import { drawLight, scoreColors } from "./light";
import { BLUE, brand, INK, legend, mix, ORANGE, percent, plate, plateWidth, row, sign, trail, type RowLook } from "./parts";
import { canvasPen, fit, fitName, widthOf, wrap, type Ink, type Pen } from "./pen";

/** The analysis as a picture for a chat or a phone: 4 to 5, dark like the screen it comes from. */
export const PICTURE = { w: 1080, h: 1350 } as const;

const GROUND = "#08090b";
const LINE = "#262a31";
const TEXT = "#f3f4f2";
const SOFT = "#b9bec6";
const FAINT = "#8b929c";
const TRACK = "#22262d";
const LIME = "#c8ff2e";
const TEAM = { us: BLUE, them: ORANGE } as const;

const [LEFT, RIGHT, MIDDLE] = [48, PICTURE.w - 48, PICTURE.w / 2];
const HERO = { x: 0, y: 76, w: PICTURE.w, h: 362 };
const BALL = { x: MIDDLE, y: 238, r: 112 };
const STRIP = { y: HERO.y + HERO.h, h: 62 };

const mono = (size: number, color: string): Ink => ({ face: "mono", size, color, track: 0.06 });

export function drawPicture(c: CanvasRenderingContext2D, a: Analysis, content: Content) {
  const pen = canvasPen(c);
  const sharp = c.getTransform().a;
  pen.rect(0, 0, PICTURE.w, PICTURE.h, GROUND);
  hero(c, pen, a, content, sharp);

  brand(pen, LEFT, 45, 21, TEXT);
  trail(pen, ["VALORANT", "TEAM COMPARISON", ...(content.chance ? [`BEST OF ${content.chance.bestOf}`] : [])], RIGHT, 44, mono(16, SOFT), FAINT, 20);
  pen.rect(0, HERO.y - 1, PICTURE.w, 1, LINE);

  strip(pen, content);

  /* ── the result in words ── */
  let y = STRIP.y + STRIP.h + 74;
  const title = content.verdict.toUpperCase();
  pen.text(title, LEFT, y, { ...fit(title, ["figure"], 68, RIGHT - LEFT), color: TEXT, track: 0.005 });
  const text: Ink = { face: "text", size: 25, color: SOFT };
  const lines = wrap(content.summary, text, RIGHT - LEFT - 60, 3);
  y += 46;
  lines.forEach((line, i) => pen.text(line, LEFT, y + i * 34, text));
  y += (lines.length - 1) * 34 + 36;
  /** A third line of text takes its room from the maps. */
  const less = Math.max(0, lines.length - 2) * 34;
  const rule = () => pen.rect(LEFT, y, RIGHT - LEFT, 1, LINE);
  const heading: Ink = { face: "wide", size: 25, color: TEXT };

  /* ── the numbers ── */
  rule();
  y += 48;
  pen.text("Past performance", LEFT, y, heading);
  legend(pen, content.names, RIGHT, y, { face: "bold", size: 21, color: TEXT }, TEAM);
  y += 61;
  const look: RowLook = {
    left: LEFT,
    right: RIGHT,
    bar: 230,
    gap: 156,
    h: 12,
    track: TRACK,
    ...TEAM,
    value: { face: "bold", size: 25, color: TEXT },
    label: { face: "text", size: 23, color: TEXT },
  };
  content.rows.forEach((r, i) => row(pen, r, y + i * 54, look));
  y += (content.rows.length - 1) * 54 + 36;

  /* ── the best maps ── */
  rule();
  y += 48;
  pen.text("Best maps", LEFT, y, heading);
  pen.text(content.maps.title.toUpperCase(), RIGHT, y - 1, { ...mono(16, SOFT), align: "right" });
  y += 26;
  const card = { w: (RIGHT - LEFT - 24) / 2, h: 140 - less };
  for (const m of content.maps.best) mapCard(c, pen, m, m.who === "us" ? LEFT : RIGHT - card.w, y, card.w, card.h);
  y += card.h + 47;

  /* ── what stands out ── */
  content.facts.forEach((f, i) => {
    const x = i ? RIGHT - card.w : LEFT;
    sign(pen, f.sign, x, y - 16, 33, TEAM[f.who]);
    const room = card.w - 48;
    pen.text(f.head, x + 48, y, { ...fit(f.head, ["bold", "figure"], 22, room), color: TEXT });
    pen.text(f.more, x + 48, y + 30, { ...fit(f.more, ["text", "figure"], 22, room), color: SOFT });
  });

  /* ── the lower edge ── */
  y = PICTURE.h - 70;
  rule();
  const foot = mono(15.5, SOFT);
  pen.text("AI MATCH ANALYSIS", LEFT, y + 41, { ...foot, color: LIME });
  const learned = content.learned.map((w) => w.toUpperCase());
  const wide = learned.reduce((sum, w) => sum + widthOf(w, foot), 0) + widthOf("/", foot) + 32;
  trail(pen, learned, MIDDLE - 38 + wide / 2, y + 41, foot, FAINT, 16);
  pen.text(content.mark.toUpperCase(), RIGHT - 142, y + 41, { ...foot, align: "right" });
  pen.text(content.date.toUpperCase(), RIGHT, y + 41, { ...foot, align: "right" });
}

function hero(c: CanvasRenderingContext2D, pen: Pen, a: Analysis, content: Content, sharp: number) {
  drawLight(c, a, content, HERO, BALL, sharp);
  /** Names and numbers stand in front of the light, so it gets quiet behind them: an ellipse that fades at its edge. */
  const quiet = (x: number, y: number, w: number, h: number) => {
    c.save();
    c.translate(x, y);
    c.scale(w, h);
    const shade = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    shade.addColorStop(0, "rgb(8 9 11 / 0.88)");
    shade.addColorStop(0.62, "rgb(8 9 11 / 0.74)");
    shade.addColorStop(1, "rgb(8 9 11 / 0)");
    c.fillStyle = shade;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  };
  const { chance } = content;
  const emblem = 50;
  for (const who of WHO) {
    const [edge, inner, align] = who === "us" ? ([LEFT, 1, "left"] as const) : ([RIGHT, -1, "right"] as const);
    const start = edge + inner * (plateWidth(emblem) + 14);
    const { lines, size } = fitName(content.names[who].toUpperCase(), "figure", 42, 29, 250);
    const name: Ink = { face: "figure", size, color: TEAM[who], align };
    const wide = Math.max(...lines.map((line) => widthOf(line, name)));
    const middle = HERO.y + 34 + emblem / 2;
    quiet(edge + inner * 130, HERO.y + 178, 250, 200);
    quiet(start + (inner * wide) / 2, middle, wide / 2 + 62, 58);
    plate(pen, who, content.letters[who], edge, middle - emblem / 2, emblem);
    lines.forEach((line, i) => pen.text(line, start, middle + size * (0.355 + (i - (lines.length - 1) / 2) * 0.93), name));

    const { share, short } = content.figures[who];
    percent(pen, share, edge - inner * 1.5, HERO.y + 262, { ...fit(share, ["figure"], 208, 316), color: TEXT, align });
    pen.text(short, edge, HERO.y + 310, { ...fit(short, ["bold", "figure"], 25, 320), color: TEXT, align });
  }
  const below = chance ? `${chance.matches.toLocaleString("en-US")} SIMULATED MATCHES` : content.learned.join(", ").toUpperCase();
  pen.text(below, MIDDLE, HERO.y + HERO.h - 24, { ...mono(16, TEXT), align: "center" });
}

/** The possible results next to each other, each as wide as it is likely. */
function strip(pen: Pen, content: Content) {
  const { y, h } = STRIP;
  if (!content.chance) {
    pen.rect(0, y, PICTURE.w, h, "#14171c");
    const text: Ink = { face: "text", size: 19, color: SOFT };
    wrap(content.reason ?? "", text, RIGHT - LEFT, 2).forEach((line, i, all) => pen.text(line, LEFT, y + h / 2 + 7 + (i - (all.length - 1) / 2) * 24, text));
    return;
  }
  const { scores } = content.chance;
  const tones = scoreColors(scores, (color, step) => mix(color, "#ffffff", step * 0.9));
  /** The cuts lean like the plates of the teams. */
  const lean = 7;
  let x = 0;
  scores.forEach((s, i) => {
    const [from, to] = [x, x + s.share * PICTURE.w];
    x = to;
    const [a, b] = [i ? from + 2 : from - lean, i < scores.length - 1 ? to - 2 : to + lean];
    pen.fill(`M${a + lean} ${y}L${b + lean} ${y}L${b - lean} ${y + h}L${a - lean} ${y + h}Z`, tones[i]);
    const [score, share] = [s.text, `${Math.round(s.share * 100)}%`];
    const room = to - from - 30;
    const at = (size: number) => ({ one: widthOf(score, { face: "bold", size }), two: widthOf(share, { face: "text", size: size * 0.94 }), gap: size * 0.55 });
    const full = at(27);
    const size = 27 * Math.min(1, Math.max(0.68, room / (full.one + full.gap + full.two)));
    const { one, two, gap } = at(size);
    const middle = (from + to) / 2;
    const line = y + h / 2 + size * 0.355;
    if (one + gap + two <= room + 6) {
      const start = middle - (one + gap + two) / 2;
      pen.text(score, start, line, { face: "bold", size, color: INK });
      pen.text(share, start + one + gap, line, { face: "text", size: size * 0.94, color: INK });
    } else if (one <= room + 18) pen.text(score, middle, line, { face: "bold", size, color: INK, align: "center" });
  });
}

/** A map with its outline from above, cut by the card. */
function mapCard(c: CanvasRenderingContext2D, pen: Pen, m: Content["maps"]["best"][number], x: number, y: number, w: number, h: number) {
  const color = TEAM[m.who];
  const corner = 16;
  c.save();
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + w - corner, y);
  c.lineTo(x + w, y + corner);
  c.lineTo(x + w, y + h);
  c.lineTo(x, y + h);
  c.closePath();
  c.clip();
  pen.rect(x, y, w, h, "#101317");
  if (m.outline) {
    const scale = (w * 0.74) / m.outline.width;
    const spot = { x: x + w * 0.2, y: y + h / 2 - (m.outline.height * scale) / 2, scale };
    pen.fill(m.outline.path, mix("#101317", color, 0.34), spot);
    pen.stroke(m.outline.path, mix("#101317", color, 0.62), 1, spot);
    // The words stay readable.
    const shade = c.createLinearGradient(x, 0, x + w, 0);
    shade.addColorStop(0, "rgb(16 19 23 / 1)");
    shade.addColorStop(0.3, "rgb(16 19 23 / 0.82)");
    shade.addColorStop(0.62, "rgb(16 19 23 / 0.12)");
    shade.addColorStop(1, "rgb(16 19 23 / 0.62)");
    c.fillStyle = shade;
    c.fillRect(x, y, w, h);
  }
  c.restore();
  pen.rect(x, y, 5, h, color);
  const middle = y + h / 2;
  const rate: Ink = { face: "figure", size: 62, color: TEXT, align: "right" };
  const name = m.name.toUpperCase();
  pen.text(m.team.toUpperCase(), x + 26, middle - 24, { ...fit(m.team.toUpperCase(), ["bold", "figure"], 19, 260), color });
  pen.text(name, x + 25, middle + 37, { ...fit(name, ["figure"], 60, 250), color: TEXT });
  percent(pen, m.rate, x + w - 24, middle + 37, rate, 0.72);
}
