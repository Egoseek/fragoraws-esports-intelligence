import type { Analysis } from "../analysis/data";
import type { Content } from "./content";
import type { FaceFiles } from "./faces";
import { createPdf } from "./pdf";
import { canvasPen } from "./pen";
import { drawPaper, PAPER } from "./paper";
import { drawPicture, PICTURE } from "./picture";

export { contentOf, type Content } from "./content";
export { loadFaces, type FaceFiles } from "./faces";

/** The two ways to save an analysis. Both are made in the browser: nothing leaves this computer. */
export type SheetKind = "picture" | "paper";
export const SHEETS = { picture: PICTURE, paper: PAPER } as const;

/** Draws a sheet on a canvas, `width` pixels wide. */
export function drawSheet(canvas: HTMLCanvasElement, kind: SheetKind, width: number, a: Analysis, content: Content) {
  const { w, h } = SHEETS[kind];
  canvas.width = Math.round(width);
  canvas.height = Math.round((width * h) / w);
  const c = canvas.getContext("2d")!;
  c.setTransform(width / w, 0, 0, width / w, 0, 0);
  if (kind === "picture") drawPicture(c, a, content);
  else {
    const pen = canvasPen(c);
    pen.rect(0, 0, w, h, "#ffffff");
    drawPaper(pen, content);
  }
}

/** The picture is saved with twice as many pixels as it has units, so that it is sharp on every screen. */
export async function pictureFile(a: Analysis, content: Content): Promise<Blob> {
  const canvas = document.createElement("canvas");
  drawSheet(canvas, "picture", PICTURE.w * 2, a, content);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("The picture could not be made.");
  return blob;
}

export function paperFile(content: Content, files: FaceFiles): Promise<Blob> {
  const pdf = createPdf(files, PAPER.w, PAPER.h);
  drawPaper(pdf, content);
  return pdf.finish({ title: `${content.names.us} vs ${content.names.them}: AI match analysis`, subject: `VALORANT team comparison, ${content.date}` });
}

/** "Cloud9 vs NRG, 26 Dec 2026.pdf", without the signs that a file name cannot have. */
export const fileName = (content: Content, end: "png" | "pdf") => `${content.names.us} vs ${content.names.them}, ${content.date}`.replace(/[\\/:*?"<>|]/g, "") + `.${end}`;

export function saveFile(file: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
