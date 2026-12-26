/** A short explanation that shows on hover, on keyboard focus and on tap. src/components/kit/tips.tsx draws it. */
export const tip = (text: string) => ({ "data-tip": text }) as const;

/** For a mark without text of its own, for example a bar: the same words for the pointer, the keyboard and screen readers. */
export const markTip = (text: string) => ({ "data-tip": text, "aria-label": text, role: "img", tabIndex: 0 }) as const;
