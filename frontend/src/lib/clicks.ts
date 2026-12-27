/**
 * The second click of a double click. The first one may have been on a list of teams that lay above a button, and the
 * list is gone after it. So the second one must not start anything. The keyboard counts nothing: it sends 0.
 */
export const isSecondClick = (e: { detail: number }) => e.detail > 1;
