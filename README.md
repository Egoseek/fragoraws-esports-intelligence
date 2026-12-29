# Fragora WS

**Find your next VALORANT opponent's weak spots, and see how sure the data is.**

A match-preparation tool for professional coaches, built on the official GRID data for the Cloud9 ×
JetBrains hackathon *Sky's The Limit 2026*. Pick the next opponent. The app shows what they do better
and worse than other teams, on which maps, how many rounds each claim rests on, and which rounds to
watch before the match.

**Try it in your browser: https://fragora-ws.vercel.app** (a public demo with invented teams. Its AI opens with
an access code, [here is why](#public-demo)).

**Watch the demo video (2:54): https://youtu.be/m-bPhU0Gkac** (the app with the official GRID data).

It holds all 857 VALORANT series of the hackathon data (160 teams, 2,081 maps, 42,547 rounds), among
them both Cloud9 teams: **Cloud9** (VCT Americas, January to August 2025) and **Cloud9 GC** (Game
Changers, July to September 2026). The 98 maps that GRID marks invalid are left out unless you switch
them on, so the Overview page shows 817 series and 1,983 maps.

![Match Prep: Cloud9 against NRG](docs/screenshots/match-prep.png)

## One example: Cloud9 against NRG

This is what the Match Prep page says about the two teams' 2025 VCT season:

| Read | Behind it |
|---|---|
| NRG defends better than the average VCT team. *Hypothesis:* that defense may hold against Cloud9, so prepare more than one way onto each site. | NRG won 54.3% of 497 defense rounds. VCT average: 49.1%. |
| With a full buy, Cloud9 loses to low buys more often than other teams do, and NRG's own low buys are weak as well. The two flags work against each other. *Hypothesis:* the rounds that Cloud9 lost may show the most. | Cloud9 won 70.0% of its 50 full buys against a low buy (average 80.1%). NRG won 8.5% of its 82 low-buy rounds (average 16.7%). |
| Corrode is the only map where the page names a stronger team. | NRG won 64.2% of 81 rounds there, Cloud9 41.0% of 61. On Bind, Cloud9 won 26 of 31 rounds, but on only 2 maps, so there is no verdict. |
| The other eight situations: no clear edge. | The page says so instead of inventing one. |

These are 20 comparisons at 90% confidence, so about two flags can be chance. Each one says where to
look, not what will happen. Every situation leads to the rounds behind it: the 15 full buys that Cloud9
lost to a low buy are one click away, each with its kill feed. That page also splits the rate by side and
shows where to start: on attack, Cloud9 won 63.9% of 36 such rounds (average 79.4%). On defense it won 12
of 14, too few rounds to judge.

## What it does

| Area | What a coach gets |
|---|---|
| **Start page** | "Who do you play next?" Pick an opponent for either Cloud9 team, and Match Prep opens. Below it: Cloud9's clear strengths and weaknesses, the first kills of its latest match drawn on the map, and all teams at a glance. |
| **Match Prep** | Two teams on one page: ten situations where their habits meet, the maps, the sites, both line-ups with the players to plan for, compositions, Operator use, earlier meetings, and the rounds to watch. The short version can be saved as a picture, and everything as a PDF or on paper. |
| **AI match analysis** | Pick any two teams and click **Generate analysis**. They face each other, and between them a robot analyst takes their data in its hands, compares it and lets the result go. It works through eight steps, from every round they played to 10,000 simulated matches between them. The answer is a chance to win, the likely scores and the best maps. It can be saved or copied as a picture, saved as a PDF, or printed. |
| **Team scouting** | Record, map pool, attack and defense, pistols, economy, post-plant rounds and retakes, compositions, roster and form. Strengths and weaknesses are flagged only when a statistical test supports them. Any two teams can be compared, and each gap is called clear only when it passes such a test. |
| **Rounds behind a number** | Thirteen team percentages open the list of rounds they were counted from, to check them or to build a video list. Rates that cover both sides are also split into attack and defense. |
| **Player intelligence** | K/D, ADR, KAST, opening duels, trades, two headshot rates, clutch rates from 1v1 to 1v5, agents, maps, sides, form, and tendencies compared with players in the same role. |
| **Match analysis** | Match history with filters, series pages, and every map round by round: the lead, both loadouts, who won and how, the first kill and the plant. Any round can be played back on the map, kill by kill. |
| **Map analytics** | Side balance, how rounds end, plant sites and how often the attack wins after a plant, team rankings, agents, and fight zones drawn on the shape of the map. |
| **Utility analytics** | Ability use per round, before and after the plant, in won and lost rounds, recurring opening sequences, and where players stand when they use it. |
| **Operator profiler** | Who uses an Operator, on which maps and sides, how those rounds go, when the kills come and from which zones. |
| **Scouting Desk** | Opponent, player and matchup reports, and answers to your own questions. Each finding is an *observation* with evidence and sample size, or a *hypothesis* to check on video. While a report is made, the screen works through its data like the match analysis does, and then shows the sentences as they are written. It always says who writes: the AI, with the robot, or the offline rules, where thin lines of light run through a ring instead. |
| **Reports & Settings** | Your saved reports: open them again, save or copy them as a picture, save them as a PDF, print them, or take the text. Data coverage per event, and the test of our own flags (see below). |

The filters for circuit, event, map and dates apply to every analysis page and are kept in the
address, so any view can be bookmarked or sent to a colleague.

## Honest by design

- **Sample sizes travel with every rate**, and the important ones also show their 90% interval.
- **"Strength" and "weakness" mean something.** A team metric is flagged only when its 90% interval
  excludes the average of the team's own circuit. The interval is widened, because rounds of the same
  map are not independent.
- **We tested our own flags.** For the 62 teams with at least 20 maps, we set the flags on the earlier
  half of their maps and then looked at the later half. 74% of the flagged gaps still pointed the same
  way, against 53% of the gaps that were not flagged. About half of a flagged gap was left. The Reports
  page shows this test.
- **The chance to win is tested, too.** The match analysis is a rating model, not a language model. It had to call
  629 past matches, each from earlier results only. On average it gave the favorite 73%, and the favorite won
  74%. It does not pick winners better than a simple rule does, and
  [the method](docs/METHODOLOGY.md#9-match-simulation) says so. What it adds is a percentage that means what it says.
- **Observations and hypotheses are never mixed.** What the data shows is labeled as an observation.
  What it could mean is labeled as a hypothesis, to be checked on video.
- **Unavailable means unavailable.** The feed has no map picks and bans, no utility landing spots, no
  voice comms and no bomb-site labels. The app says so. Sites and zones are inferred from public
  callouts, and the pages say that too.
- **The AI's figures are checked.** The AI reads the data only through ten read-only tools. After each
  report, every figure except whole numbers up to 10 is compared with what the tools returned, and every
  evidence value with a sample size must stand next to it there. What does not match is listed. The check
  covers numbers, not the wording around them, so read the evidence before you act on a finding. Without
  credentials, fixed rules write the same kind of report offline, without AI.

Definitions, rules and limits of every number: [docs/METHODOLOGY.md](docs/METHODOLOGY.md).

## Design: two halves of a scoreboard

Every page opens like the score graphic of a broadcast: two flat halves that meet at a seam. On the left is the
team or player you look at. On the right is what they are measured against: the opponent, the average, or an
open question. The charts below hang on the same seam, so there is one way of reading for the whole app. When
you scroll, the board closes to a thin bar, and the names stay in view.

- **Full color is earned.** Where the app judges a difference, between two teams or to an average, a bar is
  bright only when the test calls the difference clear. Otherwise it is dim or hollow. Dashed means too few
  rounds, or a hypothesis.
- **Color never stands alone.** Blue is our team, orange is the opponent, gray is an average. Green, red and
  amber are kept for results, verdicts and warnings, always with a sign or a word.
- **The maps are drawn from the data.** Their outlines come from logged positions, so no game art is used.
- **It fits the way coaches work:** on a laptop, on a phone, and on paper. In Match Prep, in every report and in the
  match analysis, one button opens a window with two sheets: a dark picture for the team chat, and white pages for a
  PDF or the printer. Both are drawn in the browser, nothing is uploaded. A match plan can also be downloaded as
  Markdown text, to paste into a document.
- **Movement explains.** A clicked name flies to the board of the next page, and each section opens when you scroll
  to it. In the analyses, the points of light are real rounds, kills and deaths, or simulated matches. Readers who ask
  their system for less motion get none.
- **The robot shows the real work.** Its hands, its eyes and the display on its chest follow the same run as the list
  of steps. It gives a percentage only where something can be counted, stands still in a pause, and never says "done"
  before the result is there. Its sound follows the same run: it goes with the hands, lasts as long as the work, and the
  two last notes come once, when the result is ready. The button next to "Close" turns the sound off. Without work, the
  robot waits calmly and silently: it breathes, looks around and moves its fingers.
- **A season style, if you like.** Winter, Christmas and New Year in one look, with snow, lights, a village and the
  countdown. The snowflake next to the search turns it on and off. It changes no number and is never printed.

## Screenshots

![AI match analysis, first step: the robot holds the data of Cloud9 and NRG while every round is read](docs/screenshots/match-analysis-rounds.png)

AI match analysis, the first step: every round of Cloud9 and NRG is read, map by map. The robot's eye says how much of
it is done.

![AI match analysis: Cloud9 against NRG after 10,000 simulated matches](docs/screenshots/match-analysis.png)

The result: each square on the board is one of 10,000 simulated matches between Cloud9 and NRG.

| | |
|---|---|
| ![Start page: Cloud9 on the left, the question who to play next on the right](docs/screenshots/overview.png) Start page: "Who do you play next?" | ![Team profile](docs/screenshots/team-profile.png) Team profile: NRG |
| ![Team comparison](docs/screenshots/team-compare.png) Team comparison | ![Rounds behind a number](docs/screenshots/rounds.png) Rounds behind a number |
| ![Player profile](docs/screenshots/player-profile.png) Player profile: mada next to the other Duelists | ![Clutch rates from 1v1 to 1v5](docs/screenshots/player-clutches.png) Clutch rates by situation, a feature written by Junie, here in the app's new look |
| ![Match analysis](docs/screenshots/game.png) One map, round by round | ![Map analytics](docs/screenshots/map-detail.png) Map analytics: where fights happen on Haven |
| ![Utility analytics](docs/screenshots/utility.png) Utility analytics | ![Operator profiler](docs/screenshots/operator.png) Operator profiler |
| ![A report of the Scouting Desk](docs/screenshots/assistant.png) Matchup report written by the AI, with its figure check | ![Reports and settings](docs/screenshots/reports.png) Reports & Settings |
| ![Player report in progress: the robot compares, and the weapons of mada are counted](docs/screenshots/report-analysis.png) While a report is made, the screen works through its data. Here: the weapons of mada, with the last number still counting up | ![The Scouting Desk with snow, lights and a village](docs/screenshots/season.png) The season style, off until you turn it on |

## Quick start

You need Python 3.14+, Node.js 22.13+ and PostgreSQL 16+ (developed on Python 3.15, Node.js 26 and
PostgreSQL 18). Commands are for Windows PowerShell. On macOS or Linux, use
`source .venv/bin/activate` and your own PostgreSQL.

```powershell
git clone https://github.com/Egoseek/fragoraws-esports-intelligence
cd fragoraws-esports-intelligence
```

### 1. Database

```powershell
./scripts/db.ps1 init     # first time only: creates and starts the database in .local/ (git-ignored), writes .env
./scripts/db.ps1 start    # every later time, for example after a restart of the PC (not right after init)
```

The script uses PostgreSQL programs that are already on your machine; it does not download them. If
it cannot find `pg_ctl.exe`, set `PG_BIN` to the folder that contains it. With an existing PostgreSQL
server, create an empty database instead and copy `.env.example` to `.env` with your `DATABASE_URL`.

### 2. Backend

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -e ".[dev]"
alembic upgrade head
```

### 3. Data: choose one

**A. Sample data, for a first look.** The match data is licensed for the hackathon and is not in this
repository. This command fills the database with invented teams, players, maps and results instead, so
that every page can be tried. A banner on every page says that the data is fictional.

```powershell
python -m pipeline sample
```

**B. The GRID data.** It must live **next to** this project, never inside it, and needs about 1 GB, plus
1.4 GB for the database. Clone the
[official starter repository](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter) there
(the folders `meta`, `val` and `val-ability-supplements` are enough), or use the bundled downloader,
which needs no git.

```
projects/
├── fragoraws-esports-intelligence/   ← this repository
└── stl-hackathon-2026-grid-starter/  ← GRID data (default STL_DATA_DIR)
```

```powershell
python ../scripts/fetch_grid_data.py  # only if you did not clone the starter repository
python -m pipeline ingest             # all 857 series, about 10 minutes on a 12-thread laptop
python -m pipeline callouts           # public map callouts → named sites and zones
python -m pipeline.validate           # 11 checks, 3 of them against GRID's own results
```

### 4. Start the app

```powershell
# terminal 1, in backend/ with the environment active
uvicorn app.main:app --host 127.0.0.1 --port 8000      # API documentation at /docs
# terminal 2, in frontend/
npm install
npm run build
npm run start                                          # http://127.0.0.1:3000
```

For development, use `npm run dev` instead of the last two commands.

### 5. The AI of the Scouting Desk (optional)

Without credentials, the Scouting Desk uses fixed rules, offline. They write team, player and matchup reports; your
own questions need the AI. The app calls the other engine just "AI". Behind it is Claude (`claude-opus-5-5`) from
Anthropic. To connect it, sign in and restart the API:

```powershell
ant auth login   # or set ANTHROPIC_API_KEY in .env
```

`ASSISTANT_MODEL` and `ASSISTANT_EFFORT` in `.env` tune the model. A run with AI sends Anthropic your
question and the aggregated statistics returned by the tools (rates, counts, names), never raw data
files. The data license requires that, where an AI provider offers an option to exclude your inputs from
training or retention, you enable it. Check your account settings before the first run.

## Public demo

The real match data may not be put on an open website. So the [public demo](https://fragora-ws.vercel.app) is the same app
with invented teams, players and matches, the ones that `python -m pipeline sample` writes, and a banner on every page
says so. Nobody can save or delete anything there.

The offline rules write reports for everybody. Every AI report costs the owner of the demo money, so the AI has two
locks: an access code, and a fixed number of AI reports for all visitors together. Judges find the code in the testing
instructions of our submission.

[vercel.json](vercel.json) describes it for Vercel: the website and the API in one project, next to an empty PostgreSQL
database (`DATABASE_URL`). Every build runs `python -m pipeline demo`. This creates the tables, the matches and three
example reports, and it stops if the database holds a real match. The details are in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#9-public-demo).

## Tests and checks

```powershell
cd backend;  pytest                       # 303 tests; those that need a database are skipped without one
cd backend;  ruff check .
cd frontend; npm run typecheck; npm run lint
cd frontend; npm test                     # 98 tests: analyses, robot, sound, stopping the AI, lost connection (Node.js 22.18+)
python scripts/check_no_data.py           # run before every commit (see below)
```

The same checks run on GitHub for every push, on the sample data
([.github/workflows/ci.yml](.github/workflows/ci.yml)).

## Data license and repository safety

- The GRID data, and anything built from it that contains it (decompressed feeds, CSV extracts, the
  database, caches), **must never be committed or uploaded**. `.gitignore` covers the data formats and
  `.local/`, but check every commit:

  ```powershell
  git diff --cached --name-only
  python scripts/check_no_data.py      # blocks data files, extracts, exported reports and plans, .env files
  ```

- Code, charts, screenshots and aggregate results may be committed (GRID starter README).
- Do **not** put the app with the real data on a public address. The license lets you show results to
  the judges and organizers and at hackathon events, but not publish derived datasets. The
  [public demo](#public-demo) holds invented matches only.
- Use of the data ends with the hackathon. Do not use it commercially or to train models that outlive
  the event.

## JetBrains tools

PyCharm was used to run the API and the backend tests, debug a live request, and check the database
with SQL. WebStorm was used to run the frontend, the TypeScript check and ESLint. Junie, in
JetBrains Air inside WebStorm, wrote two features: the clutch rates, and the download of a match plan as Markdown. The run
configurations are in the `.idea` folders, and Junie's plan is in `.junie`. The full record, with screenshots and the
other tools used, is in [docs/JETBRAINS.md](docs/JETBRAINS.md). How Junie's two features came about, from the task to the
corrections, is a story of its own: [AI_SHOWCASE.md](AI_SHOWCASE.md).

## Documentation

| Document | Contents |
|---|---|
| [docs/METHODOLOGY.md](docs/METHODOLOGY.md) | Every metric, statistical rule, inference, simulation and check, with their limits |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design, database, pipeline, API, Scouting Desk, configuration, public demo |
| [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md) | What the GRID feed contains and which features it can support |
| [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) | The script of the demo video, and a walkthrough for showing the app live |
| [AI_SHOWCASE.md](AI_SHOWCASE.md) | The story of the two features that Junie wrote: task, plan, check, corrections, and what we learned |
| [docs/JETBRAINS.md](docs/JETBRAINS.md) | JetBrains tools used, with evidence, and the other tools used |
| [docs/AI_WORKFLOW.md](docs/AI_WORKFLOW.md) | How AI tools were used, how their work was checked, and what that caught |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Scope, phases, risks |

## Tech stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui, Recharts,
  TanStack Query; API types generated from OpenAPI.
- **Backend:** FastAPI, Pydantic 2, SQLAlchemy 2, Alembic, PostgreSQL, pandas, NumPy.
- **Pipeline:** streaming zstd parser with a process pool, `COPY` loading, k-means site inference.
- **AI:** Anthropic Python SDK. Claude Opus 5.5 with tool use, structured outputs, streaming, prompt
  caching and refusal fallbacks.

## License

Code: [MIT](LICENSE). The match data is provided by GRID. It is **not** part of this repository and
is governed by its own hackathon license. VALORANT is a trademark of Riot Games, Inc. This is an
independent hackathon entry, not affiliated with or endorsed by Riot Games, Cloud9, JetBrains or
GRID. Copyright and trademark details are in [NOTICE.md](NOTICE.md).
