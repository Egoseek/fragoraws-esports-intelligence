---
sessionId: session-261228-193207-1bjv
---

# Requirements

### Overview & Goals
A coach can download the Match Prep plan as a Markdown file and paste it into a chat or a document. The file holds the same numbers and follows the same rules as the page. The change is one API route, one button, tests, two lines of documentation and one rule in the data guard.

Nothing is edited before this plan is approved. The plan file stays in `.junie/plans/` as the record of the task. It holds no match data and nothing private: every example uses the invented teams "Alpha" and "Beta".

### Scope
**In scope**
- `backend/app/services/prep_export.py` (new): `plan_markdown(plan, filters, sample=False)`.
- `backend/app/routes/analytics.py`: `GET /prep/markdown?us=&them=` next to `GET /prep`.
- `scripts/check_no_data.py`: block exported match plans by their last line.
- `frontend/src/components/domain/prep-sections.tsx`: the action "Markdown" in `ShortVersion`.
- `frontend/openapi.json` and `frontend/src/lib/api-types.ts`: only through `npm run gen:api`.
- Tests: `backend/tests/test_prep_export.py` (new), additions to `test_data_guard.py` and `test_api.py`.
- Docs: one sentence in `docs/METHODOLOGY.md` section 8, one table row in `docs/ARCHITECTURE.md` section 5.

**Out of scope**
- `backend/app/assistant/` (only imported from), `docs/JETBRAINS.md`, `docs/DEMO_SCRIPT.md`, `docs/SUBMISSION.md`.
- Database schema, migrations, pipeline, dependencies, servers, any database connection, `.env`, `.local/`, `.idea/`, the data folder.
- Commit, push, upload.
- The layout of the action row, and the file list in `docs/ARCHITECTURE.md` section 2 (the task allows two documentation lines).

### Functional Requirements
1. **Route.** `GET /api/v1/prep/markdown?us=&them=` takes the same filters as `/prep`. It answers `text/markdown; charset=utf-8` with `Content-Disposition: attachment` and a file name such as `match-plan-alpha-vs-beta.md` (only a-z, 0-9 and hyphens; a name with none of them becomes `team`). The same team twice gives 422, an unknown team 404, exactly as `/prep`.
2. **Text.** Parts in this order, an empty part is left out: title, record of both teams, filters, "Where the habits meet", "Maps", "Players of <them>", last line with the origin.
3. **Where the habits meet.** Only matchups with `lean` "us", "them" or "clash", in the given order, each with both sides and its hypothesis. Titles with `lean` "even" go into the line "No clear edge: ...", titles with "unknown" into "Too few rounds to judge: ...". An empty line is left out.
4. **Maps.** Only maps with `in_rotation`. A team without the map reads "not played". The last column comes from `edge`.
5. **Players.** The line-up of the opponent with rounds, ADR, K/D and the labels from `tags`.
6. **Numbers.** Percentages with one decimal and no sign, ADR one decimal, K/D two decimals, dates as `2025-08-31`, map names with a capital letter.
7. **Missing values.** The text never contains "None" or "nan": "no rounds", "no maps in this selection", and a missing average, ADR or K/D is left out together with its brackets or comma.
8. **Escaping.** `*`, `_` and the backtick in names everywhere, `|` additionally inside the table.
9. **Button.** "Markdown" with the icon `Download`, right after "Save or print". It downloads the plan for the same two teams and the current filters, also in the public demo.
10. **Guard.** A line that begins with `_Match plan from Fragora WS.` at the very start and ends with one of the two filled-in origins blocks the file, with its own reason. A document that only describes the line passes.

### Non-Functional Requirements
- `plan_markdown` is pure: no database access, and it never changes `plan`.
- No new dependency. No `@cached` on the new route: the plan comes from the cache of `get_prep`.

# Technical Design

### Current Implementation
- `backend/app/routes/analytics.py`: `get_prep` is wrapped in `@cached` (`app/cache.py`). The key is the handler name, the data version and the keyword arguments without `db`. A direct call `get_prep(db=db, scope=scope, us=us, them=them)` therefore shares its cache entry with a request to `/prep`, and it raises the same 422 and 404 from `prep.match_prep`.
- The cached value is the raw dict of `match_prep`, not JSON: `last_played` is a `datetime`, and ratios built from SQL sums can be `Decimal`.
- `backend/app/routes/assistant.py`, `get_report_markdown`: the pattern for a Markdown download (`PlainTextResponse`, `media_type="text/markdown; charset=utf-8"`, slug with `re.sub(r"[^a-z0-9]+", "-", ...)`).
- `backend/app/assistant/tools.py` imports `app.routes.analytics` at the top. `tests/test_rules.py` imports `app.assistant.tools` first, so a top-level import of `describe_scope` in `analytics.py` would run in a circle.
- `scripts/check_no_data.py`: standard library only, reads files with a suffix in `TEXT_SNIFF_EXT` line by line and applies `EXPORTED_REPORT.search(line)`.
- `frontend/src/components/domain/prep-sections.tsx`: `ShortVersion` fills `actions` of `Points` (`kit/points.tsx` wraps them in a `no-print` row). `Action` renders a `ScopedLink` (`next/link`), `ACTION` and `ActionWords` carry the look.

