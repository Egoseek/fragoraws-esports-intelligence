import type { Analysis } from "../../analysis/data";
import type { Outline } from "../../outlines";
import type { Sheets } from "..";
import { contentOf } from "./content";
import { drawPaper } from "./paper";
import { drawPicture } from "./picture";

/** The result of the AI match analysis. `sample`: the matches in the database are invented. */
export function analysisSheets(a: Analysis, outlines: Map<string, Outline>, data: string, sample: boolean): Sheets {
  const content = contentOf(a, outlines, data, sample);
  const { names, date, verdict, summary } = content;
  return {
    title: `${names.us} vs ${names.them}: AI match analysis`,
    subject: `VALORANT team comparison, ${date}`,
    date,
    text: `${names.us} against ${names.them}. ${verdict}. ${summary}`,
    about: {
      picture: sample ? "Sample data: teams, players and results are invented." : "Team use only: the data may not be published.",
      paper: "One page. Its text can be selected and searched.",
    },
    picture: (c) => drawPicture(c, a, content),
    pages: [(pen) => drawPaper(pen, content)],
  };
}
