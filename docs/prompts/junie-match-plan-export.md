# Task: download the match plan as Markdown

The Match Prep page can be printed, but a coach cannot paste the plan into a chat or a document. Add a
Markdown version of the plan: one API route, one button, tests and two lines of documentation.

Read these first and follow their style: `backend/app/services/prep.py`, `backend/app/schemas.py`
(`PrepOut` and the classes it uses), `backend/app/routes/analytics.py`, `backend/app/routes/assistant.py`
(the existing Markdown download of a report), `backend/app/assistant/report.py` (`to_markdown`),
`backend/app/assistant/tools.py` (`describe_scope`), `backend/tests/test_rules.py`, `backend/tests/test_api.py`,
`backend/tests/test_data_guard.py`, `frontend/src/components/domain/prep-sections.tsx` (`ShortVersion` and
`Action`), `frontend/src/lib/api.ts`, `frontend/src/lib/scope.ts`, `frontend/AGENTS.md`, `docs/METHODOLOGY.md`
section 8, `scripts/check_no_data.py`.

Show me a short plan before you edit anything, and wait for my answer. Save the plan as a Markdown file in
`.junie/plans/` and leave it there: it goes into the repository as the record of this task. So write no
match data and nothing private into it.

## Rules

- Do not open, print or edit `.env`, `.local/`, any `.idea/` folder, or the data folder next to this
  repository. The match data is licensed and must not be copied into code, tests, docs or chat.
- This copy has no database login on purpose. Do not look for one, create a `.env` file or try to
  connect in another way. I will run the database checks myself after you finish.
- Do not run the pipeline or migrations, change the database schema, or add a dependency.
- Do not start servers. Use FastAPI's `TestClient`, as the tests do.
- Do not change the AI assistant (`backend/app/assistant/`; importing from it is fine), `docs/JETBRAINS.md`,
  `docs/DEMO_SCRIPT.md` or `docs/SUBMISSION.md`.
- Do not commit, push or upload. I will review the changes first.
- If something here does not match the code, stop and ask.

## Backend

1. Create `backend/app/services/prep_export.py` with one pure function, no database access:
   `plan_markdown(plan: dict, filters: str, sample: bool = False) -> str`. `plan` is what `match_prep()` returns.
   `filters` is the current selection in words. `sample` is true when the database holds the invented matches of
   `python -m pipeline sample`.
2. The text has these parts, in this order. Leave out a part that would be empty.

   ```
   # Match plan: <us> against <them>

   _<us>: won <maps won> of <maps> maps, last match <date>. <them>: won <maps won> of <maps> maps, last match <date>._

   _Filters: <filters>._

   ## Where the habits meet

   - **<title of the matchup>** (helps <team> | both above average | both below average)
     - <us>: <rate>% of <n> rounds (circuit average <league>%)
     - <them>: <rate>% of <n> rounds (circuit average <league>%)
     - Hypothesis: <read>

   No clear edge: <titles of the matchups with lean "even", separated by ", ">.

   Too few rounds to judge: <titles of the matchups with lean "unknown", separated by ", ">.

   ## Maps

   | Map | <us> | <them> | Read |
   |---|---|---|---|
   | <Map> | <won>–<lost> maps, <rate>% of <n> rounds | the same for them | <us> stronger, <them> stronger, no clear difference, or too few maps |

   ## Players of <them>

   - <name>: <rounds> rounds, <adr> ADR, <kd> K/D (<labels>)

   _Match plan from Fragora WS. Rates are observations, reads are hypotheses to check on video. <origin>_
   ```

