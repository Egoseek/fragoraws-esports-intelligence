/**
 * The website of the public demo (see backend/app/demo.py): fictional matches, an AI only with an access code, and nothing
 * can be saved or deleted. The build sets it, so the first page that arrives already says what it is.
 */
export const PUBLIC_DEMO = process.env.NEXT_PUBLIC_DEMO === "1";
