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
| 7 | Operator | Buy rate, kills, opening-pick rate, K/D on Op rounds, map split, kill positions |
| 8 | Utility | Casts per round by agent/ability/side, timing histogram, cast-position plot |
| 9 | AI assistant | Grounded scouting summary for a team or player via tool use; offline template fallback |
| 10 | Reports | Save, list and export (Markdown) scouting reports; settings show data and AI status |

**Delivered beyond the MVP:** callout-named bomb sites and zones (public valorant-api.com
callouts), free-form AI questions, matchup reports, structured reports with a per-figure
grounding check.

**Planned next:** clutch rate, split by 1v1, 1v2 and 1v3, with sample sizes.

**Out of scope (stretch):** minimap art overlays, ability landing estimation, round-replay
viewer, patch-aware meta trends, PDF export, auth.

## Roadmap

| Phase | Deliverable | Exit criteria (testable) |
|---|---|---|
| 1 ✅ | Data inspection, `DATA_SCHEMA.md` | Every documented field verified on real files |
| 2 ✅ | Architecture, DB schema, migrations, project scaffold | `alembic upgrade head` creates schema; `pytest` runs |
| 3 ✅ | Pipeline + core API | Full ingest succeeds (857/857 series); `python -m pipeline.validate` passes all 9 checks against `meta/games.csv`; core endpoints return data |
| 4 ✅ | Frontend shell + Overview/Teams/Players/Matches | All nav items route; filters change results; loading/empty/error states |
| 5 ✅ | Maps, Operator, Utility analytics + charts | Metrics documented in `METHODOLOGY.md`; unit tests for KAST, trades, buy types, site clustering |
| 6 ✅ | AI assistant | Tool-grounded answers; grounding check; template fallback without credentials |
| 7 ✅ | End-to-end testing | 45 backend tests green (incl. API contract tests); every page loaded in a headless browser without console errors; `npm run build` passes |
| 8 🟡 | Polish + submission | Done: README, screenshots, methodology, demo script, LICENSE and NOTICE, data-leak check, first local commit, record of PyCharm and WebStorm use (`docs/JETBRAINS.md`), draft submission text (`docs/SUBMISSION.md`). Open: clutch rate, planned with JetBrains Junie; refreshed screenshots; quick start tested on a clean machine; public repository; demo video; submission |

## Technical risks

| Risk | Impact | Mitigation |
|---|---|---|
| Accidental commit or publication of licensed data | Disqualification | Data outside repo, `.gitignore`, `scripts/check_no_data.py` before commits, no hosted demos with real data |
| ~160 GB uncompressed corpus | Slow or OOM ingestion | Stream line by line; process pool; per-series transactions; resumable |
| Partial-state reconstruction (rollbacks, 2 sessions, missing events) | Wrong results | Box scores from final full snapshots; targeted tests on known edge-case series; reconcile counts with `meta/games.csv` |
| Metric definitions differ from public stat sites (no ACS, coarse damage events) | Coach distrust | `METHODOLOGY.md` defines every metric; UI tooltips; no ACS |
| Small samples (Cloud9: 19 VCT series) | Over-confident conclusions | Show n everywhere; minimum-sample thresholds; Wilson intervals on rates |
| 1 Hz positions in VCT Americas 2025 | Imprecise utility maps | `low_rate_positions` flag; quality filter; UI notice |
| No bomb-site labels | Site analysis ambiguous | k-means on plant positions per map, named from public callouts (all 28 sites matched); positional fallback labels otherwise |
| AI hallucination | Fabricated stats | Tool-only data access, observation/hypothesis contract, numeric grounding check, template fallback |
| Python 3.15 is new | Missing wheels | Verified cp315 wheels for numpy, pandas, pydantic-core, psycopg, SQLAlchemy |
| No Docker setup | More manual steps for anyone running the app | Portable PostgreSQL script; step-by-step quick start in the README |
| Riot game art IP | Legal ambiguity | No game art bundled; coordinate-based SVG maps |
