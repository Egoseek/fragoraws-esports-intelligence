import { APP } from "../../brand";
import type { Sheets } from "..";
import { contentOf, type PrepInput } from "./content";
import { prepPages } from "./paper";
import { drawPicture } from "./picture";

/** The preparation of a match: the short version as a picture, and the whole page on paper. */
export function prepSheets(input: PrepInput): Sheets {
  const content = contentOf(input);
  const pages = prepPages(content);
  return {
    title: content.title,
    subject: `${content.kind}, ${APP}, ${content.date}`,
    date: content.date,
    text: [content.title, content.teams.us.edge, content.teams.them.edge, ...content.points.map((p) => `${p.title}: ${p.say}`)].join(". ").replaceAll("..", "."),
    about: {
      picture: input.sample ? "Sample data: teams, players and results are invented." : "Team use only: the data may not be published.",
      paper: `The whole match prep on ${pages.length} pages. Its text can be selected and searched.`,
    },
    picture: (c) => drawPicture(c, content),
    pages,
  };
}
