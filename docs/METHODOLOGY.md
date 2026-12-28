# Methodology

How every number in Fragora WS is computed, what it can and cannot tell a coach,
and where the statements in the reports come from. Code references point at the single place each
definition lives, so a reviewer can check that the document and the implementation agree.

## 1. Source data and scope

- **Input:** the Sky's The Limit 2026 GRID VALORANT corpus (series event feeds, `meta/*.csv`,
  and the ability-position supplement). It is read from `STL_DATA_DIR` and never copied into this
  repository.
- **Box scores** (kills, deaths, assists, damage) come from the last full `seriesState` of each
  game. **Event replay** supplies what snapshots lack: kill order, timing and positions, first
  kills, trades, plant time and position, and the economy at the end of the buy phase
  (`backend/pipeline/extract.py`).
- **Void rounds** are rounds with no winner, usually remade after a technical stop. They are
  dropped from every table. In games that have one, player totals are rebuilt from the rounds
  that were kept.
- **A round counts until it is decided.** GRID's `team-won-round` event comes about 7 seconds
  (median) before the round ends. Players keep planting, shooting and casting in between, and none
  of it can change the result. So a plant, a first kill, an ability use or the start of a clutch
  counts only up to that moment. Kills, deaths and damage stay in the box score as GRID counts them;
  0.7% of the kills come after the decision. This matters: 1,602 of the 27,701 plants that the feed
  logs on a player in valid games came after the round was already won, usually after the last defender
  had died.
- **Plants the feed logs on the team.** In 96 games, 507 of the 26,606 plants carry no player and
  appear as a team event. They count as plants, but have no planter, position or site.
- **Pistol rounds** are the first round of a map and the first one after the teams change sides.
  Counting to 13 would be wrong when a round was replayed.
- **Replayed rounds.** In 14 valid games GRID counts a round that was played again, so the score is
  one that VALORANT cannot produce, such as 14-3. The games are kept as GRID has them, and the match
  pages say so.
- **Finishing a downed KAY/O** is logged as 850 damage on top of the normal damage. That extra is
  taken out of the ADR of the players who dealt it (184 times in valid games). In one more round, on a
  Game Changers map, the feed lacks part of these events, and the extra is still in.
- **Rolled-back games**, restarted after `series-!started-game`, are dropped. Series and games
  that GRID marks `valid=false` are loaded but excluded unless the user enables *include invalid*.
- **Filters** (`backend/app/scope.py`): circuit (`all`, `vct`, `gc`), date range, event, map, and
  whether invalid games count. They apply to every query, including the averages.
- **Dates are in UTC**, as in the data. A match on a late evening in America can carry the date of the next
  day.
- **Two circuits, two averages.** The corpus holds the 2025 VCT season (VCT Americas and Masters
  Toronto, 16 January to 31 August 2025) and VCT Game Changers (9 February 2025 to 2 September 2026).
  No team plays in both. A team or player is always compared with the average of **its own circuit**
  under the current filters, because five of six rounds in the corpus are Game Changers rounds and a
  mixed average would mostly describe them.
- **The "VCT average" is not only the Americas.** Nine of the 21 VCT teams come from other regions and
  played only in Toronto. They bring 89 of the 644 team-maps in that average. To compare with the Americas
  alone, use the event filter.

## 2. Player metrics

Defined in `backend/app/services/common.py` (`shape_player_stats`) from per-round rows.

