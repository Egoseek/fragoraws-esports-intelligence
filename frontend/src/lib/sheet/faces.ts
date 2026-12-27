/**
 * The typefaces of everything that is saved. They are files of their own (scripts/make_sheet_fonts.py), because a PDF
 * needs them inside, and they are only loaded when somebody saves something.
 */
export const FACES = ["figure", "wide", "bold", "text", "mono"] as const;
export type Face = (typeof FACES)[number];
export type FaceFiles = Record<Face, ArrayBuffer>;

const nameOf = (face: Face) => `Sheet ${face}`;
/** For a canvas, and for a page that is printed. Letters that a typeface does not have come from "mono", like in the PDF. */
export const familyOf = (face: Face) => (face === "mono" ? `"${nameOf(face)}"` : `"${nameOf(face)}", "${nameOf("mono")}"`);

let loading: Promise<FaceFiles> | undefined;

/** Loads all of them once, for the canvas and for the PDF. */
export function loadFaces(): Promise<FaceFiles> {
  loading ??= Promise.all(
    FACES.map(async (face) => {
      const answer = await fetch(`/fonts/sheet-${face}.ttf`);
      if (!answer.ok) throw new Error("A typeface could not be loaded.");
      const file = await answer.arrayBuffer();
      document.fonts.add(await new FontFace(nameOf(face), file).load());
      return [face, file] as const;
    }),
  )
    .then((files) => Object.fromEntries(files) as FaceFiles)
    .catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
  return loading;
}
