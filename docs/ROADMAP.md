# MVP, roadmap and risks

## MVP definition

The MVP is the smallest product a coach could use to prepare for an opponent tomorrow. Every
number in it must come from the ingested GRID data.

| # | Capability | MVP scope |
|---|---|---|
| 1 | Data platform | Full VALORANT corpus ingested into PostgreSQL; status page with coverage |
| 2 | Overview | KPI tiles, map frequency, recent matches, top players (min-rounds threshold), data-driven insights |
| 3 | Teams | List + profile: record, map W/L, attack/defense round %, pistol %, comps, roster, recent form; two-team compare |
| 4 | Players | Leaderboard + profile: K/D, ADR, KAST, FK/FD, HS-kill %, agent pool, map split, trend |
| 5 | Matches | Filter by team/map/event/date; series → map box score + round timeline |
| 6 | Maps | Side balance, win-type mix, inferred plant sites, per-team map ranking |
| 7 | Operator | Rounds with an Operator, kills, opening-pick rate, K/D on Op rounds, map split, kill positions |
| 8 | Utility | Casts per round by agent/ability/side, timing histogram, cast-position plot |
| 9 | AI assistant | Scouting report for a team or player, written from tool results only; offline rules without credentials |
| 10 | Reports | Save, list and export (Markdown) scouting reports; settings show data and AI status |

**Delivered beyond the MVP:** Match Prep, the rounds behind the 13 round metrics of a team, a backtest of the
app's own flags, callout-named bomb sites and zones (public valorant-api.com callouts), map outlines drawn from
the logged positions, a playback of each round's kills on the map, free-form AI questions, matchup reports,
structured reports with two figure checks, clutch rate by situation, a fictional data set for trying the app
without the licensed data, and a demo version of the app that runs on it and may be public.

**Out of scope (stretch):** minimap art overlays, ability landing estimation, a replay that shows how the
players move, patch-aware meta trends, auth.

## Roadmap

| Phase | Deliverable | Exit criteria (testable) |
|---|---|---|
| 1 ✅ | Data inspection, `DATA_SCHEMA.md` | Every documented field verified on real files |
| 2 ✅ | Architecture, DB schema, migrations, project scaffold | `alembic upgrade head` creates schema; `pytest` runs |
| 3 ✅ | Pipeline + core API | Full ingest succeeds (857/857 series); `python -m pipeline.validate` passes all 11 checks, 3 of them against `meta/games.csv`; core endpoints return data |
| 4 ✅ | Frontend shell + Overview/Teams/Players/Matches | All nav items route; filters change results; loading/empty/error states |
| 5 ✅ | Maps, Operator, Utility analytics + charts | Metrics documented in `METHODOLOGY.md`; unit tests for KAST, trades, buy types, site clustering |
| 6 ✅ | AI assistant | Figures only from tool results; figure and evidence checks; offline rules without credentials |
| 7 ✅ | End-to-end testing | 303 backend tests (incl. API contract tests) and 98 website tests green; every page loaded in a headless browser without console errors; `npm run build` passes |
| 8 ✅ | Review | Two rounds of AI reviewers and separate checkers went through numbers, texts, pages and code; every confirmed finding fixed or listed as a limit (`docs/AI_WORKFLOW.md`) |
| 9 ✅ | New interface | One idea on every page (a board of two halves); full color only for clear differences; about 300 pages opened by a script at three window widths, long names first, without overlapping or cut-off text; Match Prep and the reports checked as PDF |
| 10 ✅ | AI match analysis with 10,000 simulated matches; the same screen while a report is made; a robot analyst whose hands, eyes, chest display and sound follow the real run, and which waits calmly while there is no work; a window that saves an analysis, a report or a match prep as a picture or a PDF, or prints it; sections that open while you scroll; season style | On 629 past matches, the average chance of the favorite (73%) fits how often it won (74%); all eight steps fit into windows from 1280 × 585 pixels without scrolling, and work on a phone; the saved files checked with long names, very unequal teams and little data; all four kinds of reports tried with recorded runs: quick, slow, stopped and failed; tests that play whole analyses fail when the robot says "done" too early, moves in a pause, or has a word where the film has no eye |
| 11 🟡 | Submission | Done: README, screenshots, methodology, demo script, LICENSE and NOTICE, data-leak check, record of PyCharm, WebStorm and Junie use (`docs/JETBRAINS.md`), submission text (`docs/SUBMISSION.md`), demo with invented matches on a public address (`vercel.json`), whose AI opens with an access code. Open: public repository; demo video; submission |

## Technical risks

| Risk | Impact | Mitigation |
|---|---|---|
| Accidental commit or publication of licensed data | Disqualification | Data outside repo, `.gitignore`, `scripts/check_no_data.py` before commits, a public demo with invented matches only, whose setup stops when it finds a real one |
| ~160 GB uncompressed corpus | Slow or OOM ingestion | Stream line by line; process pool; per-series transactions; resumable |
| Partial-state reconstruction (rollbacks, 2 sessions, missing events) | Wrong results | Box scores from final full snapshots; targeted tests on known edge-case series; reconcile counts with `meta/games.csv` |
| Metric definitions differ from public stat sites (no ACS, coarse damage events) | Coach distrust | `METHODOLOGY.md` defines every metric; UI tooltips; no ACS |
| Small samples (Cloud9: 19 VCT series) | Over-confident conclusions | Show n everywhere; minimum-sample thresholds; Wilson intervals widened by a measured design effect; backtest of the flags |
| 1 Hz positions in most VCT Americas 2025 series | Imprecise utility maps | `low_rate_positions` flag; quality filter; UI notice |
| No bomb-site labels | Site analysis ambiguous | k-means on plant positions per map, named from public callouts (all 28 sites matched); positional fallback labels otherwise |
| AI hallucination | Fabricated stats | Tool-only data access, observation/hypothesis contract, figure and evidence checks, offline rules |
| Python 3.15 is new | Missing wheels | Verified cp315 wheels for numpy, pandas, pydantic-core, psycopg, SQLAlchemy |
| No Docker setup | More manual steps for anyone running the app | Portable PostgreSQL script; step-by-step quick start in the README; sample data in one command |
| Riot game art IP | Legal ambiguity | No game art bundled; coordinate-based SVG maps |