| Metric | Definition |
|---|---|
| Rounds | Rounds the player was active in (substitutes listed but not playing are excluded) |
| K/D | kills ÷ deaths |
| ADR | damage dealt ÷ rounds |
| KAST | share of rounds with a **K**ill, an **A**ssist, **S**urvival, or a **T**raded death |
| FKPR / FDPR | first kills / first deaths per round (the round's first kill event) |
| Opening duel win rate | first kills ÷ (first kills + first deaths) |
| Final-blow HS % (`hs_kill_pct`) | share of kills whose final damage event from the killer to the victim hit the head |
| Head-hit % (`head_hit_pct`) | head hits ÷ all hits (head + body + leg) across damage events |
| Traded-death % | share of the player's deaths that a teammate traded |
| Trade kills | kills that traded a teammate's death |
| Multikill rounds | rounds with 3 or more kills |
| Casts per round | ability uses that GRID's feed logged, from the end of the buy phase until the round is decided, ÷ rounds |

**Trades** (`extract.py`; window `trade_window_ms = 5000` in `app/config.py`): a death is *traded* when a
teammate of the victim kills the original killer within 5 seconds. The answering kill is a
*trade kill*.

**Why two headshot numbers.** Public stat sites usually report the headshot share of *hits*.
GRID reports damage by body part, so we can compute both that and the share of kills whose final
blow hit the head. The final-blow share averages about 61–68% for every role in this corpus. That
is plausible, because rifle final blows are often headshots, but it is not comparable with
hit-based figures elsewhere. The player profile shows both.

**Not computed:** ACS (Riot's exact formula is not published), damage taken per round (GRID has no
per-round field).

### Clutch rate

`backend/app/services/clutch.py` counts a situation when a death leaves one player as the last
alive on their team while at least one opponent remains. The number of opponents alive at that
moment (1–5) stays fixed for the situation, and each team can have at most one situation per
round. A situation is won when that player's team is the round winner, even if the player later
dies. Only the player's first death counts; deaths after the round was decided start no clutch, and
rounds without a winner or without two teams of five are skipped. Rates are compared with the
average of the player's own circuit, and need at least 20 situations before a verdict is reported.
1v4 and 1v5 get no verdict: teams win about 1 in 100 and 1 in 500 of them, so a single win in 20 would
already look like a strength.

Limitations:

- **Revives are not used.** The feed has an event for players who revive themselves (Clove), which the
  pipeline does not read, and we found none for a revive by a teammate (Sage). In about 1.2% of valid
  rounds, the same player dies twice. Only the first death counts, so a revived player is treated as
  dead and X can be wrong.
- **A few deaths are missing from the kill feed.** In a sample of 41 maps, 3 of 5,900 were
  missing. In those rounds, a situation can be missed or X can be too high.
- **Some kills share a timestamp.** In the same sample, 42 of 5,897 kills had the same time as
  another kill in the round. Their order is arbitrary, which can change X or who counts as last
  alive.
- **1v1 is not an even 50/50 group.** If one player is already alone, their situation was counted
  earlier, often at a higher X. Only the second player to be left alone is counted as a 1v1, which
  is why these players win about 60% of them.
- **Context is not included:** spike state, time left, health, weapons and side. Saving a weapon
  and giving up the round counts as a loss.
- **Samples are small.** Many players have few situations, and with several rows tested at 90%
  confidence, some flags will appear by chance. The numbers describe results; they do not measure
  skill.

## 3. Team and round metrics

Defined in `backend/app/services/rounds.py` from one row per (round, team).

| Metric | Successes / sample |
|---|---|
| Round win rate (overall, attack, defense) | rounds won / rounds played (on that side) |
| Pistol win rate | pistol rounds won / pistol rounds |
| Low-buy win rate | rounds won / rounds where the team was on `eco` or `semi-eco` |
| Full-buy win rate | rounds won / rounds on `full-buy` |
| Anti-eco win rate | rounds won / rounds on `full-buy` against an `eco` or `semi-eco` |
| First-kill share | rounds where the team got the first kill / rounds with any kill |
| Win rate after first kill | rounds won / rounds with the first kill |
| Win rate after first death | rounds won / rounds where the opponent got the first kill |
| Plant rate | attack rounds with a plant / attack rounds |
| Post-plant win rate | attack rounds won after planting / attack rounds with a plant |
| Retake win rate | defense rounds won after a plant / defense rounds with a plant |

Every metric is returned as `{rate, successes, n}`, so the UI and the reports always show the
sample size behind a percentage. The page **Rounds behind a number** lists exactly the rounds that a
metric counts, with a link to each one, so a coach can check a figure or build a video list from it.
Metrics that count rounds of both sides are also split into attack and defense there. Each half is
compared with the circuit average of the same side, by the rule in section 4. The split is a second look
at the same rounds: it shows where to look first, and it is not extra evidence for the flag.

### Buy types

From the team's total loadout value at the end of the buy phase
(`backend/pipeline/reference.py`, `BUY_THRESHOLDS`):

| Team loadout | Buy type |
|---|---|
| any value, first round and first round after the side change | `pistol` |
| < 5,000 | `eco` |
| 5,000 – 9,999 | `semi-eco` |
| 10,000 – 19,999 | `semi-buy` |
| ≥ 20,000 | `full-buy` |

These are loadout thresholds, not the team's intent. A team that saves on a bonus round and a
team that cannot afford rifles look the same.

## 4. Strengths, weaknesses and tendencies

### Why an ordinary confidence interval is too narrow

Rounds on one map share the opponent, the day and the economy, so 100 rounds carry less information
than 100 independent trials. We measure how much less for every metric (`app/services/reliability.py`):
the variance of a team's rate with whole maps as the units, divided by the variance that independent
rounds would have. This **design effect** is about 2.0 for round win rate, 1.9 for attack and defense
win rates, 1.5 for plant rate, 1.3 to 1.4 for post-plant, retakes, full buys and first kills, and 1.0
for pistols, low buys and anti-eco rounds. An interval is then computed as if the sample were
n ÷ design effect. The factors are measured on the loaded data and refreshed after each import.

### Team strengths and weaknesses

`backend/app/stats.py`, `compare_to_baseline`:

1. Compute the team's rate and the average of its own circuit under the same filters. The team's own
   rounds are part of that average, which makes its gap slightly smaller (VCT defense: 49.1% with NRG,
   48.7% without).
2. Build a **90% Wilson score interval** (z = 1.645) around the team's rate, widened by the design
   effect.
3. If the whole interval sits above the average, the metric is a **strength**. If it sits below, it
   is a **weakness**. Otherwise it is **inconclusive**.
4. Samples below **n = 20** are **insufficient** and never flagged.

The Wilson interval behaves well at small n and near 0% or 100%, which matters because many team
splits (pistols, retakes on one map) have only a few dozen rounds. With 13 metrics tested at 90%,
about one false flag per team is expected by chance. So the UI shows the rule and the sample next to
every flag and calls everything else "not clearly different" rather than a weakness.

### Comparing two teams

The difference between two teams' rates gets its own 90% interval (Newcombe's method, built from the
two widened Wilson intervals). A gap is called clear only when that interval does not include zero.
Two flags, or one flag and an average value, are not a test of the difference, so the comparison page
and Match Prep use this interval wherever they say that one team is better than the other. At 90%, two
equal teams would still show a clear difference in about one of ten metrics by chance.

