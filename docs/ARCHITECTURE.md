# Architecture

## 1. System overview

```
┌──────────────────────────┐     ┌──────────────────────────────────────────────┐
│ ../stl-hackathon-2026-   │     │ backend/pipeline  (Python, batch)            │
│    grid-starter/         │     │                                              │
│  meta/*.csv              │────▶│ 1. meta        CSV → reference tables        │
│  val/*.jsonl.zst         │     │ 2. extract     stream feed → typed records   │
│  val-ability-supp…/*.zst │     │    + supplement join (3D cast positions)     │
│  (licensed, read-only,   │     │    (process pool, one series per task)       │
│   never in this repo)    │     │ 3. load        COPY into PostgreSQL,         │
└──────────────────────────┘     │                one transaction per series    │
┌──────────────────────────┐     │ 4. callouts    public map callouts           │
│ valorant-api.com         │────▶│ 5. derive      site clusters, callout zones  │
│ (public callouts only)   │     └───────────────────────┬──────────────────────┘
└──────────────────────────┘                             ▼
                                 ┌──────────────────────────────────────────────┐
                                 │ PostgreSQL 18  (.local/pgdata, git-ignored)  │
                                 │ normalized facts + derived tables + reports  │
                                 └───────────────────────┬──────────────────────┘
                                                         ▼
┌──────────────────────────┐     ┌──────────────────────────────────────────────┐
│ Anthropic API (Claude)   │◀───▶│ backend/app  FastAPI + Pydantic              │
│ optional; aggregates via │     │ routes → services (SQL + pandas) → schemas   │
│ tool results only        │     │ assistant/: tools, Claude loop, template,    │
└──────────────────────────┘     │             figure check                     │
                                 └───────────────────────┬──────────────────────┘
                                                         ▼  JSON / SSE  (/api/v1)
                                 ┌──────────────────────────────────────────────┐
                                 │ frontend  Next.js 16 (App Router) + React 19 │
                                 │ TypeScript, Tailwind 4, shadcn/ui, Recharts  │
                                 │ typed API client generated from OpenAPI      │
                                 └──────────────────────────────────────────────┘
```

Design principles:

1. **Batch ETL, read-only API.** The feed is historical, so all heavy parsing happens once in the
   pipeline. API requests are SQL against indexed tables, and the results are cached in memory
   until the next ingest.
2. **Facts first, metrics second.** The pipeline stores atomic facts: rounds, kills, casts, and
   per-round economy, plus per-round flags such as KAST, traded and has-operator. Rates and
   comparisons are computed in `app/services`. Every definition is documented in
   [METHODOLOGY.md](METHODOLOGY.md).
3. **Honesty is a feature.** Rates travel with their sample size and interval (`{rate, successes, n,
   low, high}`, `rounds`, `maps`). Unsupported features say so instead of showing estimated numbers.
4. **The data never leaves the machine**, except aggregated tool results sent to the Anthropic API
   when the user runs the assistant with Claude.

## 2. Repository layout

