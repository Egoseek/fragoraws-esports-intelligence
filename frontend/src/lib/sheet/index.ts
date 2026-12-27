import type { FaceFiles } from "./faces";
import { PAPER, PICTURE } from "./parts";
import { createPdf } from "./pdf";
import { canvasPen, svgPen, type Pen } from "./pen";

export { loadFaces, type FaceFiles } from "./faces";

/**
 * Something that can be saved: as one picture, and as pages of paper. Both are drawn in this browser, in the units of
 * their size (parts.ts): nothing is sent anywhere. The typefaces have to be there first (`loadFaces`).
 */
export type Sheets = {
  /** For the names of the files and the properties of the PDF. */
  title: string;
  subject: string;
  date: string;
  /** The most important words on the sheets, for those who cannot see them. */
  text: string;
  /** What to know before saving, in one sentence for each way. */
  about: { picture: string; paper: string };
  picture: (c: CanvasRenderingContext2D) => void;
  pages: ((pen: Pen) => void)[];
};

function draw(canvas: HTMLCanvasElement, width: number, { w, h }: { w: number; h: number }, paint: (c: CanvasRenderingContext2D) => void) {
  canvas.width = Math.round(width);
  canvas.height = Math.round((width * h) / w);
  const c = canvas.getContext("2d")!;
  c.setTransform(width / w, 0, 0, width / w, 0, 0);
  paint(c);
}

/** Draws the picture on a canvas, `width` pixels wide. */
export const showPicture = (canvas: HTMLCanvasElement, width: number, sheets: Sheets) => draw(canvas, width, PICTURE, sheets.picture);

/** Draws one page on a canvas, `width` pixels wide. */
export const showPage = (canvas: HTMLCanvasElement, width: number, sheets: Sheets, page: number) =>
  draw(canvas, width, PAPER, (c) => {
    const pen = canvasPen(c);
    pen.rect(0, 0, PAPER.w, PAPER.h, "#ffffff");
    sheets.pages[page](pen);
  });

/** The picture has twice as many pixels as it has units, so that it is sharp on every screen. */
export async function pictureFile(sheets: Sheets): Promise<Blob> {
  const canvas = document.createElement("canvas");
  showPicture(canvas, PICTURE.w * 2, sheets);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("The picture could not be made.");
  return blob;
}

export function paperFile(sheets: Sheets, files: FaceFiles): Promise<Blob> {
  const pdf = createPdf(files, PAPER.w, PAPER.h);
  for (const page of sheets.pages) {
    pdf.next();
    page(pdf);
  }
  return pdf.finish(sheets);
}

/** "Cloud9 vs NRG, Dec 26, 2026", without the signs that a file name cannot have. */
const nameOf = ({ title, date }: Sheets) => `${title.slice(0, 100).replace(/[\s.,;]+$/, "")}, ${date}`.replace(/[\\/:*?"<>|]/g, "");
export const fileName = (sheets: Sheets, end: "png" | "pdf") => `${nameOf(sheets)}.${end}`;

export function saveFile(file: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/**
 * Opens the print window of the browser with the same pages as in the PDF. They are put into the document for the
 * printer only (print.css), and are gone again when the window is closed.
 */
export function printPages(sheets: Sheets) {
  const pages = document.createElement("div");
  pages.className = "print-sheets";
  const size = document.createElement("style");
  size.textContent = "@page { size: A4 portrait; margin: 0 }";
  pages.append(size);
  for (const page of sheets.pages) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", `0 0 ${PAPER.w} ${PAPER.h}`);
    page(svgPen(svg));
    pages.append(svg);
  }
  document.body.append(pages);
  // A browser can also print into a file, and calls that file like the page.
  const { title } = document;
  document.title = nameOf(sheets);
  window.addEventListener(
    "afterprint",
    () => {
      pages.remove();
      document.title = title;
    },
    { once: true },
  );
  window.print();
}