### Which side a map favors

`backend/app/services/maps.py`, `favored_side`: a map favors attack or defense only when the whole 90% interval
of the attack's round win rate, widened by the design effect, lies on one side of 50%. With all matches, that
is so for 8 of the 13 maps: seven favor attack, and Ascent favors defense. With the VCT matches alone it is so
for three. The start page and the map pages use the same rule.

### Player tendencies

`backend/app/services/tendencies.py`:

- A player's main **role** (Duelist, Initiator, Controller, Sentinel) is the one with most of their
  rounds. Only the player's maps on that role are used. They are compared with every map that anyone in
  the same circuit played on that role, also players with another main role. The agent Miks has no role
  in our list, so rounds on Miks (12 maps) are left out.
- A metric reads **higher** or **lower** when two things hold: the gap is at least **15%** of the role
  average, so it is large enough to plan around, and the 90% interval of the player's figure does not
  include that average. The interval takes each map as one unit, which also works for figures that are
  not percentages, such as damage per round.
- A gap of 15% or more that the interval cannot confirm reads **unclear**.
- A player needs at least **100 rounds** on the main role before any tendency is shown.
- Metrics: first kills and first deaths per round, opening duel win rate, KAST, ADR, traded-death %,
  casts per round, final-blow headshot share.

Tendencies describe *how a player differs from peers*, not whether that is good. Many first deaths on
an entry Duelist can be part of the job.