```
.
├── vercel.json, .vercelignore         the public demo (see §9)
├── backend/
│   ├── pyproject.toml, uv.lock        dependencies; the exact versions for the public demo
│   ├── alembic.ini, migrations/       schema migrations (4 revisions)
│   ├── app/
│   │   ├── main.py                    FastAPI app, CORS, GZip, error handlers, /health
│   │   ├── demo.py                    the same app as a public demo
│   │   ├── config.py                  pydantic-settings (.env)
│   │   ├── db.py, sql.py              engine/session, small SQL helpers
│   │   ├── models.py                  ORM tables
│   │   ├── schemas.py                 Pydantic response models (drive the OpenAPI types)
│   │   ├── scope.py                   shared filter: circuit, dates, event, map, validity
│   │   ├── stats.py                   intervals, comparison with an average and between two teams
│   │   ├── cache.py                   response cache keyed on the data version
│   │   ├── errors.py                  NotFound, JSON-safe validation errors
│   │   ├── routes/                    analytics.py (read-only), assistant.py (AI + reports)
│   │   ├── services/                  overview, prep, teams, players, tendencies, clutch, rounds,
│   │   │                              reliability, matches, maps, outline, utility, operator,
│   │   │                              simulation, meta, common
│   │   └── assistant/                 tools.py, claude.py, template.py, report.py, service.py
│   ├── pipeline/
│   │   ├── feed.py                    zstd streaming, session split, rollback filtering
│   │   ├── extract.py                 series feed + supplement → typed records
│   │   ├── reference.py               agents/roles, buy-type thresholds, weapons
│   │   ├── meta.py, load.py           meta CSVs; COPY with per-series idempotency
│   │   ├── callouts.py                public callouts and minimap transforms
│   │   ├── derive.py                  k-means site clustering, nearest-callout zones
│   │   ├── validate.py                consistency checks, reconciliation with meta/games.csv
│   │   ├── sample.py                  fictional data set for a first look, for CI and for the public demo
│   │   ├── demo.py                    tables, fictional data and example reports for the public demo
│   │   └── cli.py                     python -m pipeline ingest|derive|callouts|sample|demo|status
│   └── tests/                         extractor on a synthetic feed, reference/k-means, clutch,
│                                      statistics, prep and tendency rules, map outlines, simulation,
│                                      assistant loop and checks, template (DB), API contract (DB), sample data (DB)
├── frontend/
│   ├── src/app/                       one folder per route, and the style files (see §7)
│   ├── src/components/                ui/ (shadcn), kit/ (board and comparison charts), shell/ (menu,
│   │                                  filters, search), charts/, domain/, analysis/, save/ (the window
│   │                                  that saves or prints), season/, views/ (one per page)
│   ├── src/lib/                       api client + generated api-types.ts, queries, scope,
│   │                                  metrics copy, map outlines, playback, assistant SSE client,
│   │                                  analysis/ (points and clock), robot/ (the analyst), sheet/ (picture
│   │                                  and PDF), season/
│   ├── public/fonts/                  typefaces of the saved sheets (SIL Open Font License)
│   ├── public/robot/                  films of the analyst, with the places of its eyes and its display,
│   │                                  and its sound in four parts
│   ├── tests/                         whole analyses with a clock of their own, the robot, its sound, and an
│   │                                  API that goes away and comes back (`npm test`)
│   └── scripts/export-openapi.mjs     dumps FastAPI's OpenAPI for `npm run gen:api`
├── docs/                              schema, architecture, methodology, roadmap, demo, tools,
│                                      AI workflow, submission text
└── scripts/                           db.ps1, fetch_grid_data.py, check_no_data.py,
                                       export_openapi.py, make_sheet_fonts.py
```

## 3. Database schema (PostgreSQL)

IDs are GRID string IDs. Timestamps are `timestamptz` (UTC). Positions are GRID world units.

| Table | Grain / PK | Key columns |
|---|---|---|
| `team` | `id` | name, other_names[], circuit, series_count, first_seen, last_seen |
| `player` | `id` | name, other_names[], latest_team_id |
| `agent` | `id` | name, role (Duelist/Initiator/Controller/Sentinel, static reference) |
| `series` | `id` | event, stage, circuit, scheduled_start, format, valid, teams and scores, has_supplement, low_rate_positions |
| `game` | `id` | series_id, game_number, map, started_at, winner_team_id, rounds_played, valid |
| `game_team` | (game_id, team_id) | opponent_id, won, score, starting_side, atk/def rounds won/played, pistols, first_kills, plants, kills, deaths, composition[] |
| `game_player` | (game_id, player_id) | team_id, agent_id, kills, deaths, assists, damage, rounds, first kills/deaths, kast_rounds, hs_kills, head/body/leg hits, trade_kills, traded_deaths, multikills, operator_kills, operator_rounds, plants, defuses, casts |
| `round` | (game_id, round_number) | winner_team_id, win_type, attacker/defender_team_id, live_at, decided_ms (when one team had won), duration_ms, atk/def_loadout, atk/def_buy, first kill player/team/ms, planted, plant_ms, plant_x/y, planter_id, site |
| `round_player` | (game_id, round_number, player_id) | team_id, side, agent_id, loadout, money, primary_weapon, has_operator, kills, deaths, assists, damage, survived, traded, kast |
| `kill` | `id` (GRID event id) | game_id, round_number, t_ms, killer/victim id and team, killer_side, weapon, is_first_kill, headshot, traded, is_trade, after_plant, killer/victim x/y, killer_zone, victim_zone |
| `ability_cast` | `id` | game_id, round_number, t_ms, phase (buy/live/post_plant/between), player, team, side, agent, ability, slot, in_grid, x/y/z, view_x/y/z, pos_source, pos_quality, zone |
| `map_site` | (map, site) | centroid_x/y, n_plants, label_source (callout/positional) |
| `map_callout` | (map, super_region, region) | x, y (public callout points, same frame as GRID) |
| `map_geometry` | `map` | display_name, minimap transform (multipliers and offsets) |
| `ingest_run` | `id` | started/finished, series_ok/failed, status (running/ok/partial/derived/meta/aborted), notes |
| `report` | `id` | title, kind, params jsonb, content_md, content jsonb, grounding jsonb, source (ai/template), model, created_at |

