# Cloud9 Esports Intelligence: submission text

- **Category:** VALORANT
- **Repository:** [add the public repository URL]
- **Demo video:** [add the public YouTube URL]

## Tagline

VALORANT scouting for coaches, where rates come with their sample size and AI figures are checked.

## The problem

Before a match, a coach has to turn many maps of data into a few decisions: which maps to prepare,
which rounds to review, which player to plan around. Two things get in the way. A percentage from a
handful of rounds looks as convincing as one from hundreds. And an AI summary can state a figure
that nobody can trace.

## What it does

- **Team scouting:** map pool, attack and defense, pistols, economy, compositions and form, plus a
  two-team comparison for match preparation.
- **Player intelligence:** opening duels, KAST, ADR, trades, two headshot measures, and tendencies
  compared with players in the same role. Clutch rates are split from 1v1 to 1v5 and set against the
  league, because the league wins 60.8% of 1v1s but only 4.8% of 1v3s, so one combined rate would
  mislead.
- **Match and map analysis:** round timeline, kill feed with positions, plant sites, post-plant and
  retake rates, and the zones where fights happen.
- **Utility analytics:** what is cast, when and from where, in won and lost rounds, plus a team's
  recurring opening sequences.
- **Operator profiler:** who buys it, how those rounds go, when the kills come, and from which zones.
- **AI Scouting Assistant:** opponent, player and matchup reports, and free-form questions. Each
  finding is labelled as an *observation*, with its evidence and sample size, or as a *hypothesis*
  to check on video.

## Example scouting insight

In the demonstrated scope, NRG won 8.5% of eco/semi-eco rounds versus 16.0% for the league (82 NRG rounds). Cloud9 can review those low-buy rounds on VOD before forming a plan. This is a descriptive flag, not proof of a cause.

## Visual tactical example: NRG on Ascent

With the default scope (All, all events, maps and dates, invalid games off) and NRG selected, the Operator Profiler shows an Operator in 32% of 57 Ascent team-rounds, compared with 13% of 1,026 NRG team-rounds across maps. Those 57 rounds come from only 3 maps. Presence means at least one Operator at the end of the buy phase, not a tracked hold or a prediction.

![NRG Operator presence by map](screenshots/nrg-operator-ascent.png)

In the Ascent kill-position view across both sides, Mid Cubby accounts for 3 of 14 displayed Operator kills (21.4%); all three were first kills. This is a small, kill-conditioned sample: it does not show every hold or prove a recurring setup.

![NRG Operator kill positions on Ascent](screenshots/nrg-ascent-operator-zones.png)

Cloud9 can prioritize reviewing those Ascent Operator rounds and Mid Cubby first-kill VODs, checking side, patch and timing before preparing a counter.

## How it works

- **Pipeline:** a streaming Python parser loads all 857 VALORANT series from the hackathon's GRID
  data into PostgreSQL: 2,081 maps, 42,547 rounds and 297,506 kills. Nine checks test the database
  for consistency and against the official metadata.
- **API:** FastAPI computes every metric with SQL, pandas and NumPy.
- **Interface:** Next.js, React and Recharts. One scope bar filters every page by circuit, event,
  map and date.
- **Assistant:** Claude never sees the raw data. It calls ten read-only tools that return the same
  statistics as the interface. Without an API key, an offline template engine writes team, player
  and matchup reports from fixed rules.

## Methodology

- Rates are shown with the number of rounds or maps behind them.
- A team strength or weakness is flagged only when its 90% Wilson interval excludes the league rate
  and the sample is at least 20 rounds.
- Player tendencies need at least 100 rounds and a 15% difference from the role average.
- After each AI report, its figures are compared with the values the tools returned, and those that
  do not match are listed. Whole numbers up to 10 are skipped, because they match too easily.

Every definition, rule and limit is in [METHODOLOGY.md](METHODOLOGY.md).

## JetBrains tools

- **PyCharm:** ran the backend test suite (45 tests passed) and the API server, paused a live
  request in the debugger to inspect its filters, and checked the loaded row counts with SQL in the
  Database tool.
- **WebStorm:** ran the frontend development server, the TypeScript check and ESLint.
- **Junie, in WebStorm:** wrote the clutch-rate feature from a [written prompt](prompts/junie-clutch-rate.md):
  the calculation, the API field, the player-page panel, the tests and the method notes. Its results
  were then compared with a separate calculation, and all 811 players matched. The backend suite now
  has 58 tests.

The evidence, and the other tools used, including for implementation, are in
[JETBRAINS.md](JETBRAINS.md).

## Known limits

- The data has no ability landing spots, voice comms or bomb-site labels. Sites and zones are
  inferred from public map callouts, and the interface says so.
- Statistical flags show where to look. They do not prove a cause.
- The AI check covers figures, not the wording around them.

## Running it

The match data cannot be published with the code, so there is no public live version. To run the app
locally, follow the [quick start](../README.md#quick-start) with your own copy of the hackathon data.
No API key is needed for the offline assistant.

## What is next

Trends by game patch and a round replay view.

## Built with

Python, FastAPI, Pydantic, SQLAlchemy, PostgreSQL, pandas, NumPy, TypeScript, Next.js, React,
Tailwind CSS, shadcn/ui, Recharts, TanStack Query, Claude (Anthropic API), PyCharm, WebStorm, Junie