### Key Decisions
- **`describe_scope` is imported inside the route function**, with the same comment as `status` in `services/meta.py`. `meta` is already imported at the top of `analytics.py`, so `meta.holds_sample_data(db)` needs no late import.
- **`prep_export.py` imports nothing from the assistant.** A one-line helper writes map names with a capital letter (the same rule as `mapName` in `frontend/src/lib/format.ts`). This keeps the module free of the import circle.
- **Titles and reads are escaped as whole strings.** They arrive with the team names already filled in, and the fixed texts in `prep.py` (`TITLES`, `READS`, `CLASH_READS`) hold none of the three characters, so this equals escaping the names inside them.
- **`filters` is escaped for `*`, `_` and the backtick as well**, because an event name can hold them and the line is written in italics. "all circuits, valid games only" stays unchanged.
- **The file name is built in the route**, as in `assistant.py`: `re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "team"` for each team.
- **The link gets the attribute `download`.** It says what the link does, and `@next/next/no-html-link-for-pages` skips such anchors. The server's `Content-Disposition` does the work when the API is on another origin.
- **The guard keeps its own copy of the two origin sentences** (it must stay standard library only). The new test in `test_data_guard.py` exports a plan with `plan_markdown` and so keeps the two in step.

### Proposed Changes
- **`backend/app/services/prep_export.py`** (new): module constants for the labels of `tags`, the texts of `edge` and the two origins; small private helpers (escape, table cell, percentage, day, map name); `plan_markdown` builds a list of lines and returns `"\n".join(lines).rstrip() + "\n"`, as `to_markdown` does.
  - Numbers go through `float()`; a value that is `None` or not finite counts as missing. Dates use `str(value)[:10]`, which fits a `datetime` and an ISO string.
  - The heading "Where the habits meet" appears when the list or one of the two lines below it has content.
  - A map side that exists but has no rounds reads "<won>-<lost> maps, no rounds" (en dash in the real text).
- **`backend/app/routes/analytics.py`**: `import re`, `PlainTextResponse`, `prep_export` in the service imports, and the handler `get_prep_markdown` directly below `get_prep` with `tags=["preparation"]` and `response_class=PlainTextResponse`.
- **`scripts/check_no_data.py`**: a second pattern and a second test inside the existing loop over lines; the docstring and the comment name match plans.
- **`frontend/src/components/domain/prep-sections.tsx`**: `Download` in the lucide import, `API_BASE` and `qs` from `@/lib/api`, `useScope` from `@/lib/scope`; in `ShortVersion` one plain `<a>` between the `SaveDialog` and "All numbers". No change to `Points`, `ACTION` or the layout.
- **Docs**: the sentence at the end of `docs/METHODOLOGY.md` section 8, the row below `GET /prep?us=&them=` in `docs/ARCHITECTURE.md` section 5.

### Data Models / Contracts
The pure function in `backend/app/services/prep_export.py`:
```python
def plan_markdown(plan: dict, filters: str, sample: bool = False) -> str: ...
```
The handler in `backend/app/routes/analytics.py`. The import of `describe_scope` stands inside the function because the assistant imports the routes. The handler ends with a `PlainTextResponse` that carries the attachment header:
```python
@router.get("/prep/markdown", response_class=PlainTextResponse, tags=["preparation"])
def get_prep_markdown(db: DB, scope: ScopeDep, us: Id, them: Id):
    from app.assistant.tools import describe_scope

    plan = get_prep(db=db, scope=scope, us=us, them=them)
    text = prep_export.plan_markdown(plan, describe_scope(scope), sample=meta.holds_sample_data(db))
```
The rule in `scripts/check_no_data.py`. It uses `match()`, so the pattern counts only at the very start of a line:
```python
EXPORTED_PLAN = re.compile(r"_Match plan from Fragora WS\..*(Made from licensed GRID data: do not publish\.|"
                           r"Fictional sample: all teams, players and results are invented\.)_\s*$")
    if EXPORTED_PLAN.match(line):
        return "FAIL", "match plan exported from the app (derived from the data)"
```
The link inside `ShortVersion` in `prep-sections.tsx`:
```tsx
const { params } = useScope();
<a href={`${API_BASE}/prep/markdown${qs({ ...params, us: d.us.team_id, them: d.them.team_id })}`} download className={ACTION}>
  <ActionWords icon={Download}>Markdown</ActionWords>
</a>
```
Fields read from the plan:

