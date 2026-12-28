# Corrections after the review of the match plan

Your version passed all tests with the database, and in a comparison of 138 match-ups every number and name was right.
The review found three places where the text does not follow the template of the task. Please correct them in
`backend/app/services/prep_export.py`. The rules of the task still apply (no commit, no database, no `.env`).

## Mistakes

1. **Team names in the maps table.** The last column says "us stronger" and "them stronger". The template says
   `<us> stronger` and `<them> stronger`: the name of the team belongs there, escaped like the other cells.
2. **Sub-points.** Under "Where the habits meet", the two sides and the hypothesis belong to their matchup. The template
   indents them by two spaces (`  - Alpha: ...`). Now they stand on the same level as the titles.
3. **Empty lines.** The template has an empty line after each heading, after the list, and between "No clear edge" and
   "Too few rounds to judge". Without them, a Markdown viewer adds these two lines to the last point of the list.

## Simplify

4. Read the fields of the plan directly (`us["name"]`, `TAG_LABELS[tag]`), not with `.get(...)` and a default.
   `match_prep()` always delivers all of them. If a field gets a new name later, a test should fail. Now the plan would tell
   a coach "no rounds" instead. Keep the special cases for values that can be missing, as the task lists them.

## Tests

5. Add one test to `backend/tests/test_prep_export.py` that compares the whole text of a small invented plan with the
   expected text, written out line by line in the test. It must contain a matchup that helps one team, a clash, one "even", one
   "unknown", a map for each of the four values of `edge`, and two players. This test would have found mistakes 1 to 3.

## Small things

6. `backend/tests/test_prep_export.py` has no line end after its last line.
7. In `frontend/src/components/domain/prep-sections.tsx`, the import of `@/lib/scope` belongs before `@/lib/teams`.
8. Add a short section "Corrections after the review" with these points at the end of your plan in `.junie/plans/`.

You do not need to show me a new plan. Then run `pytest`, `ruff check .`, `npm run typecheck`, `npm run lint` and `npm test`
again, and report the real results.
