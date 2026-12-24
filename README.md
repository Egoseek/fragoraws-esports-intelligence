# Cloud9 Esports Intelligence

**VALORANT scouting and tactical analysis for professional coaches.** Built for the Cloud9 ×
JetBrains *Sky's The Limit 2026* hackathon on the official GRID esports data.

Scout an opponent, profile a player, break down a match round by round, study utility and
Operator habits, and get an AI scouting report whose every figure is checked against the data.

![Scouting dashboard](docs/screenshots/overview.png)

## What it does

| Area | What a coach gets |
|---|---|
| **Team scouting** | Record, map pool, attack/defense split, pistols, economy, compositions, roster and recent form. Strengths and weaknesses vs the league are flagged only when statistically supported. Two-team comparison with a map matrix and head-to-head. |
| **Player intelligence** | K/D, ADR, KAST, opening duels, final-blow and hit-based headshot rates, trades, clutch rates from 1v1 to 1v5, agent pool, map and side splits, form trend, and tendencies vs players in the same role. |
| **Match analysis** | Filterable match history (team, opponent, map, event, dates); series view; per-map box score, round timeline (winner, win condition, buys, first blood, plant site) and kill feed with positions. |
| **Map analytics** | Side balance, win conditions, plant sites, post-plant and retake rates, team rankings per map, agent picks, kill zones on a coordinate plot. |
| **Utility analytics** | Casts per round by ability, buy-phase vs live vs post-plant usage, timing, usage in won vs lost rounds, recurring opening sequences, cast positions with a precision filter. |
| **Operator profiler** | Operator buy rate, kills, opening picks, K/D, win rate and survival in Operator rounds, map and side splits, kill timing, kill positions and most common kill zones. |
| **AI Scouting Assistant** | Opponent reports, player tendency reports, matchup reports and free-form questions. Findings are labelled *observation* (with evidence and sample size) or *hypothesis* (for VOD review), with suggested review areas. Every figure is traced back to tool data. |
| **Reports & Settings** | Save, view, export (Markdown) and delete reports; data coverage per event; assistant configuration; data-handling notes. |

A global scope bar (circuit, event, map, date range, invalid games) filters every page and is
kept in the URL, so any view can be bookmarked or shared.

## Honest by design

- **Every number is computed from the ingested GRID data.** The product has no sample or mock
  data.
- **Sample sizes travel with every rate**, and the UI shows them.
- **"Strength" and "weakness" mean something.** A team metric is flagged only when its 90% Wilson
  interval excludes the league rate (n ≥ 20). Player tendencies need 100+ rounds and a ±15%
  difference from the role average.
- **Unavailable means unavailable.** GRID has no utility landing spots, voice comms or bomb-site
  labels. The app states these limits instead of inventing values. Sites and zones are inferred
  from public callouts, and the UI says so.
- **The AI's figures are checked.** Claude reads data only through ten read-only tools. Its report
  is compared figure by figure with what the tools returned, and any figure that does not match is
  listed. The check covers numbers, not the wording around them, so a coach should still read the
  evidence. Without credentials, a deterministic template engine writes the same report structure
  offline.

Definitions of every metric: [docs/METHODOLOGY.md](docs/METHODOLOGY.md).

## Screenshots

| | |
|---|---|
| ![Team profile](docs/screenshots/team-profile.png) Team profile | ![Team comparison](docs/screenshots/team-compare.png) Team comparison |
| ![Player profile](docs/screenshots/player-profile.png) Player profile | ![Match analysis](docs/screenshots/game.png) Map breakdown: round timeline and box score |
| ![Map analytics](docs/screenshots/map-detail.png) Map analytics | ![Utility analytics](docs/screenshots/utility.png) Utility analytics |
| ![Operator profiler](docs/screenshots/operator.png) Operator profiler | ![AI Scouting Assistant](docs/screenshots/assistant.png) AI Scouting Assistant (offline template mode) |
| ![Reports and settings](docs/screenshots/reports.png) Reports & Settings | |

## Quick start

Requirements: Python 3.14+, Node.js 20.9+, PostgreSQL 16+ (developed on Python 3.15, Node 26 and
PostgreSQL 18), and about 5 GB of free disk space (compressed data about 1 GB, database about
4 GB). Commands are shown for Windows PowerShell. On macOS or Linux, use
`source .venv/bin/activate` and your own PostgreSQL.

### 1. Get the code and the data

Clone this repository. The GRID data is not included: it is licensed for the hackathon only, and it
must live **next to** this project, never inside it:

```
projects/
├── cloud9-esports-intelligence/      ← this repository
└── stl-hackathon-2026-grid-starter/  ← GRID data (default STL_DATA_DIR)
```

Either clone the official starter repository there (a sparse checkout of `meta`, `val`,
`val-ability-supplements` is enough), or use the bundled downloader, which needs no git:

```powershell
python scripts/fetch_grid_data.py
```

### 2. Database

