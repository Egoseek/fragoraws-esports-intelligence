# JetBrains tools used

The hackathon asks for a record of the JetBrains tools used to build the project. **List only what
the team actually used.** Judges can check claims against the repository, and an honest short
list is better than a long invented one.

> Status: to be completed by the team before submission.

## Record

| Tool | Version | Used for (concrete tasks) | Evidence (file, commit, screenshot) |
|---|---|---|---|
| **PyCharm** | 2026.3.2 | Ran the backend test suite with the built-in pytest runner (45 tests passed) | [pycharm-tests.png](screenshots/jetbrains/pycharm-tests.png) |
| **PyCharm** | 2026.3.2 | Ran the FastAPI server from a run configuration | [pycharm-server.png](screenshots/jetbrains/pycharm-server.png) |
| **PyCharm** debugger | 2026.3.2 | Paused a live team-profile request with a breakpoint in `get_team` (`backend/app/routes/analytics.py`) and inspected its scope and team id | [pycharm-debug.png](screenshots/jetbrains/pycharm-debug.png) |
| **PyCharm** Database tool | 2026.3.2 | Connected to the local PostgreSQL and checked the ingested row counts with SQL (857 series, 2,081 games, 42,547 rounds) | [pycharm-database.png](screenshots/jetbrains/pycharm-database.png) |
| **WebStorm** | 2026.3.2 | Ran the Next.js development server against the API running in PyCharm | [webstorm-dev-server.png](screenshots/jetbrains/webstorm-dev-server.png) |
| **WebStorm** | 2026.3.2 | Ran the TypeScript check and ESLint from the `package.json` scripts, both without errors | [webstorm-lint.png](screenshots/jetbrains/webstorm-lint.png) |

## Where each tool fits this project

Use this as a checklist of genuine uses, then record what you did in the table above.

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
