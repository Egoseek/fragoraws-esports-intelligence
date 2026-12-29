# JetBrains tools used

This is the record of the JetBrains tools used on Fragora WS. It lists only work that was actually done in
each tool, with the evidence next to it. The project folder on that PC still has the first name of the
project, so some pictures show it.

**In short:** PyCharm was used to run the API and the backend tests, debug a live request, and check
the database with SQL. WebStorm was used to run the frontend, the TypeScript check and ESLint.
Junie wrote two features: the clutch rates, and the match plan as a Markdown download. It ran in JetBrains Air, the
place for coding agents inside WebStorm.
How that went, from the task to the corrections, is a story of its own: [AI_SHOWCASE.md](../AI_SHOWCASE.md).
The [project settings and run configurations](#project-settings-in-the-repository) of both IDEs are in
the repository. The other tools used, including for implementation, are listed [at the end](#other-tools-used).

> Status: current as of 29 December 2026. New rows are added only after the work is done.

## Record

| Tool | Version | Used for (concrete tasks) | Evidence (file, commit, screenshot) |
|---|---|---|---|
| **PyCharm** | 2026.3.2 | Ran the backend test suite with the built-in pytest runner (45 tests passed) | [pycharm-tests.png](screenshots/jetbrains/pycharm-tests.png), [run configuration](../backend/.idea/runConfigurations/pytest_in_tests.xml) |
| **PyCharm** | 2026.3.2 | Ran the FastAPI server from a run configuration | [pycharm-server.png](screenshots/jetbrains/pycharm-server.png), [run configuration](../backend/.idea/runConfigurations/API_server.xml) |
| **PyCharm** debugger | 2026.3.2 | Paused a live team-profile request with a breakpoint in `get_team` (`backend/app/routes/analytics.py`) and inspected its scope and team id | [pycharm-debug.png](screenshots/jetbrains/pycharm-debug.png) |
| **PyCharm** Database tool | 2026.3.2 | Connected to the local PostgreSQL and checked the ingested row counts with SQL (857 series, 2,081 games, 42,547 rounds) | [pycharm-database.png](screenshots/jetbrains/pycharm-database.png) |
| **WebStorm** | 2026.3.2 | Ran the Next.js development server against the API running in PyCharm | [webstorm-dev-server.png](screenshots/jetbrains/webstorm-dev-server.png), [run configuration](../frontend/.idea/runConfigurations/Next_js__server_side.xml) |
| **WebStorm** | 2026.3.2 | Ran ESLint with the `lint` script from `package.json` (exit code 0) | [webstorm-lint.png](screenshots/jetbrains/webstorm-lint.png), [run configuration](../frontend/.idea/runConfigurations/lint.xml) |
| **WebStorm** | 2026.3.2 | Ran the TypeScript check with the `typecheck` script from `package.json` (exit code 0) | [Run configuration](../frontend/.idea/runConfigurations/typecheck.xml), no screenshot; repeat with `npm run typecheck` |
| **JetBrains Air** (plugin in WebStorm) | 263.9005.139 | Both Junie sessions below ran in it, each in its own tab. There the developer gave Junie its tasks, confirmed its plan, decided about its commands, and got its reports with the changed files | [webstorm-junie-match-plan.png](screenshots/jetbrains/webstorm-junie-match-plan.png) (the tabs at the top show both sessions) |
| **Junie** (Lite) in WebStorm | 2026.3.2 (WebStorm) | Wrote the clutch-rate feature from a written prompt: the calculation, the API field, the Clutches panel on the player page, the tests and the method notes. After a review, it changed the rates to one decimal | [Prompt](prompts/junie-clutch-rate.md), [clutch.py](../backend/app/services/clutch.py), [test_clutch.py](../backend/tests/test_clutch.py), [webstorm-junie.png](screenshots/jetbrains/webstorm-junie.png) (the one-decimal change), [player-clutches.png](screenshots/player-clutches.png) (the finished panel) |
| **Junie** (JetBrains AI Ultimate) in WebStorm | 2026.3.2 (WebStorm) | Wrote the download of a match plan as Markdown from a written task: first a plan, which the developer confirmed, then the text, the API route, the button on Match Prep, a rule for the data check, the tests and the method note. After a review, it corrected three mistakes in the layout and added a test for the whole text | [Task](prompts/junie-match-plan-export.md), [Junie's plan](../.junie/plans/prep-markdown-export.md), [corrections](prompts/junie-match-plan-fixes.md), [prep_export.py](../backend/app/services/prep_export.py), [test_prep_export.py](../backend/tests/test_prep_export.py), [webstorm-junie-match-plan.png](screenshots/jetbrains/webstorm-junie-match-plan.png) (its report), [webstorm-junie-corrections.png](screenshots/jetbrains/webstorm-junie-corrections.png) (after the review) |

Junie's code for the clutch rates came in with commit `bd08dcd`. It was reviewed, compared with a second calculation and
committed with Claude Code, which is why that commit names both. Later, Claude Code changed three rules
in it: deaths after the round was already decided no longer start a clutch, players are compared with
the average of their own circuit, and 1v4s and 1v5s get no verdict, because almost nobody wins them. On 26
December 2026, when the whole interface got a new look, Claude Code also drew the Clutches panel in that look.
The calculation and the API field stayed as they were. The picture of the finished panel shows the feature with
these changes.

The match plan came in with commit `cefc23d`. Junie ran with Claude Fable 5.2 and its saving mode (Eco): Claude Fable 5.2
made the plan, a cheaper model that Junie chose (GPT-6 Luna) wrote the first version, and both worked on the corrections. Junie had a separate copy
of the repository, without the data and without a login for the database. Claude Code wrote the task and the list of
corrections, checked the plan before the developer confirmed it, ran the tests that need a database, and compared the text
with a version of its own.

## Project settings in the repository

The project was opened in three places, and each has its `.idea` folder here: the root and `frontend/` (WebStorm), and
`backend/` (PyCharm). They hold the modules, the inspections and the run configurations.

Both IDEs had kept the run configurations in `workspace.xml`, a file that belongs to one PC. Claude Code copied them out
of it, one file for each, and replaced the local paths. Five of the six were run for the record above. WebStorm made the
sixth by itself (`Next.js: debug client-side`), and it was not used. `backend/.idea` still names the Python environment by its
folder on the developer's PC, so PyCharm asks other people once for an interpreter.

## Where JetBrains tools fit this project

These are suggestions for contributors, **not claims of use**. Only the record above lists work that
was done.

| Tool | Natural tasks in this repository |
|---|---|
| **PyCharm** | Open `backend/` with the `.venv` interpreter; run and debug `python -m pipeline ingest --series <id>` on one series; run `pytest` with the test runner; profile `pipeline/extract.py`; inspect FastAPI routes. |
| **WebStorm** | Open `frontend/`; Next.js and Tailwind support; run `npm run dev`, `typecheck` and `eslint` configurations; refactor components in `src/components/`. |
| **DataGrip** (or the Database tool in PyCharm or WebStorm) | Connect to the local PostgreSQL (`DATABASE_URL` in `.env`); browse the schema in `docs/ARCHITECTURE.md` §3; prototype the SQL used in `app/services/`; check query plans for the heavier endpoints. |
| **JetBrains AI Assistant / Junie** | Code generation, review or test writing inside the IDE. See the data rule below. |
| **Qodana** | Static analysis of the Python and TypeScript code before submission. |

## Rules that apply when using these tools

- **Data stays local.** Do not attach GRID data files, database dumps or exported reports to AI
  chats, issue trackers or shared IDE sessions.
- **AI training opt-out.** The data license requires that, where a tool offers an option to
  exclude your inputs from model training or retention, you enable it. Check this for JetBrains
  AI Assistant and Junie, and for any other AI tool you use.
- **IDE files.** `.gitignore` lets in only the settings of `.idea/` that everybody can use. All others stay
  out, above all `workspace.xml` and the files in which the Database tool and DataGrip store their
  connections (`dataSources*`). `scripts/check_no_data.py` stops a commit that has one of them.

## Other tools used

For completeness, the project was also developed with:

- Visual Studio Code
- Claude Code (Anthropic), for implementation, documentation, the movement in which the robot analyst waits for work, and
  the recording and the cut of the demo video
- the Anthropic API, for the optional Claude mode of the Scouting Desk
- ChatGPT (Skydive), for project checks, documentation and demo editing
- ChatGPT (GPT-6.3 Astra, Extra High), for the robot analyst: its films and its sound
- ElevenLabs, for the voice of the demo video