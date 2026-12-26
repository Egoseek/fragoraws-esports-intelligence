/**
 * The typefaces of the saved analysis. They are files of their own (scripts/make_sheet_fonts.py), because a PDF needs
 * them inside, and they are only loaded when somebody saves something.
 */
export const FACES = ["figure", "wide", "bold", "text", "mono"] as const;
export type Face = (typeof FACES)[number];
export type FaceFiles = Record<Face, ArrayBuffer>;

/** The name of a typeface on a canvas. */
export const familyOf = (face: Face) => `Sheet ${face}`;

let loading: Promise<FaceFiles> | undefined;

/** Loads all of them once, for the canvas and for the PDF. */
export function loadFaces(): Promise<FaceFiles> {
  loading ??= Promise.all(
    FACES.map(async (face) => {
      const answer = await fetch(`/fonts/sheet-${face}.ttf`);
      if (!answer.ok) throw new Error("A typeface could not be loaded.");
      const file = await answer.arrayBuffer();
      document.fonts.add(await new FontFace(familyOf(face), file).load());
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
