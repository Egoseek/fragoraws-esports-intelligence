# Fragora WS: submission text

- **Category:** VALORANT
- **Live demo:** https://fragora-ws.vercel.app (invented teams and matches, see [Running it](#running-it))
- **Repository:** https://github.com/Egoseek/fragoraws-esports-intelligence
- **Demo video:** https://youtu.be/m-bPhU0Gkac
- **Story for the bonus prize:** [How Junie wrote two features that a coach can trust](../AI_SHOWCASE.md)

## Tagline

Find your next VALORANT opponent's weak spots, and see how sure the data is.

## The problem

Before a match, a coach has to turn many maps of data into a few decisions: which maps to prepare,
which rounds to review, which player to plan around. Two things get in the way. A percentage from a
handful of rounds looks as convincing as one from hundreds. And an AI summary can state a figure
that nobody can trace.

## The solution

Pick the next opponent, and **Match Prep** puts both teams on one page: where their habits meet, which
maps differ, who to plan for, and which rounds to watch. Every claim shows how many rounds it rests
on. Where the data cannot tell the teams apart, the page says "no clear edge". It can be printed for
the team meeting, sent to the team chat as a picture, or downloaded as Markdown text.

It covers both Cloud9 teams in the GRID data: Cloud9 (VCT Americas, January to August 2025) and
Cloud9 GC (Game Changers, July to September 2026).

## Example: Cloud9 against NRG

From the two teams' 2025 VCT season:

![Match Prep: Cloud9 against NRG](screenshots/match-prep.png)

- **NRG defends better than average.** NRG won 54.3% of 497 defense rounds; the VCT average is 49.1%.
  Hypothesis: prepare more than one way onto each site.
- **Low-buy rounds are not free.** NRG won only 8.5% of its 82 low-buy rounds (average 16.7%). But
  Cloud9 won only 70.0% of its 50 full buys against a low buy (average 80.1%). The 15 it lost are one
  click away, each with its kill feed. The same page shows where to start: on attack, Cloud9 won 63.9%
  of 36 such rounds (average 79.4%). On defense it won 12 of 14, too few rounds to judge.
- **Corrode is NRG's map.** NRG won 64.2% of 81 rounds there, Cloud9 41.0% of 61. No other map gets a
  verdict: Cloud9's 26 of 31 rounds on Bind come from only 2 maps.

The rates are facts from the data. What to do about them is marked as a hypothesis in the app, to be
checked on video. These are 20 comparisons at 90% confidence, so about two flags can be chance. Each one
says where to look, not what will happen.

## What it does

- **Match Prep:** ten situations where two teams' habits meet, maps, sites, line-ups, compositions,
  Operator use, earlier meetings, and the rounds to watch.
- **AI match analysis:** pick any two teams and start it with one click. They face each other, and between them a robot
  analyst takes their data in its hands, compares it and lets the result go. It works through eight steps: rounds,
  situations, profiles, players, maps, form, 10,000 simulated matches, result. Each point of light is a real round or a
  simulated match. The result can be saved as a picture for the team chat or as a PDF.
- **Team scouting:** map pool, attack and defense, pistols, economy, compositions and form, plus a
  comparison of any two teams. Thirteen team percentages open the list of rounds behind them.
- **Player intelligence:** opening duels, KAST, ADR, trades, two headshot rates, and tendencies compared
  with players in the same role. Clutch rates are split from 1v1 to 1v5, because VCT players win about
  21% of 1v2s but only 5% of 1v3s, so one combined rate would mislead.
- **Match and map analysis:** every map round by round (the lead, both loadouts, the winner, the first kill and
  the plant), and a playback of each round's kills on the map. Then plant sites, how often the attack wins
  after a plant, and the zones where fights happen, drawn on the shape of the map.
- **Utility analytics:** what is used, when and from where, in won and lost rounds, plus a team's
  recurring opening sequences.
- **Operator profiler:** who uses one, how those rounds go, when the kills come, and from which zones.
- **Scouting Desk:** opponent, player and matchup reports, and free-form questions. Each
  finding is labeled as an *observation*, with its evidence and sample size, or as a *hypothesis*
  to check on video. While a report is made, the screen works through its data like the match analysis does:
  rounds, players, maps, form. Then the sentences appear as they are written. The robot works only for the AI. When
  the offline rules write, thin lines of light run through a ring instead.

![AI match analysis, first step: the robot holds the data of Cloud9 and NRG while every round is read](screenshots/match-analysis-rounds.png)