### How the pages show it

Where a page judges a difference, between two teams or to an average, the color of a bar repeats the verdict of
the rules above. It is bright when the difference is clear, and dim or hollow when it is not. A dashed outline
means that there are too few rounds for a verdict. The white line is the average (black on paper), and the thin
line over the end of a bar is the 90% interval. Where a page only counts, such as rounds won and lost, a bar has
the color of its team or side and says nothing more. Sites, compositions, utility and Operator use are counted
but not tested, so they carry no verdict.

### Do the flags hold up?

The same module tests both rules on the loaded data, and the Reports page shows the results. On the
full corpus:

| | Teams | Players |
|---|---|---|
| **Interval check.** Two random halves of the same team's (player's) maps share one true rate, so a 90% rule should call them different in about 10% of cases. | 9.5% of 15,375 checks (16.0% without the design effect) | 9.3% of 10,086 checks (24.8% with the 15% rule alone) |
| **Backtest.** Flag each team (player) with 20 or more maps on the first half of its maps, then look at the second half: same direction? | 74% of 221 flags | 81% of 417 flags |
| The same for differences that were **not** flagged | 53% of 559 | 62% of 1,605 |
| Average gap in the first half, and what was left of it in the second | 10.7 → 5.3 points | 32% → 15% |

So a flag is worth preparing for, but expect about half of the gap to remain. For teams, a difference
without a flag is close to a coin toss. For players it still points the right way more often than not,
but the gap that remains is small. The averages in the backtest include the later matches, and all matches
come from one corpus, so this is a check of the method, not a prediction for a coming match.

## 5. Map geometry: sites and zones

GRID gives positions in world coordinates but no bomb-site or callout labels.

**Bomb sites** (`backend/pipeline/derive.py`):