Row counts after a full ingest of the 857 series: 2,081 games, 42,547 rounds, 425,470
round-player rows, 297,506 kills and 1,517,162 ability rows (1,403,495 of them casts that GRID's feed
logged). The database is about 1.4 GB, which PostgreSQL handles without partitioning. A full ingest took
about 10 minutes on the development laptop (12 logical cores).

## 4. Pipeline details

- **Streaming:** each `.jsonl.zst` file is decompressed and read line by line, never fully into
  memory. A pool of worker processes (`ProcessPoolExecutor`, one series per task) returns records. The
  parent loads
  them with `COPY` inside one transaction per series, so a re-run deletes that series' rows and
  inserts them again.
- **Source of truth for box scores:** the last full `seriesState` of each game.
- **Event replay** is used only for what snapshots do not hold: kill order, timing and positions,
  first kills, trades, cast timing, plant position and time, and the economy snapshot at the end
  of freezetime.
- **After a round is decided** (`decided_ms`), a plant is dropped, an ability use is stored with the
  phase `between` and is in no rate, and a kill is never a first kill and never starts a clutch. Kills,
  deaths and damage stay in the box score, as GRID counts them.
- **Edge cases:** session split at `grid-started-feed`; events of games rolled back by
  `series-!started-game` are dropped; void rounds are dropped and totals rebuilt; `valid=false`
  series are kept but flagged; game results come from game state, not `team-won-series`.
- **Derive:** k-means plant clustering per map and nearest-callout zones for kills and casts. The
  run is recorded in `ingest_run`, which also invalidates the API's response cache.

## 5. API surface (`/api/v1`)

Common query filters (`app/scope.py`): `circuit` (`all|vct|gc`), `date_from`, `date_to`, `event`,
`map`, `include_invalid`. Interactive docs are at `http://127.0.0.1:8000/docs`.

| Endpoint | Purpose |
|---|---|
| `GET /health` (no prefix), `GET /status` | liveness; data coverage, ingest runs, assistant status |
| `GET /filters` | values for filter controls and pickers (events, maps, patches, teams, agents, players) |
| `GET /overview` | totals, map frequency with the side that each map favors, recent matches, top players, insights |
| `GET /prep?us=&them=` | Match Prep: ten situations, maps, sites, line-ups, compositions, Operator use, earlier meetings with the line-ups of that day |
| `GET /teams`, `GET /teams/{id}` | team list; profile with record, maps, sides, round metrics vs the circuit average, economy, comps, roster, form |
| `GET /teams/{id}/rounds?metric=&outcome=` | the rounds behind a team percentage, newest first, paged; the same rate split by side |
| `GET /teams/{id}/log` | every round of a team, map by map, one letter per round (side, won or lost) |
| `GET /teams/compare?a=&b=` | side-by-side metrics with the interval of each gap, map matrix, head-to-head |
| `GET /simulation?us=&them=` | 10,000 simulated matches between two teams of one circuit: scores, maps, ratings |
| `GET /simulation/check` | the same simulation on every past match, compared with its result |
| `GET /reliability` | design effects, interval check and backtest of the flags |
| `GET /players`, `GET /players/{id}` | leaderboard; profile with stats, agents, maps, sides, trend, role tendencies |
| `GET /matches`, `GET /matches/{series_id}` | filtered, paged history; series detail |
| `GET /games/{game_id}` | box score, round timeline, kill feed with positions |
| `GET /maps`, `GET /maps/{map}`, `GET /maps/{map}/geometry` | map pool with the side that each map favors; side balance, sites, win types, teams, agents, zones; outline, sites, callouts and plot bounds |
| `GET /maps/outlines` | the outline of every map as an SVG path, drawn from logged positions |
| `GET /utility`, `GET /utility/positions` | ability usage, timing, won/lost rates, opening sequences; cast points |
| `GET /operator`, `GET /operator/players/{id}`, `GET /operator/kills` | Operator leaderboard, player profile, kill positions |
| `GET /assistant/status` | engine (`claude`, or `template` for the offline rules), credential source, model, effort, data notice |
| `POST /assistant/run` | scouting report run, streamed as Server-Sent Events (`run`, `status`, `tool`, `draft`, `report`, `error`, `done`) |
| `POST /assistant/runs/{id}/pause` | pause a run, or let it go on |
| `GET /reports`, `POST /reports` | saved reports list; save a generated report |
| `GET /reports/{id}`, `GET /reports/{id}/markdown`, `DELETE /reports/{id}` | detail, Markdown download, delete |