![Player report in progress: the robot compares, and the weapons of NRG's mada are counted](screenshots/report-analysis.png)

## Design: two halves of a scoreboard

A coach has a few minutes before a meeting, so every page answers in the same way. It opens like the score
graphic of a broadcast: two flat halves that meet at a seam. On the left is the team or player you look at, on
the right what they are measured against: the opponent, the average, or the open question "Who do you play
next?". The charts below hang on the same seam. When you scroll, the board closes to a thin bar, and the names
stay in view.

- **Full color is earned.** Where the app judges a difference, between two teams or to an average, a bar is
  bright only when the test calls the difference clear. Otherwise it is dim or hollow, and dashed means too few
  rounds. So a page shows how sure it is before you read a number.
- **The answer comes first.** In the picture of Match Prep above, the board says "No clear edge" for Cloud9 and "Edge on
  Corrode and on defense" for NRG. The reasons, the counts and the rounds to watch stand below it.
- **The maps are drawn from the data.** Their outlines come from logged positions, so no game art is used.
- **It fits the way coaches work:** on a laptop, on a phone, and on paper. In Match Prep, in every report and in the
  match analysis, one button opens a window with two sheets: a dark picture for the team chat, and white pages for a
  PDF or the printer.
- **Movement explains.** A clicked name flies to the board of the next page, and each section opens when you scroll to
  it. In the match analysis, the points that were rounds become the simulated matches, and then the board whose seam is
  the chance to win.
- **The robot shows the real work.** Its hands, its eyes and the display on its chest follow the same run as the list of
  steps. It gives a percentage only where something can be counted, so there is none while an AI writes. It never says
  "done" before the result is there. Its sound follows the same run, and one click turns it off.

![AI match analysis: Cloud9 against NRG after 10,000 simulated matches](screenshots/match-analysis.png)

## How sure is it?

A number colored green or red does not say how sure it is. This app measures it.

- A team strength or weakness is flagged only when its 90% interval excludes the average of the team's
  own circuit. Rounds of one map share the opponent and the day, so the intervals are widened by a factor
  that is measured for each metric.
- **The flags were tested.** For the 62 teams with at least 20 maps, the flags were set on the earlier
  half of their maps and checked on the later half: 74% of the flagged gaps still pointed the same way,
  against 53% of the gaps that were not flagged. About half of a flagged gap was left. The app shows this
  test next to its advice.
- After each AI report, the figures are compared with the values the tools returned, and every evidence
  value with a sample size must stand next to it there. What does not match is listed.

Every definition, rule and limit is in [METHODOLOGY.md](METHODOLOGY.md).

## Methodology write-up

*Our approach, and how the tool solves the problem of the category.*

**The problem of the category.** Coaches in VALORANT and Game Changers have to scout an opponent before a match. The
data is there, but it does not say which number to trust, or which of many hundred rounds to watch first.

**The approach**

1. **Count events.** A parser reads the GRID feed of all 857 series and stores each round with its kills, plants, ability
   uses and economy. The statistics are counted from these rows, so a percentage can open the rounds behind it.
2. **Compare with the right average.** A team is compared with its own circuit, and the habits of a player with players in
   the same role.
3. **Judge only what is clear.** A difference between teams gets full color and a word only when a statistical test supports
   it. Otherwise the page says "no clear edge" or "too few rounds".
4. **Test the advice.** The flags were checked on later matches, and the match simulation on 629 past ones.
5. **Keep facts apart from ideas.** What the data shows is an *observation*. What it may mean is a *hypothesis*, to be
   checked on video. After every AI report, the figures are compared with the data.

**How this solves it.** A coach picks the next opponent, and Match Prep shows where the habits of the two teams meet, who to
plan for, and which rounds to watch. Both blueprints of the category are part of the app. The *Utility analytics* show what
a team uses, when and from where. The *Operator profiler* shows who uses an Operator, on which maps, when the kills come and
how those rounds go. So the preparation starts with a short list of rounds, not with a table.

## Visual tactical example: NRG on Ascent

With NRG selected, the Operator Profiler shows an Operator in 18 of NRG's 57 rounds on Ascent
(32%), against 13% over all its maps. Part of that is the map: VCT teams hold one in 22% of their Ascent
rounds.

![NRG Operator use by map](screenshots/nrg-operator-ascent.png)

Mid Cubby accounts for 3 of the 14 Operator kills on Ascent, and all three were first kills.

![NRG Operator kill positions on Ascent](screenshots/nrg-ascent-operator-zones.png)

These are 3 maps and 14 kills: enough to choose which rounds to watch, not enough to prove a habit.
Cloud9 can start with those Operator rounds and the Mid Cubby first kills, checking side, patch and
timing before preparing a counter.

## How it works

- **Pipeline:** a streaming Python parser loads all 857 VALORANT series from the hackathon's GRID
  data into PostgreSQL: 2,081 maps, 42,547 rounds and 297,506 kills (98 maps that GRID marks invalid are
  left out of the statistics by default). Eleven checks test the database for consistency and against
  GRID's own results.
- **API:** FastAPI computes every metric with SQL, pandas and NumPy.
- **Simulation:** a rating model of every round of a circuit (NumPy). It plays 10,000 matches round by round, and
  it is not a language model.
- **Interface:** Next.js, React and Recharts. Circuit, event, map and date filters apply to every
  analysis page and are kept in the address, so a view can be sent to a colleague.
- **Assistant:** Claude never sees the raw data. It calls ten read-only tools that return the same
  statistics as the interface. Without an API key, fixed rules write team, player and matchup
  reports offline.

## What was hard

- **The feed keeps logging after a round is decided.** 1,602 of the 27,701 plants logged for a player
  came when the round was already won, and in 96 games plants are logged on the team instead. The first
  version counted the former and missed the latter, so post-plant and retake rates were wrong. A review
  of our own results found it. The parser was corrected, all 857 series were loaded again, and two new
  checks fail if it ever comes back.
- **Rounds are not independent.** With ordinary confidence intervals, two halves of the same team's maps
  looked "different" in 16% of cases instead of 10%. With the measured correction it is 9.5%.
- **A percentage that means what it says.** Anyone can print "55%". So the simulation had to call 629 past matches,
  each from earlier results only: on average it gave the favorite 73%, and the favorite won 74%. The test also
  showed a limit. It does not pick winners better than a simple rule does, and our documents say so.
- **No site labels.** The data does not say whether a plant was on A or B. We group the plant positions
  by the known number of sites per map (28 on 13 maps), and each group lies next to a different public
  site callout.
- **Size.** The VALORANT feeds are about 160 GB uncompressed. They are read as a stream by a pool of
  worker processes, and loaded in about ten minutes on a laptop.

## Working with AI tools

Most of the code was written with AI tools, so its results had to pass separate checks: comparisons with
GRID's own results, second calculations, and reviewers who were told to disprove them. How that worked,
and what it caught, is a short story of its own: [AI_WORKFLOW.md](AI_WORKFLOW.md).

The robot analyst and its sound were made with ChatGPT. The app ties both to the real run of an analysis. Claude Code
added the calm movement in which the robot waits for work.

Claude Code also recorded the demo video from the running app and cut it. The speaker is an AI voice from ElevenLabs.

## JetBrains tools

- **PyCharm:** ran the backend test suite and the API server, paused a live request in the debugger to
  inspect its filters, and checked the loaded row counts with SQL in the Database tool.
- **WebStorm:** ran the frontend development server, the TypeScript check and ESLint.
- **Junie, in JetBrains Air inside WebStorm:** wrote two features, each from a written task.
  - The clutch rates ([task](prompts/junie-clutch-rate.md)): the calculation, the API field, the player-page panel,
    the tests and the method notes. The result was compared with a separate calculation for all 811 players who had
    at least one clutch situation, and every count matched. That comparison is now part of the test suite.
  - The match plan as a Markdown download ([task](prompts/junie-match-plan-export.md),
    [Junie's plan](../.junie/plans/prep-markdown-export.md)): the text, the API route, the button, the tests, and a rule
    that keeps exported plans out of the repository. A second version made 138 plans from the real data for comparison:
    every number was right. The review found three mistakes in the layout, and
    [Junie corrected them](prompts/junie-match-plan-fixes.md).

![Clutch rates of Cloud9's mitch, from 1v1 to 1v5](screenshots/player-clutches.png)

These are the clutches of Cloud9's mitch (left) next to the VCT average (right): above average in 1v2s, no
clear difference in 1v1s and 1v3s, and no verdict on 1v4s and 1v5s, because almost nobody wins those. The panel
got the app's new look later. The calculation is Junie's, with the changes listed in the record below.

The project settings and run configurations of both IDEs are in the repository (`.idea`, `backend/.idea`,
`frontend/.idea`). The record with the evidence, and the other tools used, including for implementation, are in
[JETBRAINS.md](JETBRAINS.md). The story of both features, with what went wrong and what we learned, is in
[AI_SHOWCASE.md](../AI_SHOWCASE.md).

## Known limits

- The VCT data ends on 31 August 2025, so line-ups may have changed since. The app shows the date of each
  team's last match.
- The data has no map picks and bans, ability landing spots, voice comms or bomb-site labels. Sites and
  zones are inferred from public map callouts, and the interface says so.
- Statistical flags show where to look. They do not prove a cause.
- The match simulation knows results, not line-ups, picks and bans or patches. It gives no percentage for teams of
  different circuits, because they never meet in the data.
- The AI check covers figures, not the wording around them.

## Running it

**Live demo:** https://fragora-ws.vercel.app (free, no account needed). The GRID data may not be published, so the demo is
the same app with invented teams, players and matches, and a banner on every page says so. The offline rules write reports
for everybody. The AI opens with an access code, because every AI report costs money. The code is in our testing
instructions. The video shows the app with the real data.

Two ways to run the app locally, both in the [quick start](../README.md#quick-start):

- **With sample data:** one command fills the database with invented teams, players, maps and results.
  Every page works, and a banner says that the data is fictional.
- **With the GRID data:** with your own copy of the hackathon data, the full import takes about ten
  minutes.

No API key is needed for the offline rules.

## What is next

Trends by game patch. And a fuller replay: the playback shows the kills and the plant of a round today, and could
also show how the players move in between.

## Built with

Python, FastAPI, Pydantic, SQLAlchemy, PostgreSQL, pandas, NumPy, TypeScript, Next.js, React,
Tailwind CSS, shadcn/ui, Recharts, TanStack Query, Claude (Anthropic API), PyCharm, WebStorm, JetBrains Air, Junie
