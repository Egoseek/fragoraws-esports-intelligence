# JetBrains tools used

This is the record of the JetBrains tools used on Cloud9 Esports Intelligence. It lists only work
that was actually done in each tool, with the evidence next to it.

**In short:** PyCharm was used to run the API and the backend tests, debug a live request, and check
the database with SQL. WebStorm was used to run the frontend, the TypeScript check and ESLint.
Junie, inside WebStorm, wrote the clutch-rate feature. The other tools used, including for
implementation, are listed [at the end](#other-tools-used).

> Status: current as of 27 December 2026. New rows are added only after the work is done.

## Record

| Tool | Version | Used for (concrete tasks) | Evidence (file, commit, screenshot) |
|---|---|---|---|
| **PyCharm** | 2026.3.2 | Ran the backend test suite with the built-in pytest runner (45 tests passed) | [pycharm-tests.png](screenshots/jetbrains/pycharm-tests.png) |
| **PyCharm** | 2026.3.2 | Ran the FastAPI server from a run configuration | [pycharm-server.png](screenshots/jetbrains/pycharm-server.png) |
| **PyCharm** debugger | 2026.3.2 | Paused a live team-profile request with a breakpoint in `get_team` (`backend/app/routes/analytics.py`) and inspected its scope and team id | [pycharm-debug.png](screenshots/jetbrains/pycharm-debug.png) |
| **PyCharm** Database tool | 2026.3.2 | Connected to the local PostgreSQL and checked the ingested row counts with SQL (857 series, 2,081 games, 42,547 rounds) | [pycharm-database.png](screenshots/jetbrains/pycharm-database.png) |
| **WebStorm** | 2026.3.2 | Ran the Next.js development server against the API running in PyCharm | [webstorm-dev-server.png](screenshots/jetbrains/webstorm-dev-server.png) |
| **WebStorm** | 2026.3.2 | Ran ESLint with the `lint` script from `package.json` (exit code 0) | [webstorm-lint.png](screenshots/jetbrains/webstorm-lint.png) |
| **WebStorm** | 2026.3.2 | Ran the TypeScript check with the `typecheck` script from `package.json` (exit code 0) | No screenshot; repeat with `npm run typecheck` |
| **Junie** (Lite) in WebStorm | 2026.3.2 (WebStorm) | Wrote the clutch-rate feature from a written prompt: the calculation, the API field, the Clutches panel on the player page, the tests and the method notes. After a review, it changed the rates to one decimal | [Prompt](prompts/junie-clutch-rate.md), [clutch.py](../backend/app/services/clutch.py), [test_clutch.py](../backend/tests/test_clutch.py), [webstorm-junie.png](screenshots/jetbrains/webstorm-junie.png) (the one-decimal change), [player-clutches.png](screenshots/player-clutches.png) (the finished panel) |

Junie's code came in with commit `bd08dcd`. It was reviewed, compared with a second calculation and
committed with Claude Code, which is why that commit names both. Later, Claude Code changed three rules
in it: deaths after the round was already decided no longer start a clutch, players are compared with
the average of their own circuit, and 1v4s and 1v5s get no verdict, because almost nobody wins them. On 26
December 2026, when the whole interface got a new look, Claude Code also drew the Clutches panel in that look.
The calculation and the API field stayed as they were. The picture of the finished panel shows the feature with
these changes.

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
- **IDE files.** `.gitignore` excludes every `.idea/` folder, including `backend/.idea/` and
  `frontend/.idea/`. They hold local paths, and the Database tool and DataGrip store their
  connections there (`.idea/dataSources*`).

## Other tools used

For completeness, the project was also developed with:

- Visual Studio Code
- Claude Code (Anthropic), for implementation and documentation
- the Anthropic API, for the optional Claude mode of the AI Scouting Assistant
- ChatGPT (Skydive), for project checks, documentation and demo editing
- ChatGPT (GPT-6.3 Astra, Extra High), for the robot analyst: its films and its sound