```powershell
./scripts/db.ps1 init     # portable PostgreSQL cluster in .local/ (git-ignored); writes .env
./scripts/db.ps1 start
```

The script uses PostgreSQL programs that are already on your machine; it does not download them. If
it cannot find `pg_ctl.exe`, set `PG_BIN` to the folder that contains it.

With an existing PostgreSQL server, create a database and copy `.env.example` to `.env` with
your `DATABASE_URL`.

### 3. Backend and data pipeline

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -e ".[dev]"
alembic upgrade head
python -m pipeline ingest          # parses all 857 series (~9 min on a 12-thread laptop)
python -m pipeline callouts        # public map callouts → named sites and zones
python -m pipeline.validate        # reconciles the database with meta/games.csv
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

API docs: <http://127.0.0.1:8000/docs>.

### 4. Frontend

```powershell
cd frontend
npm install
npm run dev                         # http://127.0.0.1:3000
```

### 5. AI assistant (optional)

Without credentials, the assistant runs in **template mode**: offline and rule-based. To use
Claude (`claude-opus-5-5`), authenticate and restart the API:

```powershell
ant auth login   # or set ANTHROPIC_API_KEY in .env
```

`ASSISTANT_MODEL` and `ASSISTANT_EFFORT` in `.env` tune the model. Claude mode sends only the
aggregated statistics returned by the tools (rates, counts, names), never raw data files.
Server-side refusal fallbacks are enabled. The data license requires that, where an AI provider
offers an option to exclude your inputs from training or retention, you enable it. Check your
account settings before using Claude mode.

## Running a demo

Use a production build on your own machine and present it live, by screen share, or in the demo
video. Run each command in its own terminal:

```powershell
# terminal 1 (venv active)
cd backend; uvicorn app.main:app --host 127.0.0.1 --port 8000
# terminal 2
cd frontend; npm run build; npm run start          # http://127.0.0.1:3000
```

Do **not** deploy the app with the real data to a public URL. The license lets you show results
to the judges and organizers and at hackathon events, but not publish derived datasets. A
three-minute walkthrough is in [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

## Tests and checks

The API contract tests and one assistant test need the ingested database. Without it, they are
skipped.

```powershell
cd backend;  pytest                       # extractor, k-means, API contract, assistant loop, grounding
cd backend;  python -m pipeline.validate  # 9 reconciliation checks against GRID metadata
cd frontend; npm run typecheck; npx eslint src
python scripts/check_no_data.py           # run before every commit (see below)
```

## Data license and repository safety

- The GRID data, and anything built from it that contains it (decompressed feeds, CSV
  extracts, the PostgreSQL cluster, caches), **must never be committed or uploaded**.
  `.gitignore` covers the data formats and `.local/`, but check every commit:

  ```powershell
  git diff --cached --name-only
  python scripts/check_no_data.py      # blocks data files, extracts, exported reports, .env files
  ```

- Code, charts, screenshots and aggregate results may be committed (per the GRID starter README).
  `docs/screenshots/` holds UI screenshots only.
- Use of the data ends with the hackathon. Do not use it commercially or to train models that
  outlive the event.

## JetBrains tools

PyCharm was used to run the API and the backend tests, debug a live request, and check the database
with SQL. WebStorm was used to run the frontend, the TypeScript check and ESLint. Junie, inside
WebStorm, wrote the clutch-rate feature. The full record, with screenshots and the other tools used, is in [docs/JETBRAINS.md](docs/JETBRAINS.md).

## Documentation

| Document | Contents |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design, schema, pipeline, API surface, assistant, configuration |
| [docs/METHODOLOGY.md](docs/METHODOLOGY.md) | Every metric, statistical rule, inference and AI grounding step |
| [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md) | What the GRID feed contains and which features it can support |
| [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) | Three-minute demo walkthrough |
| [docs/JETBRAINS.md](docs/JETBRAINS.md) | JetBrains tools used, with evidence, and the other tools used |
| [docs/ROADMAP.md](docs/ROADMAP.md) | MVP scope, phases, risks |

## Tech stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui,
  Recharts, TanStack Query; API types generated from OpenAPI.
- **Backend:** FastAPI, Pydantic 2, SQLAlchemy 2, Alembic, PostgreSQL, pandas, NumPy.
- **Pipeline:** streaming zstd JSONL parser with a process pool, `COPY` loading, k-means site
  inference.
- **AI:** Anthropic Python SDK. Claude Opus 5.5 with tool use, structured outputs, streaming,
  prompt caching and refusal fallbacks.

## License

Code: [MIT](LICENSE). The match data is provided by GRID. It is **not** part of this repository and
is governed by its own hackathon license. VALORANT is a trademark of Riot Games, Inc. This is an
independent hackathon entry, not affiliated with or endorsed by Riot Games, Cloud9, JetBrains or
GRID. Copyright and trademark details are in [NOTICE.md](NOTICE.md).