3. Details:
   - "Where the habits meet" lists only matchups with `lean` "us", "them" or "clash", in the given order.
     The others go into the two lines below the list. Leave out a line that would be empty. Too few rounds
     never count as "no clear edge".
   - Percentages have one decimal, without a sign. ADR has one decimal, K/D has two.
   - Maps: only those with `in_rotation`. A team without the map reads "not played". The last column
     comes from `edge`: "us", "them", "even", "unknown".
   - Labels of players come from the field `tags`: opener = "most first kills", first_to_die = "first to die most often",
     damage = "most damage", operator = "main Operator". No brackets if there are none.
   - Dates as `2025-08-31`. Map names with a capital letter.
   - `<origin>` is "Made from licensed GRID data: do not publish." With `sample` it is "Fictional sample: all teams, players
     and results are invented."
   - Values can be missing. The text never contains "None" or "nan":
     - a side of a matchup with `n` 0 reads "<team>: no rounds", with its average if there is one. A missing average is
       left out together with its brackets;
     - a team without a match in this selection (`maps` 0, `last_played` None) reads "<team>: no maps in this selection";
     - a player without rounds reads "<name>: no rounds". A missing ADR or K/D is left out.
   - Escape `|` in names inside the table, and `*`, `_` and `` ` `` in names everywhere. The titles and reads of the
     matchups contain team names, too.
4. Add `GET /prep/markdown?us=&them=` next to `GET /prep`, with the same filters.
   - Take the plan from `get_prep(db=db, scope=scope, us=us, them=them)`. So it comes from the cache, and the errors are the
     same as for `/prep`: 422 for the same team twice, 404 for an unknown team. Do not put `@cached` on the new route.
   - `filters` is `describe_scope(scope)` from `backend/app/assistant/tools.py`. `sample` is `holds_sample_data(db)` from
     `backend/app/services/meta.py`. If an import would run in a circle, import inside the function, as `status` in
     `meta.py` does.
   - Return `text/markdown; charset=utf-8` with `Content-Disposition: attachment` and a file name such as
     `match-plan-cloud9-vs-nrg.md` (only a–z, 0–9 and hyphens; a name that has none of them becomes `team`).

## Frontend

1. Run `npm run gen:api`. Do not edit `openapi.json` or `api-types.ts` by hand.
2. In `prep-sections.tsx`, function `ShortVersion`, add "Markdown" with the lucide icon `Download` right after
   "Save or print". `Action` with `href` opens a page of this app, but the new route belongs to the API.
   So this one is a plain `<a>` with the look of the other actions (`ACTION` and `ActionWords`). Build its address with
   `API_BASE` and `qs` from `lib/api.ts`: the same two teams and the current filters (`params` from `useScope()`). It must
   also work in the public demo, where `API_BASE` is only a path (`/api/v1`). The row has room for a fourth action at every
   width, and it is already hidden in print: do not change the layout.

## Safety check

`scripts/check_no_data.py` blocks exported scouting reports by their last line, once that line is filled in. Block
exported match plans the same way, with their own reason: a line that begins with `_Match plan from Fragora WS.` (at the
very start of the line) and ends with one of the two filled-in origins. A document that only describes this line, such as
this task or your plan with `<origin>` in it, must still pass.

## Tests

Create `backend/tests/test_prep_export.py` with one invented plan (teams "Alpha" and "Beta", invented
players, no real names or numbers):

| # | Case | Expected |
|---|---|---|
| 1 | One matchup helps us, one is a clash, seven are even, one is unknown | two bullets with "Hypothesis:", seven titles in the "No clear edge" line, one in the "Too few rounds to judge" line |
| 2 | A rate of 0.5432 with n = 497 | the text "54.3% of 497 rounds" |
| 3 | A side with n = 0 and rate None | the text "no rounds", and nowhere "None" |
| 4 | A map that is not in rotation | it does not appear |
| 5 | A map that only one team has played | "not played" and "too few maps" |
| 6 | A player with two labels, one without | both labels in brackets; no empty brackets |
| 7 | A team called "A\|B_c" | the table still has four columns in every row |
| 8 | Any plan | the last line starts with "_Match plan from Fragora WS" and says "licensed GRID data" |
| 9 | The same plan with `sample=True` | the last line says "Fictional sample", and nowhere "GRID" |
| 10 | `filters` is "all circuits, valid games only" | the line "_Filters: all circuits, valid games only._" |
| 11 | A team without maps, and a player without rounds | "no maps in this selection" and "no rounds", and nowhere "None" |

Add to `backend/tests/test_data_guard.py`: an exported plan (made with `plan_markdown` from invented values) is blocked,
with and without `sample`. A document that only describes the last line passes.

Add to `backend/tests/test_api.py`, with its `client` and `teams` fixtures: the route answers 200 with the
right content type and file name, both team names are in the first line, "None" and "nan" never appear, the same
team twice gives 422, and an unknown team gives 404.

If a test fails, fix the code. Do not change an expected result, skip a test or loosen a check. If you
think an expected result is wrong, stop and tell me why.

## Documentation

- `docs/METHODOLOGY.md`, end of section 8: one sentence that the plan can be downloaded as Markdown with the
  same numbers and rules.
- `docs/ARCHITECTURE.md`, section 5: one table row for the new route.

## Checks

The packages are already installed, so do not run `npm install` or `pip install`. Run all of these in
PowerShell, from the repository root:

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

Tests that need the database will be skipped here, which is expected. All tests in `test_prep_export.py` and
`test_data_guard.py` must run and pass.

## When you finish, report

1. The files you changed and why.
2. The real output of each check: tests passed, failed and skipped, plus any errors.
3. Anything you were unsure about, did not finish or could not test here.
