import { useLayoutEffect } from "react";

/**
 * Writes a word about the shown page into <html>, for the styles of what stands outside of it: the menu bar, the
 * season. The last pages stay hidden in the document, so the styles cannot simply look for a page. They could look for
 * one that is not hidden, but then the browser would go through the whole document for every picture of an animation.
 *
 * - page: "analysis", or "page" for all others. Until it is there, the page has only come from the server.
 * - tone: who stands on the right half of the board
 * - door: "open" with a link at the upper end of the seam
 */
export function useOnRoot(key: "page" | "tone" | "door", word: string | undefined) {
  useLayoutEffect(() => {
    if (!word) return;
    const { dataset } = document.documentElement;
    dataset[key] = word;
    return () => void (dataset[key] = "");
  }, [key, word]);
}