| Part | Fields |
|---|---|
| Title, record | `us`/`them`: `name`, `maps`, `maps_won`, `last_played` |
| Habits | `matchups[]`: `title`, `lean`, `read`, `us`/`them`: `rate`, `n`, `league`, `verdict` (for "both above/below average") |
| Maps | `maps[]`: `map`, `in_rotation`, `edge`, `us`/`them`: `maps`, `maps_won`, `round_win_rate`, `rounds_played` |
| Players | `them.lineup[]`: `name`, `rounds`, `adr`, `kd`, `tags` |

### File Structure
```
backend/app/services/prep_export.py        new
backend/app/routes/analytics.py            modified
backend/tests/test_prep_export.py          new
backend/tests/test_data_guard.py           modified
backend/tests/test_api.py                  modified
scripts/check_no_data.py                   modified
frontend/src/components/domain/prep-sections.tsx   modified
frontend/openapi.json, frontend/src/lib/api-types.ts   regenerated by npm run gen:api
docs/METHODOLOGY.md, docs/ARCHITECTURE.md  one line each
.junie/plans/prep-markdown-export.md       this plan
```

### Architecture Diagram
```mermaid
graph LR
  A[Markdown link in ShortVersion] -->|GET /prep/markdown| B[get_prep_markdown]
  B --> C[get_prep cached]
  C --> D[prep.match_prep]
  B --> E[describe_scope]
  B --> F[meta.holds_sample_data]
  B --> G[plan_markdown]
  G --> H[Markdown attachment]
```
The link calls the new route. The route takes the plan from the cached handler of `/prep`, the filter text from `describe_scope` and the sample flag from `meta`, and hands all three to the pure function.

### Risks
- **"None" and "nan" in the API test.** The check is written as the task says: neither string appears anywhere in the answer. A team or player whose name holds these letters would fail it without a fault in the code. The names of `pipeline sample` hold neither. If it fails on the real database, the result is reported and the check is not loosened.
- **Case 3 cannot come from `match_prep`.** A side with fewer than 20 rounds makes the matchup "unknown" (`compare_to_baseline`), so it is never listed with its sides. The function still handles it as the task says, and the test builds such a plan by hand.
- **Team names in the first line.** The API test compares the names from `GET /prep` with the first line after the Markdown escapes are removed, so a name with `_` does not fail it.
- **The route cannot be called here.** Without a database the tests of `test_api.py` are skipped. `npm run gen:api` and the test collection still import the app, so an import circle would show.
- **Guard and this plan.** The plan and the docs name the last line only with `<origin>` or in the middle of a line, so the new rule lets them pass.
- **Search results.** Before `.aiignore` was read, a text search over the repository returned a few matching lines from `README.md` and `docs/SUBMISSION.md`. Nothing from them is used.

# Testing

