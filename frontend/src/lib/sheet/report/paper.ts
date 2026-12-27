import { ofText, type Finding } from "../../report";
import { board, cut, doubt, FACTS, HALF, heading, kindOf, LEFT, linesOf, opening, pagesOf, pairs, RIGHT, small, stack, words, type Block, type Words } from "../pages";
import { INK, PAGE, percent, sign } from "../parts";
import { fit, widthOf, type Ink, type Pen } from "../pen";
import { isDoubtful, type Content } from "./content";

const { text: TEXT, soft: SOFT, faint: FAINT, line: LINE, track: TRACK } = PAGE;
const WARN = "#ffc83d";

/** The whole report on as many pages as it needs. */
export const reportPages = (content: Content) =>
  pagesOf(
    [
      board(content.left, content.right),
      opening(content.title, [content.date, content.filters && `Filters: ${content.filters}`].filter(Boolean).join("   ·   "), { text: content.writer, solid: content.ai }),
      ...summary(content),
      ...content.sections.flatMap((s) => [heading(s.heading, s.count), ...s.findings.flatMap((f) => finding(content, f))]),
      ...(content.review.length ? [heading("Suggested review areas", "What to watch on video, and why."), ...pairs(content.review, area, 8)] : []),
      ...(content.gaps.length ? [heading("Data gaps and limits", "What this report cannot answer, or only from a small sample."), ...pairs(content.gaps, (g) => words(g, small, HALF, 12.2), 6.5)] : []),
      origin(content),
    ],
    content,
  );

/** What the report says in short, and what the figure check found. */
function summary(content: Content): Block[] {
  const asked = content.question ? words(`Asked: ${content.question}`, { face: "text", size: 10, color: SOFT }, HALF - 11, 14.2, 14) : undefined;
  const lines = linesOf(content.summary, { face: "text", size: 11, color: TEXT }, content.check ? HALF : RIGHT - LEFT - 60, 16.4);
  const from = asked ? asked.h + 11 : 0;
  const check = content.check && figureCheck(content.check);
  // The lines next to the check stay with it. The others can go on to the next page, one by one.
  const beside = Math.max(3, Math.ceil(((check?.h ?? 0) - from) / 16.4));
  const first = stack(lines.slice(0, beside));
  const text: Block = {
    gap: 20,
    h: Math.max(from + first.h, check?.h ?? 0),
    draw: (pen, y) => {
      if (asked) {
        pen.rect(LEFT, y + 1, 1.4, asked.h - 2, TEXT);
        asked.draw(pen, LEFT + 11, y);
      }
      first.draw(pen, LEFT, y + from);
      check?.draw(pen, FACTS, y);
    },
  };
  return [text, ...lines.slice(beside).map((l): Block => ({ h: l.h, draw: (pen, y) => l.draw(pen, LEFT, y) }))];
}

/** A square with an exclamation mark: look at this. */
function caution(pen: Pen, x: number, y: number, size: number) {
  pen.rect(x, y, size, size, WARN);
  sign(pen, "caution", x + size * 0.1, y + size * 0.1, size * 0.8, INK, 0.13);
}

function figureCheck({ counts, warnings, sum }: NonNullable<Content["check"]>): Words {
  const room = (HALF - 16) / 2;
  const label = (c: (typeof counts)[number]) => words("note" in c ? c.note : c.label, { ...small, color: "note" in c ? SOFT : TEXT }, room, 11.6);
  const meters = 23 + 33 + 9 + Math.max(...counts.map((c) => label(c).h));
  const notes = warnings.map((w) => ({ text: words(w.text, { face: "bold", size: 8.8, color: TEXT }, HALF - 18, 12.2), lines: (w.lines ?? []).map((l) => words(l, small, HALF - 18, 12.2)) }));
  const high = (note: (typeof notes)[number]) => note.text.h + note.lines.reduce((all, l) => all + l.h + 1, 0) + 8;
  const end = words(sum, small, HALF, 12.2);
  return {
    h: meters + 10 + notes.reduce((all, note) => all + high(note), 0) + end.h,
    draw: (pen, x, y) => {
      pen.text("Figure check", x, y + 10.6, { face: "bold", size: 11, color: TEXT });
      counts.forEach((c, i) => {
        const left = x + i * (room + 16);
        if ("note" in c) return label(c).draw(pen, left, y + 26);
        const [found, of] = [ofText(c).split(" ")[0], ` ${ofText(c).split(" ").slice(1).join(" ")}`];
        const figure: Ink = { face: "figure", size: 31, color: TEXT };
        pen.text(found, left, y + 46, figure);
        pen.text(of, left + widthOf(found, figure) + 1, y + 46, { face: "figure", size: 15, color: SOFT });
        pen.rect(left, y + 53, room, 4.6, TRACK);
        pen.rect(left, y + 53, room * (c.found / c.of), 4.6, TEXT);
        label(c).draw(pen, left, y + 63);
      });
      let line = y + meters + 10;
      for (const note of notes) {
        caution(pen, x, line, 12);
        note.text.draw(pen, x + 18, line);
        let next = line + note.text.h + 1;
        for (const l of note.lines) {
          l.draw(pen, x + 18, next);
          next += l.h + 1;
        }
        line += high(note);
      }
      end.draw(pen, x, line);
    },
  };
}