Read-only analytics handlers are wrapped in `app/cache.py`. Each key includes the latest ingest
run, so a re-ingest invalidates every entry without a manual flush. Server-sent events are
excluded from GZip so they stream without buffering.

## 6. AI Scouting Assistant

Full detail in [METHODOLOGY.md §10](METHODOLOGY.md#10-ai-scouting-assistant).

- **Tool use, not data dumps.** The model gets ten read-only tools that call the same cached
  service functions the UI uses: `find_teams`, `find_players`, `get_team_report`,
  `get_player_report`, `compare_teams`, `get_map_overview`, `get_utility_summary`,
  `get_operator_profile`, `get_recent_matches`, `get_league_overview`. Tool inputs are validated
  with Pydantic before they run.
- **Claude loop** (`claude.py`): a manual tool-use loop on `claude-opus-5-5` with streaming,
  adaptive thinking, configurable effort, prompt caching, and structured outputs (the report JSON
  schema). It handles refusal, max-token and pause stop reasons and has server-side refusal
  fallbacks. The loop stops after 10 turns at most.
- **Report contract:** sections of findings labeled **observation** (with evidence: value and
  sample) or **hypothesis** (for VOD review), plus review areas and data gaps.
- **Two checks** (`report.py`): every figure except whole numbers up to 10 is matched against the numbers
  the tools returned, and every evidence value that has a sample size must stand next to it in one row of
  a tool result. Both results are stored with the report and shown in the UI.
- **Offline rules (no AI)** (`template.py`): without credentials, fixed rules over the same tools
  produce the same report structure, so the feature works offline.
- **Streaming** (`service.py`): the run executes in a worker thread. Progress events stream over
  SSE: every lookup (`tool`), and while the model writes, the title and the sentence it is working on
  (`draft`). The checks run on the finished report only.
- **Stop and pause use no more credit.** The AI service bills what the model reads and writes, also when
  nobody waits for the answer. So a stop, or a closed page, closes the connection to the model within about
  0.1 s, also while it thinks. A pause lets the model finish the step it is doing and starts no new one. The
  finished steps of the latest five runs that did not reach their report stay in memory, and the same request
  goes on from them.

## 7. Frontend

- Next.js App Router, TypeScript strict, Tailwind 4, shadcn/ui primitives. Recharts draws the trends and
  histograms. The comparison charts and the maps are our own HTML and SVG.
- **One idea on every page.** A page opens with a board of two flat halves that meet at a seam
  (`kit/board.tsx`): the subject on the left, what it is measured against on the right. While you scroll, the
  board closes to a thin bar. Charts that compare two sides hang on the same seam (`kit/points.tsx`,
  `kit/duel.tsx`, `kit/spread.tsx`, `kit/tally.tsx`).
- **Color follows the statistics.** Where a page judges a difference, a bar is bright only when the API calls the
  difference clear. The interface runs no tests of its own. The rules for color and type are at the top of
  `src/app/globals.css`.
- Two layouts: one from 1000 px, one for phones. Below 1280 px the filters fold into one button.
- Routes: `/` Overview · `/prep` Match Prep · `/analysis` AI match analysis · `/teams` (+ `/teams/[teamId]`,
  `/teams/[teamId]/rounds`, `/teams/compare`) · `/players`
  (+ `/players/[playerId]`) · `/matches` (+ `/matches/[seriesId]`, `/games/[gameId]`) · `/maps`
  (+ `/maps/[map]`) · `/utility` · `/operator` (+ `/operator/[playerId]`) · `/assistant` ·
  `/reports`.
- The global filters (circuit, event, map, dates, invalid games) and the filters of each page live in URL
  search params, so views are shareable and the back button works.
- Data fetching uses a typed client (`npm run gen:api` regenerates `api-types.ts` from FastAPI's
  OpenAPI) with TanStack Query caching. Every view has loading skeletons, empty states and error
  states. While the API does not answer, the website asks every three seconds whether it is back, and then
  loads what is missing (`lib/comeback.ts`).
- Map plots are SVG in GRID world coordinates with public callout labels. The map outlines are drawn from the
  positions in the data themselves, so no game art is bundled.
- **Analysis screens** (`components/analysis/`). The match analysis (`/analysis`) and the screen that opens over the
  assistant while a report is made are one screen with different plans (`plans/`): two teams, one team, a player, or
  all matches. A plan lists the steps, each with its chart, the places of its points and the numbers that it reads.
  `layouts.ts` says where each point stands in a step, and `field.ts` moves up to 10,000 of them there with WebGL, or on
  a flat canvas without a graphics card. The charts below the robot are HTML and SVG, and a slow computer gets fewer
  pixels. Nothing is chosen for the reader, and nothing starts by itself: the match analysis and the assistant are empty
  at first, and the robot waits for its button. Another team or another filter is another choice, and waits again. The
  second click of a double click on a list does not count (`components/kit/start-button.tsx`).
- **One run for everything on that screen** (`lib/analysis/run.ts`). It takes the numbers of a step out of the API's
  answers piece by piece, at a speed that people can follow, and waits for numbers that are not there yet. The list of
  steps, the bar, the charts and the robot count these pieces and nothing else.
- **The robot** (`lib/robot/`, `components/analysis/robot.tsx`): four silent films, and a list with the places of its
  eyes and its chest display in every picture. `scene.ts` says for each kind of work what the hands do (gather, compare,
  let go) and which words belong to it. `director.ts` finds the way there from the picture on the screen and holds the
  pose as long as the work takes; no analysis ever waits for a film. `displays.ts` writes the words, so they turn with
  the head and vanish when it blinks, and `eyes.ts` keeps each word long enough to be read. COMPLETE stands there only
  when all steps are finished, FAILED when the run failed. Without the films, or with "less motion" in the system, the
  robot is a still picture with the same words. `npm test` plays whole analyses and compares the robot with the run.
- **A robot without work** waits in a film of its own (`idle.mp4`), in which it comes back to the relaxed pose with every
  breath. A click on the button lets it end its movement three times as fast, in two thirds of a second at most, and the
  long film goes on from the same pose. The film stands still in a pause, below the save window, and when nobody can see
  the robot. The one on the start page (`domain/analysis-teaser.tsx`) loads only when its box comes into the window.
- **The sound of the robot** (`score.ts`, `conductor.ts`, `sound.ts` in `lib/robot/`). The original sound is as long as
  the long film, and `scripts/cut_robot_sound.py` has cut it into activation, processing, comparison and completion.
  The conductor gets the same scene as the pictures, and where the film is. While the hands move, their part runs with
  the film. While they hold something, short pieces without steps or notes go over into each other for as long as the
  work takes, each time in another order, a little higher or lower, forwards or backwards. Short accents belong to real
  events: a word in the eyes, a turn of the head, another eighth of a step that is read, new text of the AI. The two
  last notes are played once, when every step is finished: never after a stop, an error or a second look. In a pause the
  clock of the sound stands still. A browser allows sound only after the first click, so without one the screen is silent.
- **Two looks for one screen** (`lib/analysis/look.ts`). When the AI writes, and in the match analysis, the points fly
  from the emblems into the hands of the robot, and from there into the chart (`look-strong.ts`). When the offline
  rules write, they appear quietly in their places (`look-calm.ts`). A look brings its light, its paths and its speed;
  the robot, the steps and the charts are the same.
- **What is AI on these screens.** The match analysis calls no language model: a written report is a link to the
  assistant. During a report, the charts come from the API, like on every page. Only the last step waits for the AI
  and shows its `draft` events. The reader can hide the screen, and the run goes on.
- **Saving and printing** (`lib/sheet/`, `components/save/`). A match analysis, a report and a match prep open the same
  window: a picture (PNG) to save or to copy, and white pages (A4) to save as a PDF or to print. Each of the three has a
  folder with its content, its picture and its paper. They draw with a small set of commands (`pen.ts`): on a canvas for
  the picture and the preview, into a PDF with real text and embedded typefaces (`pdf.ts`), or as SVG for the printer.
  `pages.ts` decides where a page ends. Nothing is uploaded.
- **Printing with the browser** (Ctrl + P) also works on Match Prep and the reports (`src/app/print.css`): dark on white,
  without navigation.
- **Movement** (`src/app/motion.css`, `lib/flight.ts`, `lib/opening.ts`). Pages open with the browser's view
  transitions. A click during that movement ends it and is not lost. Sections open when the reader scrolls to them, row
  by row. What a jump or a fast scroll flies past is simply there, and so is everything on paper. Animations that run all
  the time change only position and opacity. With "less motion" in the system, pages, sections and maps are there at once,
  the match analysis opens with its result, and a report shows its log instead of the screen.
- **The side on a map** (both, attack, defense). A ring of light runs from the spawn of the chosen side over the map, and
  the drawing changes where it passes: old kills go, new ones come, those that stay light up (`lib/map-change.ts`). For
  less than a second a canvas between the floor and the names of the places draws the marks. At rest the map is SVG. The
  numbers next to it follow (`lib/soft-rows.ts`).
- **Season style** (`lib/season/`, `components/season/`). One look for winter, Christmas and New Year. Loaded only when
  a reader turns it on, kept in the browser, never printed, and at rest on the analysis screens.
- **The mark** of the app (`lib/brand.ts`), for the menu bar and the saved files: a blue and a white wing for the two teams,
  and a small green pair above them for the AI. `src/app/icon.svg` is the same mark for the browser tab.
- **Hidden pages.** Next.js keeps the last pages in the document, so a style must not look for "the page". The page that
  is shown writes a word about itself into `<html>` (`lib/on-root.ts`).

## 8. Configuration

Backend variables live in the git-ignored `.env` (template: `.env.example`).

| Variable | Default | Used by |
|---|---|---|
| `DATABASE_URL` | written by `scripts/db.ps1 init` | backend, pipeline |
| `STL_DATA_DIR` | `../stl-hackathon-2026-grid-starter` | pipeline |
| `TRADE_WINDOW_MS` | `5000` | pipeline (trade detection) |
| `ANTHROPIC_API_KEY` | unset: uses an `ant auth login` profile if one exists, else the offline rules | assistant |
| `ASSISTANT_MODEL` | `claude-opus-5-5` | assistant |
| `ASSISTANT_EFFORT` | `high` | assistant |
| `CORS_ORIGINS` | `http://localhost:3000`, `http://127.0.0.1:3000` | backend |
| `PREWARM_CACHE` | `true` | backend (computes the heaviest default views at startup) |
| `MIN_ROUNDS_LEADERBOARD` | `200` | backend (minimum rounds for the overview's top players) |
| `PUBLIC_DEMO` | `false` | backend (no AI, no saving, no deleting); `app/demo.py` turns it on |
| `NEXT_PUBLIC_API_URL` (`frontend/.env.local`) | `http://127.0.0.1:8000/api/v1`, in the demo `/api/v1` | frontend |
| `NEXT_PUBLIC_DEMO` | unset; `1` builds the website of the public demo | frontend |

## 9. Public demo

Everybody can open the demo (https://fragora-ws.vercel.app), and the GRID data may not be published. So it is the same
app with the matches of `pipeline/sample.py`, which are invented. One project on Vercel holds the website and the API
(`vercel.json`), and a PostgreSQL database belongs to it (`DATABASE_URL`).

| Part | Made by | What is different |
|---|---|---|
| Database | `python -m pipeline demo`, in every build | The command creates the tables, the matches and three example reports. If it finds a match that is not invented, it stops before it changes anything. The second time, nothing is left to do. |
| API | `app.demo:app` instead of `app.main:app` | It never runs the AI, even if somebody sets a key. Saving or deleting a report is refused (403). The network in front of it may keep an answer for a day, because the matches never change. |
| Website | `NEXT_PUBLIC_DEMO=1 npm run build` | The banner is there before the first answer of the API, the texts speak about the demo, and the buttons for saving to the database and for deleting are gone. Search engines are asked not to list it. |

- **Same versions as in the tests:** the hosting service installs `backend/uv.lock`, and a test compares it with
  `constraints.txt`.
- **Nothing else is uploaded:** `.vercelignore` shuts everything out first, and then lets in `backend/`, `frontend/` and
  `vercel.json`, without `.env` files, `.local/` and tests.
- **On a PC:** point `DATABASE_URL` to an empty database, run `python -m pipeline demo`, and start
  `uvicorn app.demo:app --port 8000`. Build the website with `NEXT_PUBLIC_DEMO=1` and
  `NEXT_PUBLIC_API_URL=http://127.0.0.1:8000/api/v1`.