### Validation Approach
All commands run in PowerShell from the repository root, without `pip install` or `npm install`, without a server and without a database:
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m ruff check .
cd ..\frontend
npm run gen:api
npm run typecheck
npm run lint
npm test
cd ..
git status --short
```
Tests that need the database are skipped here. Every test in `test_prep_export.py` and `test_data_guard.py` must run and pass. A failing test is fixed in the code: no expected result is changed, no test skipped, no check loosened. If an expected result looks wrong, work stops and the reason is reported.

### Test Changes
**`backend/tests/test_prep_export.py`** (new, no database): one invented plan with the teams "Alpha" and "Beta" and invented players, built by a helper so that single cases can change one value.

| No. | Case | Expected |
|---|---|---|
| 1 | one matchup helps us, one clash, seven even, one unknown | two bullets with "Hypothesis:", seven titles after "No clear edge:", one after "Too few rounds to judge:" |
| 2 | rate 0.5432 with n = 497 | "54.3% of 497 rounds" |
| 3 | a side with n = 0 and rate None | "no rounds", nowhere "None" |
| 4 | a map out of rotation | it does not appear |
| 5 | a map only one team played | "not played" and "too few maps" |
| 6 | a player with two labels, one without | both labels in brackets, no empty brackets |
| 7 | a team called "A\|B_c" | four columns in every table row (five unescaped pipes) |
| 8 | any plan | the last line starts with "_Match plan from Fragora WS" and says "licensed GRID data" |
| 9 | the same plan with `sample=True` | the last line says "Fictional sample", nowhere "GRID" |
| 10 | `filters` "all circuits, valid games only" | the line "_Filters: all circuits, valid games only._" |
| 11 | a team without maps, a player without rounds | "no maps in this selection" and "no rounds", nowhere "None" |

**`backend/tests/test_data_guard.py`**
- A plan exported with `plan_markdown` from the invented plan is blocked, once with and once without `sample`, and the reason names the match plan.
- A Markdown document that describes the last line passes: the line with `<origin>`, the two origins in the middle of a sentence, and the full line quoted inside a list item.

**`backend/tests/test_api.py`** (with `client` and `teams`, next to `test_prep_rejects_bad_teams`)
- 200, content type `text/markdown; charset=utf-8`, `attachment` with the file name built from the two team names.
- Both team names in the first line; "None" and "nan" nowhere in the text.
- The same team twice gives 422, an unknown team 404.

### Edge Cases
- `last_played` as `datetime` and as ISO string give the same date.
- A missing circuit average drops its brackets; a missing ADR or K/D drops its part of the player line.
- No listed matchup, no map in rotation or an empty line-up: the part is left out and the text still ends with the origin line.
- `plan` is the same object before and after the call.
- Frontend: `npm run typecheck` and `npm run lint` cover the new link; no frontend test is added, as the task asks for backend tests only.

# Delivery Steps

### ✓ Step 1: Write plan_markdown and its unit tests
`backend/app/services/prep_export.py` turns the dict of `match_prep()` into the Markdown text, and all eleven cases pass without a database.

- Create `backend/app/services/prep_export.py` with the module docstring, the constants (labels of `tags`, texts of `edge`, the two origins) and the one public function `plan_markdown(plan: dict, filters: str, sample: bool = False) -> str`.
- Add small private helpers: escape `*`, `_` and the backtick; escape `|` for table cells; percentage with one decimal through `float()`; day through `str(value)[:10]`; map name with a capital letter.
- Build the parts in order and leave out an empty one: title, record of both teams, filters, "Where the habits meet" with the two lines below it, "Maps" (only `in_rotation`), "Players of <them>", last line with the origin.
- Cover missing values: "no rounds", "no maps in this selection", "not played", no brackets without an average or without labels, no ADR or K/D when it is missing. Treat a value that is not finite as missing.
- Never change `plan`: it is the object that the cache of `/prep` holds.
- Create `backend/tests/test_prep_export.py` in the style of `tests/test_rules.py`: one invented plan ("Alpha", "Beta", invented players) and the eleven cases of the Testing tab.
- Run `.\.venv\Scripts\python.exe -m pytest tests\test_prep_export.py` and `-m ruff check .` in `backend`.

### ✓ Step 2: Add GET /prep/markdown and its API test
The API serves the plan as a Markdown attachment with the filters and errors of `/prep`.

- In `backend/app/routes/analytics.py` add `import re`, `PlainTextResponse` and `prep_export` to the imports.
- Add `get_prep_markdown(db: DB, scope: ScopeDep, us: Id, them: Id)` directly below `get_prep`, with `tags=["preparation"]`, `response_class=PlainTextResponse` and without `@cached`.
- Take the plan from `get_prep(db=db, scope=scope, us=us, them=them)`, the filter text from `describe_scope(scope)` (imported inside the function, with the comment used in `services/meta.py`) and the flag from `meta.holds_sample_data(db)`.
- Return `text/markdown; charset=utf-8` with `Content-Disposition: attachment; filename="match-plan-<us>-vs-<them>.md"`; each slug keeps a-z, 0-9 and hyphens and falls back to `team`.
- Add one test to `backend/tests/test_api.py` next to `test_prep_rejects_bad_teams`: 200, content type, file name, both team names in the first line, no "None" and no "nan", 422 for the same team twice, 404 for an unknown team.
- Run `pytest`: the new API test is skipped without a database, and the collection proves that the imports do not run in a circle.

### ✓ Step 3: Block exported match plans in the data guard
`scripts/check_no_data.py` refuses a file that holds the filled-in last line of a match plan, and lets a description of that line pass.

- Add the pattern `EXPORTED_PLAN` with the two filled-in origins and test it with `match()` in the existing loop over lines, so it counts only at the very start of a line.
- Return its own reason: "match plan exported from the app (derived from the data)".
- Name match plans in the docstring of the script and in the comment above the pattern.
- In `backend/tests/test_data_guard.py` add a test that writes a plan made with `plan_markdown` from the invented plan, with and without `sample`, and expects "FAIL" with the new reason.
- Extend the passing case with a document that only describes the line: `<origin>` in place of the origin, the origins in the middle of a sentence, and the full line quoted inside a list item.
- Run `pytest tests\test_data_guard.py` and check that every test in it runs and passes.

### ✓ Step 4: Add the Markdown action to Match Prep
The row of actions in "The short version" has a fourth entry "Markdown" that downloads the plan for the two teams and the current filters.

- Read `frontend/AGENTS.md` and the guides it points to before the edit: `node_modules/next/dist/docs/app/api-reference/components/link.md` and `messages/no-html-link-for-pages.md`.
- Run `npm run gen:api` in `frontend`; `openapi.json` and `src/lib/api-types.ts` are not edited by hand.
- In `frontend/src/components/domain/prep-sections.tsx` import `Download` from `lucide-react`, `API_BASE` and `qs` from `@/lib/api`, and `useScope` from `@/lib/scope`.
- In `ShortVersion` read `params` from `useScope()` and add a plain `<a>` right after the `SaveDialog`: `href` is `API_BASE` + `/prep/markdown` + `qs({ ...params, us, them })`, with `download`, `className={ACTION}` and `<ActionWords icon={Download}>Markdown</ActionWords>`.
- Leave `Points`, `ACTION`, `Action` and the layout as they are; the row is already hidden in print.
- Run `npm run typecheck`, `npm run lint` and `npm test`.

### ✓ Step 5: Document the download, run all checks and report
The two documentation lines are in place, every check of the task has run, and the report lists the real results.

- `docs/METHODOLOGY.md`, end of section 8: one sentence that the plan can be downloaded as Markdown with the same numbers and rules.
- `docs/ARCHITECTURE.md`, section 5: one table row for `GET /prep/markdown?us=&them=` below the row of `GET /prep`.
- Run the full list from the repository root in PowerShell: `pytest` and `ruff check .` in `backend`; `npm run gen:api`, `npm run typecheck`, `npm run lint` and `npm test` in `frontend`; then `git status --short`.
- Fix the code if a test fails; do not change an expected result, skip a test or loosen a check. If an expected result looks wrong, stop and give the reason.
- Report the files changed and why, the real output of each check with passed, failed and skipped tests, and everything that was uncertain, unfinished or not testable here (the route against a database, the "None"/"nan" check on real names).
- Do not commit, push or upload; the plan stays in `.junie/plans/`.

# Corrections after the review

The first version passed all tests with the database, and every number and name was right. The review found three places where the text did not follow the template, and asked for a simpler module and one more test.

**Mistakes in `backend/app/services/prep_export.py`**
1. Team names in the maps table: the last column reads `<us> stronger` and `<them> stronger` with the name of the team, escaped like the other cells. It said "us stronger" and "them stronger".
2. Sub-points: under "Where the habits meet" the two sides and the hypothesis are indented by two spaces, so they belong to their matchup. They stood on the level of the titles.
3. Empty lines: one after each heading, one after the list, and one between "No clear edge" and "Too few rounds to judge". Without them a Markdown viewer adds the two lines to the last point of the list.

**Simplify**

4. The fields of the plan are read directly (`us["name"]`, `TAG_LABELS[tag]`), not with `.get(...)` and a default. `match_prep()` always delivers them, and a field with a new name now fails a test instead of telling a coach "no rounds". The special cases for values that can be missing stay: a side without rounds, a missing average, a team without maps, a map one team has not played, a player without rounds, a missing ADR or K/D.

**Tests**

5. `backend/tests/test_prep_export.py` has one test that compares the whole text of a small invented plan with the expected text, written out line by line: a matchup that helps one team, a clash, one "even", one "unknown", a map for each of the four values of `edge`, and two players. It would have found mistakes 1 to 3.

**Small things**

6. `backend/tests/test_prep_export.py` ends with a line end.
7. In `frontend/src/components/domain/prep-sections.tsx` the import of `@/lib/scope` stands before `@/lib/teams`.
8. This section records the corrections.

Checks run again after the corrections: `pytest` and `ruff check .` in `backend`; `npm run typecheck`, `npm run lint` and `npm test` in `frontend`.