1. Per map, cluster valid-game plant positions with k-means (k-means++ initialization, 8
   restarts, k = the map's number of sites). A map needs at least 5 × k plants.
2. Name each cluster after the nearest public "*X* Site" callout from valorant-api.com, but only
   when every cluster maps to a different callout within 2,500 world units.
3. Otherwise, keep neutral labels S1, S2, S3 ordered by position. The API reports
   `site_label_source = callout | positional`, and the UI shows which one applies.

**Validation.** On the full corpus, all 28 plant clusters on the 13 maps matched a distinct
"*X* Site" callout within the distance limit, so every site carries its real letter. This also
confirms that the public callout coordinates and GRID positions share one world frame. If the
match had been off by a rotation or an offset, clusters would have mapped to the wrong sites or
failed the distance check.

**Zones:** each kill (killer and victim position) and each positioned ability cast gets the name
of its **nearest public callout** ("A Main", "Mid Courtyard"). Callouts are label points, not
polygons, so a zone is the Voronoi cell around a label. That is approximate near boundaries. A
position more than 5,000 units from every callout gets no zone: the feed logs about 1,700 positions
far outside the map, for example fights inside Iso's ultimate. Zone tables list zones with at least
30 deaths, and a zone's share is its part of all deaths on the map, listed or not.

**Map outlines** (`backend/app/services/outline.py`): every drawing of a map in the app comes from the data
itself, not from game art. The map is cut into a grid of 96 cells along its longer side. A cell belongs to
the floor when at least three positions were logged in it (killers, victims and ability uses) and at
least 5% of what an average cell of that map has. Groups of fewer than 14 cells are left out, gaps of fewer than 6
cells are closed, and the edge is smoothed and traced as one line. Maps with fewer than 3,000 logged
positions have no outline.

**Playback of a round:** the match page plays the kills and the plant of a round in the order and at the second
that GRID logged, 4, 8 or 16 times as fast. It starts shortly before the first of them. A number stands where the
killer stood, a cross where the victim died. Nobody moves in between: the playback shows events, not the paths of
the players.

## 6. Utility analytics

- **Ability casts** come from GRID `player-used-ability` events. The supplement adds 3D position,
  view direction and ability slot.
- **What is not counted.** The supplement also has rows without a GRID event (`in_grid = false`, about
  114,000). Nearly all of them sit at the spawns in the last half second before the next round starts
  (the beginning of its buy phase), when the game resets abilities. So they are not missed casts, and no
  number uses them.
- **Phase** of a cast (`extract.py`, `phase_of`):

  | Phase | When |
  |---|---|
  | `buy` | before the round went live (end of freezetime) |
  | `live` | after the round went live, before any plant |
  | `post_plant` | after the plant |
  | `between` | after the round was decided |

- **Timing** `t_ms` is milliseconds after the round went live. Negative values fall in the buy
  phase. Timing histograms use live and post-plant casts in 5-second buckets up to 120 s.
- **Per-round rates:** uses of an ability until the round is decided, buy phase included, ÷ rounds
  played on that agent, split into won and lost rounds. They are higher than *Casts per round* in section
  2, which leaves out the buy phase. Uses in the phase `between` are shown, but they are in no rate.
- **Ultimates per 100 rounds** cover only agents whose ultimate GRID logs as an ability use. For Astra,
  Chamber, Jett, Neon, Phoenix, Reyna and Veto it logs none or almost none, so a rate would read as
  zero. The page names them instead.
- **Opening sequences** (team filter only): the first two abilities the team used after the buy phase
  in each round, grouped per side. The 20 most frequent are listed, each seen in at least 5 rounds,
  with their share of side rounds and their round win rate.
- **Position is the caster's position plus view direction**, not where the utility landed. GRID
  does not report landing spots. Projectile and thrown abilities land elsewhere, so the cast map
  shows *where players stand to use utility*.
- **Sample rate:** positions are about 1 Hz in VCT Americas until 18 August 2025 (94 of its 106 series)
  and about 5 Hz everywhere else. A series is flagged `low_rate_positions` when the median gap between
  supplement frames exceeds 600 ms. The UI offers a *precise only* filter.

## 7. Operator profiler

`backend/app/services/operator.py`:

- An **Operator round** means the player held an Operator in inventory at the end of the buy
  phase. It does not mean that the rifle was bought: in 3,512 of 11,657 such rounds (30%) the player
  had one in the round before, on the same side, and survived.
- **Team share:** rounds in which at least one player of the team held an Operator, compared with the
  team's own circuit. Read it per map as well, because maps differ a lot: VCT teams hold one in 13% of
  all rounds, and in 22% on Ascent.
- **Operator kills** are kill events with weapon `operator`. Operator first kills are those that
  were also the round's first kill. **Kills per Operator round** leave out the 6% of Operator kills
  that came from a rifle picked up later in the round.
- **Operator-round K/D, win rate and survival** use every kill and death in Operator rounds.
  Deaths are an **upper bound** on Operator losses: the feed has no per-death inventory, so a
  player may have dropped or swapped the rifle before dying.
- **Kill timing** uses 10-second buckets after the round went live. **Kill zones** are the
  nearest callout to the shooter, per map and side.
- Leaderboard thresholds: by default, players need at least 20 Operator rounds; team usage
  shares need at least 5 games. The tile with all Operator kills also counts players below the limit.

## 8. Match Prep

`backend/app/services/prep.py` puts two teams next to each other for the meeting before a match. It
adds no new statistics; it arranges the metrics of sections 3, 4 and 7 around one question: where do
our habits meet theirs?

- **Ten situations.** Each pairs our metric with the opponent's answer to it: our attack with their
  defense, our retakes with their post-plant rounds, our full buys with their low buys, and so on. Both
  sides are compared with their own circuit's average. When one side's flag helps us or hurts them, the
  situation points to us; in the other direction it points to them. Two flags of the same kind are shown
  as "both above" or "both below average", and no flag means "no clear edge". When either side has fewer
  than 20 rounds, the situation says "too few rounds" and points to nobody.
- **Reads are hypotheses.** The sentence under a flagged situation comes from a fixed list and is always
  labeled as a hypothesis. The rounds to watch are the ones that went wrong: ours where we are below
  average, otherwise the opponent's.
- **Maps.** A team is called stronger on a map only with at least 3 maps by each team and a clear
  difference (section 4, "Comparing two teams"). Maps are "in rotation" when the opponent's circuit played
  them in the last 45 days of its data; advice uses only those maps. The feed has no map picks and bans, so
  nothing predicts a veto; the page counts in how many of the opponent's last 10 series a map was played.
  Both follow the circuit, event and date filters, but not the map filter.
- **Sites.** Plants per site and round results after them, next to the other team's retakes on the same
  site. These samples are small and carry no verdict.
- **Recent form** is the team's last 10 maps in the order in which they were played.
- **Earlier meetings** are all series between the two teams in the current filters. For each one, the page counts
  how many of each team's latest five played in it, and names the others. When line-ups have changed, it also
  gives the record of the series that both latest line-ups played: Cloud9 lead NRG 2-1, but it is 0-1 with the
  players of today.
- **Players.** The five from the team's latest map, whatever the map and event filters say, with their
  numbers for that team in the current filters. Labels mark the
  highest of the five in first kills, first deaths, damage and Operator rounds.

The Match Prep plan can be downloaded as Markdown with the same numbers and rules as the page.

## 9. Match simulation

`backend/app/services/simulation.py` answers one question: if two teams played each other 10,000 times, how
would the matches end? The AI match analysis (**AI Matchup** in the menu) shows the answer. It is a rating
model learned from round results, not a language model, and it runs on your computer.

### The model

1. **A level for every team.** A logistic model is fitted to all rounds of the circuit. The chance that the
   attackers win a round depends on the map, on the level of the attacking team and on the level of the
   defending team, so a round won against a strong team counts for more. Each team also has a smaller part of
   its own for every map.
2. **Careful with little data.** Levels are pulled toward the average of the circuit, and the fewer rounds a
   team has, the stronger the pull. A round that is half a year older counts half. Rounds of one map are
   related, so they are weighted down by the design effect of section 4.
3. **10,000 matches, round by round.** Each match is a best of three. Its maps are drawn from those in rotation
   (section 8). A map that the two teams played often in their last 10 series is drawn more often, because the
   data has no picks and bans. Each match also draws a level for both teams from the uncertainty of their
   ratings, and a form for each map. Then the map is played: first to 13, sides change after 12 rounds, and
   overtime goes on until somebody leads by two.

The random numbers start from a fixed seed, so the same question always gets the same answer, and asking from
the other side gives the same matches. The event and date filters choose the rounds that the model learns
from. With a map filter, the match is that one map.

For Cloud9 against NRG, the model learned from 6,792 rounds of 21 VCT teams. NRG won 5,481 of the 10,000 matches.

### Is the percentage right?

We simulated every past match from the maps before it only. For each week of the data, the levels are fitted on
all earlier maps, and each match of that week is played 1,000 times, as a best of three or five like the real one.
The first 60 maps of each circuit are only for learning. That leaves 629 matches of both circuits:

| Chance given to the favorite | Matches | Average chance | The favorite won |
|---|---|---|---|
| 50 to 60% | 145 | 55% | 56% |
| 60 to 70% | 136 | 65% | 62% |
| 70 to 80% | 154 | 75% | 82% |
| 80% or more | 194 | 90% | 89% |
| **All** | **629** | **73%** | **74%** |

The settings of the model, for example how fast old rounds lose weight, were chosen on the Game Changers matches
of 2025. On the other 333 matches, which played no part in that choice, the average chance was 71.7%, and the
favorite won 70.0%.

**It does not pick winners better than a simple rule.** "The team that has won the larger share of its rounds
wins" was right in 72.7% of the 629 matches and in 70.0% of the 333. What the simulation adds is a percentage
that means what it says, the likely scores, and the maps where each team stands best.

`GET /simulation/check` returns this test, and the analysis shows its result below the chance.

### What it cannot know

- **Teams of different circuits.** VCT and Game Changers teams never meet in the data, so nothing links their
  levels, and the page gives no percentage. It shows the share of rounds that each team won in its own circuit.
- **New line-ups, picks and bans, and patches are not in the model.** A team is its results, whoever played.
- **A small lead is close to a coin toss.** Below 53% the page says "Almost even", below 60% "Slight edge", below
  75% "Advantage", and only from there on "Big advantage".

### What the animation shows

Each point of light is real: first one round that one of the two teams played (1,987 for Cloud9 and NRG), later
one of the 10,000 simulated matches. The numbers come from the API within seconds; the steps take about 25 seconds, so
that a reader can follow them. Comparisons on the way use the rules of section 4: a bar is bright only when the
difference is clear.

The percentage in the eyes of the robot and the bar on its chest are the part of the present step that is read: so
many of its rounds, players, maps or simulated matches. The bar at the bottom counts the same pieces, and nothing is
rounded up to 100%. While an AI writes a report, nobody can know how far it is, so there is no percentage.

In the saved picture and PDF, each line of light is one map, and each light on it is one round won. The ball in
the middle holds the 10,000 simulated matches and is cut where the chance is. Both files are made in the browser
and are not uploaded.

## 10. Scouting Desk

Code: `backend/app/assistant/`.

### Two engines, one contract

| | AI | Offline rules (no AI) |
|---|---|---|
| When | Anthropic credentials are configured (`ant auth login` or `ANTHROPIC_API_KEY`); in the public demo, also with an access code | always available, offline |
| How it works | Claude (`claude-opus-5-5`) chooses which tools to call and writes the report | fixed rules over the same tool outputs (`template.py`) |
| Report kinds | team, player, matchup, free-form question | team, player, matchup |

The app uses the two names in the table heading. Both engines produce the same structured
`ScoutingReport`: a summary, sections of **findings** (the AI is asked for 3 to 6 sections, the offline
team report has more), review areas, and data gaps. Each finding is labeled:

- **Observation:** a statement read directly from the statistics, with **evidence** attached
  (label, value, sample size).
- **Hypothesis:** a possible explanation or tactical read that the data cannot prove, flagged
  for VOD review.

### Where the numbers come from

The model never sees raw data or SQL. It has ten tools that call the same cached service
functions the UI uses: find teams and players, team report, player report (with clutch rates), compare
teams, map overview, utility summary, Operator profile, recent matches, and league overview. Tool outputs
convert fractions to percentages and carry their sample sizes and the significance and tendency
rules above, so the model applies the same thresholds as the UI.

The system prompt requires that every figure come from a tool result. Small samples must be
called small. A gap that the significance rule calls inconclusive may not be presented as a
strength. "Highest" and "lowest" may be written only after every row of a list is compared, and a rate for one
map, side or site may not be called good or poor unless a tool gives an average or a clear edge for it. The
data limits in sections 5 to 7 are listed as unavailable rather than guessed. Players are referred to by
name or as "they", because the data does not say which pronouns they use.

The Claude response is constrained to the report's JSON schema (structured outputs), and tool
inputs are validated before they run. Server-side refusal fallbacks are enabled
(`server-side-fallback-2026-07-01`, `fallbacks: "default"`). If the model declines, another model
answers. The app shows only "AI", and the database keeps the name of the model with each saved report.

### While a report is made

The screen goes through the data of the report meanwhile. These charts come from the same API as the pages, not from
the AI. In the last step, the sentences of the AI appear as it writes them. They are a draft until the report is
finished, and the checks below run on the finished report only.

### Two checks after every report

`report.py` compares a finished report with the tool outputs in two ways:

1. **Figures** (`ground`). Every number except whole numbers up to 10, in the title, headings, summary,
   findings, evidence and review notes, must match some number that a tool returned, at the precision it
   was written with. For example, `52%` matches `52.3` and `52.34%` does not. Signs are ignored, because
   prose says "18.9 points behind" for a gap of −18.9. Whole numbers up to 10 are skipped ("top 3",
   "2 maps") because they appear everywhere and prove nothing.
2. **Evidence lines** (`check_evidence`). The value of an evidence line that has a sample size must stand
   next to it **in the same row** of a tool output. This is the stricter test: it finds a real figure that was
   copied from the wrong row. The score of one map has no sample in the data, so there the map named in the
   line must fit.

The UI shows both results and lists what did not match. An unmatched figure is not necessarily wrong. A
model may compute a difference itself. But it is not traceable, and the coach can see that. Offline
reports are built only from tool values and match 100% in both checks.

**How much the checks can miss.** We measured it on 35 offline reports. A random wrong figure with one
decimal would pass the first check in 12% of cases, because some other number in the data happens to be
the same, and a random whole percentage in 72%. Next to a real sample size, a random wrong value passes
the second check in 2% of cases with one decimal and in about 14% as a whole percentage. So the evidence
line, written with its decimal, is the part to rely on.

**What no check covers.** Both compare numbers, not sentences, so a correct figure can still sit in a
wrong statement. In one live Claude report reviewed by hand (December 2026), 179 of 180 figures traced to
tool data, and the remaining one was a correct difference the model had calculated. One sentence,
however, described a 20.8% opening duel win rate as the share of duels lost. Read the evidence under a
finding before acting on it.

### The offline rules

`template.py` applies fixed, conservative rules. Examples:

- strengths, weaknesses and clear differences only where the tests of section 4 say so
- best and worst maps only with 4 or more maps on each
- economy reads only for buy types with 20 or more rounds, site reads from 10 plants
- key players only from the current line-up, with 100 or more rounds, and their opening duels only with
  20 or more
- Operator reads only for 20 or more Operator rounds
- the map comparison only for maps that both teams played 3 or more times
- maps and compositions are recommended for review only when they are current (maps in rotation,
  compositions from the last 90 days of the data), and older ones are given with their date
- a report on 3 maps or fewer starts with a warning
- former players are named as such, because their rounds are still part of the team's figures

Every rule-based tactical read is emitted as a hypothesis, never an observation.

### Data handling

With Claude, only the aggregated statistics returned by the tools are sent to the Anthropic
API: rates, counts and names, never raw feed files or the database. The UI states this before
generating. The offline rules send nothing anywhere. Saved reports stay in the local PostgreSQL
database.

## 11. Known limits

- The VCT Americas data ends on 31 August 2025. Check the current rosters before using it for a match.
- No map picks and bans, voice comms, crosshair data or economy calls. Buy types are inferred from
  loadout values.
- No utility landing positions. The cast position is the caster's.
- Sites and zones are inferred from geometry and public callouts.
- Positions at about 1 Hz make positional plots coarser for most VCT Americas 2025 series.
- Statistical flags are screening tools at 90% confidence, not proof (section 4 shows how often they
  hold). Review the VODs.
- The simulation knows results, not line-ups, picks and bans or patches (section 9).
- The checks after an AI report cover figures, not the wording around them (section 10).
