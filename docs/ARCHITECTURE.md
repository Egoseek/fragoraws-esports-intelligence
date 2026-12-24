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
└──────────────────────────┘     │             grounding check                  │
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
3. **Honesty is a feature.** Rates travel with their sample size (`{rate, successes, n}`,
   `rounds`, `maps`). Unsupported features say so instead of showing estimated numbers.
4. **The data never leaves the machine**, except aggregated tool results sent to the Anthropic API
   when the user runs the assistant in Claude mode.

## 2. Repository layout

```
.
├── backend/
│   ├── pyproject.toml
│   ├── alembic.ini, migrations/       schema migrations (3 revisions)
│   ├── app/
│   │   ├── main.py                    FastAPI app, CORS, GZip, error handlers, /health
│   │   ├── config.py                  pydantic-settings (.env)
│   │   ├── db.py, sql.py              engine/session, small SQL helpers
│   │   ├── models.py                  ORM tables
│   │   ├── schemas.py                 Pydantic response models (drive the OpenAPI types)
│   │   ├── scope.py                   shared filter: circuit, dates, event, map, validity
│   │   ├── stats.py                   Wilson interval, baseline comparison
│   │   ├── cache.py                   response cache keyed on the data version
│   │   ├── errors.py                  NotFound, JSON-safe validation errors
│   │   ├── routes/                    analytics.py (read-only), assistant.py (AI + reports)
│   │   ├── services/                  overview, teams, players, clutch, rounds, matches, maps,
│   │   │                              utility, operator, meta, common
│   │   └── assistant/                 tools.py, claude.py, template.py, report.py, service.py
│   ├── pipeline/
│   │   ├── feed.py                    zstd streaming, session split, rollback filtering
│   │   ├── extract.py                 series feed + supplement → typed records
│   │   ├── reference.py               agents/roles, buy-type thresholds, weapons
│   │   ├── meta.py, load.py           meta CSVs; COPY with per-series idempotency
│   │   ├── callouts.py                public callouts and minimap transforms
│   │   ├── derive.py                  k-means site clustering, nearest-callout zones
│   │   ├── validate.py                reconciliation against meta/games.csv
│   │   └── cli.py                     python -m pipeline ingest|derive|callouts|status
│   └── tests/                         extractor on a synthetic feed, reference/k-means,
│                                      assistant loop, grounding, template (DB),
│                                      API contract (DB)
├── frontend/
│   ├── src/app/                       one folder per route (see §7)
│   ├── src/components/                ui/ (shadcn), kit/, shell/, charts/, domain/, views/
│   ├── src/lib/                       api client + generated api-types.ts, queries, scope,
│   │                                  metrics copy, assistant SSE client
│   └── scripts/export-openapi.mjs     dumps FastAPI's OpenAPI for `npm run gen:api`
├── docs/                              schema, architecture, methodology, roadmap, demo, tools,
│                                      submission text
└── scripts/                           db.ps1, fetch_grid_data.py, check_no_data.py,
                                       export_openapi.py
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
| `round` | (game_id, round_number) | winner_team_id, win_type, attacker/defender_team_id, atk/def_loadout, atk/def_buy, first kill player/team/ms, planted, plant_ms, plant_x/y, site |
| `round_player` | (game_id, round_number, player_id) | team_id, side, agent_id, loadout, money, primary_weapon, has_operator, kills, deaths, assists, damage, survived, traded, kast |
| `kill` | `id` (GRID event id) | game_id, round_number, t_ms, killer/victim id and team, killer_side, weapon, is_first_kill, headshot, traded, is_trade, after_plant, killer/victim x/y, killer_zone, victim_zone |
| `ability_cast` | `id` | game_id, round_number, t_ms, phase (buy/live/post_plant/between), player, team, side, agent, ability, slot, in_grid, x/y/z, view_x/y/z, pos_source, pos_quality, zone |
| `map_site` | (map, site) | centroid_x/y, n_plants, label_source (callout/positional) |
| `map_callout` | (map, super_region, region) | x, y (public callout points, same frame as GRID) |
| `map_geometry` | `map` | display_name, minimap transform (multipliers and offsets) |
| `ingest_run` | `id` | started/finished, series_ok/failed, status (ok/partial/derived/aborted), notes |
| `report` | `id` | title, kind, params jsonb, content_md, content jsonb, grounding jsonb, source (ai/template), model, created_at |

Row counts after a full ingest of the 857 series: 2,081 games, 42,547 rounds, 425,470
round-player rows, 297,506 kills and 1,517,162 ability casts. PostgreSQL handles this without
partitioning. A full ingest took about 9 minutes on the development laptop (12 logical cores).

## 4. Pipeline details

- **Streaming:** each `.jsonl.zst` file is decompressed and read line by line, never fully into
  memory. One worker process per series (`ProcessPoolExecutor`) returns records. The parent loads
  them with `COPY` inside one transaction per series, so a re-run deletes that series' rows and
  inserts them again.
- **Source of truth for box scores:** the last full `seriesState` of each game.
- **Event replay** is used only for what snapshots do not hold: kill order, timing and positions,
  first bloods, trades, cast timing, plant position and time, and the economy snapshot at the end
  of freezetime.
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
| `GET /overview` | KPI tiles, map frequency, recent matches, top players, insights |
| `GET /teams`, `GET /teams/{id}` | team list; profile with record, maps, sides, round metrics vs league, economy, comps, roster, form |
| `GET /teams/compare?a=&b=` | side-by-side metrics, map matrix, head-to-head |
| `GET /players`, `GET /players/{id}` | leaderboard; profile with stats, agents, maps, sides, trend, role tendencies |
| `GET /matches`, `GET /matches/{series_id}` | filtered, paged history; series detail |
| `GET /games/{game_id}` | box score, round timeline, kill feed with positions |
| `GET /maps`, `GET /maps/{map}`, `GET /maps/{map}/geometry` | map pool; side balance, sites, win types, teams, agents, zones; plot bounds and callouts |
| `GET /utility`, `GET /utility/positions` | ability usage, timing, won/lost rates, opening sequences; cast points |
| `GET /operator`, `GET /operator/players/{id}`, `GET /operator/kills` | Operator leaderboard, player profile, kill positions |
| `GET /assistant/status` | engine (claude/template), credential source, model, effort, data notice |
| `POST /assistant/run` | scouting report run, streamed as Server-Sent Events (`status`, `tool`, `report`, `error`, `done`) |
| `GET /reports`, `POST /reports` | saved reports list; save a generated report |
| `GET /reports/{id}`, `GET /reports/{id}/markdown`, `DELETE /reports/{id}` | detail, Markdown download, delete |

Read-only analytics handlers are wrapped in `app/cache.py`. Each key includes the latest ingest
run, so a re-ingest invalidates every entry without a manual flush. Server-sent events are
excluded from GZip so they stream without buffering.

## 6. AI Scouting Assistant

Full detail in [METHODOLOGY.md §8](METHODOLOGY.md#8-ai-scouting-assistant).

- **Tool use, not data dumps.** The model gets ten read-only tools that call the same cached
  service functions the UI uses: `find_teams`, `find_players`, `get_team_report`,
  `get_player_report`, `compare_teams`, `get_map_overview`, `get_utility_summary`,
  `get_operator_profile`, `get_recent_matches`, `get_league_overview`. Tool inputs are validated
  with Pydantic before they run.
- **Claude loop** (`claude.py`): a manual tool-use loop on `claude-opus-5-5` with streaming,
  adaptive thinking, configurable effort, prompt caching, and structured outputs (the report JSON
  schema). It handles refusal, max-token and pause stop reasons and has server-side refusal
  fallbacks. The loop stops after 10 turns at most.
- **Report contract:** sections of findings labelled **observation** (with evidence: value and
  sample) or **hypothesis** (for VOD review), plus review areas and data gaps.
- **Grounding check** (`report.py`): every figure in the report is matched against the numbers
  the tools returned, and the result is stored with the report and shown in the UI.
- **Template engine** (`template.py`): without credentials, fixed rules over the same tools
  produce the same report structure, so the feature works offline.
- **Streaming** (`service.py`): the run executes in a worker thread. Progress events stream over
  SSE, and a client disconnect cancels the run.

## 7. Frontend

- Next.js App Router, TypeScript strict, Tailwind 4, shadcn/ui primitives, Recharts.
- Routes: `/` Overview · `/teams` (+ `/teams/[teamId]`, `/teams/compare`) · `/players`
  (+ `/players/[playerId]`) · `/matches` (+ `/matches/[seriesId]`, `/games/[gameId]`) · `/maps`
  (+ `/maps/[map]`) · `/utility` · `/operator` (+ `/operator/[playerId]`) · `/assistant` ·
  `/reports`.
- The global scope (circuit and date range) and page filters live in URL search params, so views
  are shareable and the back button works.
- Data fetching uses a typed client (`npm run gen:api` regenerates `api-types.ts` from FastAPI's
  OpenAPI) with TanStack Query caching. Every view has loading skeletons, empty states and error
  states.
- Map plots are SVG in GRID world coordinates scaled to the plotted data, with public callout
  labels. No game art is bundled.

## 8. Configuration

Backend variables live in the git-ignored `.env` (template: `.env.example`).

| Variable | Default | Used by |
|---|---|---|
| `DATABASE_URL` | written by `scripts/db.ps1 init` | backend, pipeline |
| `STL_DATA_DIR` | `../stl-hackathon-2026-grid-starter` | pipeline |
| `TRADE_WINDOW_MS` | `5000` | pipeline (trade detection) |
| `ANTHROPIC_API_KEY` | unset: uses an `ant auth login` profile if one exists, else template mode | assistant |
| `ASSISTANT_MODEL` | `claude-opus-5-5` | assistant |
| `ASSISTANT_EFFORT` | `high` | assistant |
| `CORS_ORIGINS` | `http://localhost:3000`, `http://127.0.0.1:3000` | backend |
| `PREWARM_CACHE` | `true` | backend (computes the heaviest default views at startup) |
| `MIN_ROUNDS_LEADERBOARD` | `200` | backend (minimum rounds for the overview's top players) |
| `NEXT_PUBLIC_API_URL` (`frontend/.env.local`) | `http://127.0.0.1:8000/api/v1` | frontend |
