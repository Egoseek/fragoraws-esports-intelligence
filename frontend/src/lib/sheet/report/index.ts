import { APP } from "../../brand";
import type { Sheets } from "..";
import { contentOf, type ReportInput } from "./content";
import { reportPages } from "./paper";
import { drawPicture } from "./picture";


/** A scouting report: the whole of it on paper, and its most important part as a picture. */
export function reportSheets(input: ReportInput): Sheets {
  const content = contentOf(input);
  const pages = reportPages(content);
  return {
    title: content.title,
    subject: `${content.kind}, ${APP}, ${content.date}`,
    date: content.date,
    text: `${content.title}. ${content.summary}`,
    about: {
      picture: input.sample ? "Sample data: teams, players and results are invented." : "Team use only: the data may not be published.",
      paper: `The whole report on ${pages.length === 1 ? "one page" : `${pages.length} pages`}. Its text can be selected and searched.`,
    },
    picture: (c) => drawPicture(c, content),
    pages,
  };
}