/** Only a finding that is higher than this goes on to the next page. */
const HIGHEST = 600;

/** The claim on the left, its evidence on the right. */
function finding(content: Content, f: Finding): Block[] {
  const open = f.kind === "hypothesis";
  const figure: Ink = { face: "figure", size: 14, color: TEXT };
  const widest = Math.max(0, ...f.evidence.map((e) => widthOf(e.value, figure)));
  const column = Math.min(HALF * 0.42, Math.max(46, widest + 10));
  const facts = f.evidence.map((e): Words => {
    const from = { face: "text", size: 8.2, color: SOFT, align: "right" } as const;
    const sample = words(e.sample, from, HALF * 0.38, 11);
    const beside = Math.min(HALF * 0.38, widthOf(e.sample, from)) + 10;
    const doubtful = isDoubtful(content, e);
    const label = words(e.label, { face: "text", size: 9.2, color: TEXT }, HALF - column - beside - (doubtful ? 14 : 0), 12);
    return {
      h: Math.max(label.h, sample.h) + 8,
      draw: (pen, x, y) => {
        percent(pen, e.value, x, y + 13.4, { ...figure, ...fit(e.value, ["figure"], 14, column - 6) }, 0.72);
        if (doubtful) caution(pen, x + column, y + 5, 10);
        label.draw(pen, x + column + (doubtful ? 14 : 0), y + 4);
        sample.draw(pen, RIGHT, y + 4.4);
      },
    };
  });
  const texts = cut(linesOf(f.text, { face: "text", size: 9.7, color: TEXT }, HALF - (open ? 9 : 0), 13.6), HIGHEST).map((lines) => stack(lines));
  const proofs = cut(facts, HIGHEST).map((list) => stack(list, (pen, x, y) => pen.rect(x, y, HALF, 0.5, LINE)));
  return Array.from({ length: Math.max(texts.length, proofs.length) }, (_, part): Block => {
    const [text, proof]: (Words | undefined)[] = [texts[part], proofs[part]];
    const high = 16 + (text?.h ?? 0);
    return {
      h: 9 + Math.max(high, (proof?.h ?? 0) - 4) + 10,
      draw: (pen, y, first) => {
        if (!first) pen.rect(LEFT, y, RIGHT - LEFT, 0.6, LINE);
        const top = y + 9;
        kindOf(pen, f.kind, LEFT, top, part ? ", continued" : "");
        if (open) doubt(pen, LEFT, top + 17, top + high - 1);
        text?.draw(pen, LEFT + (open ? 9 : 0), top + 16);
        proof?.draw(pen, FACTS, top - 4);
      },
    };
  });
}

/** What to watch on video, and why. */
function area(r: Content["review"][number], i: number): Words {
  const focus = words(r.focus, { face: "bold", size: 9.6, color: TEXT }, HALF - 22, 12.8);
  const why = words(r.why, small, HALF - 22, 12.2);
  return {
    h: focus.h + 2 + why.h,
    draw: (pen, x, y) => {
      pen.text(String(i + 1), x, y + 13.2, { face: "figure", size: 18, color: TEXT });
      focus.draw(pen, x + 22, y);
      why.draw(pen, x + 22, y + focus.h + 2);
    },
  };
}

function origin(content: Content): Block {
  const lines = stack(content.origin.map((o) => words(o, { face: "text", size: 8, color: FAINT }, RIGHT - LEFT - 60, 11.4)));
  return { gap: 16, h: lines.h, draw: (pen, y) => lines.draw(pen, LEFT, y) };
}
