/**
 * The element with this id on the page that the reader sees. Next.js keeps the last pages hidden in the document, so
 * that "back" shows them as they were, and those can have the same ids.
 */
export const onPage = (id: string) => [...document.querySelectorAll<HTMLElement>(`[id="${CSS.escape(id)}"]`)].find((element) => element.checkVisibility());
