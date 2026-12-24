# Methodology

How every number in Cloud9 Esports Intelligence is computed, what it can and cannot tell a coach,
and where the AI assistant's statements come from. Code references point at the single place each
definition lives, so a reviewer can check that the document and the implementation agree.

## 1. Source data and scope

- **Input:** the Sky's The Limit 2026 GRID VALORANT corpus (series event feeds, `meta/*.csv`,
  and the ability-position supplement). It is read from `STL_DATA_DIR` and never copied into this
  repository.
- **Box scores** (kills, deaths, assists, damage) come from the last full `seriesState` of each
  game. **Event replay** supplies what snapshots lack: kill order, timing and positions, first
  bloods, trades, plant time and position, and the economy at the end of the buy phase
  (`backend/pipeline/extract.py`).
- **Void rounds** are rounds with no winner, usually remade after a technical stop. They are
  dropped from every table. In games that have one, player totals are rebuilt from the rounds
  that were kept.
- **Pistol rounds** are the 1st and 13th rounds actually played, not GRID sequence numbers 1 and
  13, which can shift after a void round.
- **Rolled-back games**, restarted after `series-!started-game`, are dropped. Series and games
  that GRID marks `valid=false` are loaded but excluded unless the user enables *include invalid*.
- **Scope filter** (`backend/app/scope.py`): circuit (`all`, `vct`, `gc`), date range, event,
  map. It applies to every query, including league baselines, so a team is always compared with
  the league in the same scope.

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
| Casts per round | GRID ability-use events ÷ rounds (casts found only in the supplement are not counted here) |

**Trades** (`extract.py`; window `trade_window_ms = 5000` in `app/config.py`): a death is *traded* when a
teammate of the victim kills the original killer within 5 seconds. The answering kill is a
*trade kill*.

**Why two headshot numbers.** Public stat sites usually report the headshot share of *hits*.
GRID reports damage by body part, so we can compute both that and the share of kills whose final
blow hit the head. The final-blow share averages about 61–67% for every role in this corpus. That
is plausible, because rifle final blows are often headshots, but it is not comparable with
hit-based figures elsewhere. The player profile shows both.

**Not computed:** ACS (Riot's exact formula is not published), damage taken per round (GRID has no
per-round field).

### Clutch rate

`backend/app/services/clutch.py` counts a situation when a death leaves one player as the last
alive on their team while at least one opponent remains. The number of opponents alive at that
moment (1–5) stays fixed for the situation, and each team can have at most one situation per
round. A situation is won when that player's team is the round winner, even if the player later
dies. Only the player's first death counts; rounds without a winner or without two teams of five
are skipped. Rates are compared with the league rate for the same scope, and need at least 20
situations before a verdict is reported.

Limitations:

- **Revives are not in the feed.** In about 1.2% of valid rounds, the same player dies twice. Only
  the first death counts, so a revived player is treated as dead and X can be wrong.
- **A few deaths are missing from the kill feed.** In a sample of 41 maps, 3 of 5,900 were
  missing. In those rounds, a situation can be missed or X can be too high.
- **Some kills share a timestamp.** In the same sample, 42 of 5,897 kills had the same time as
  another kill in the round. Their order is arbitrary, which can change X or who counts as last
  alive.
- **1v1 is not an even 50/50 group.** If one player is already alone, their situation was counted
  earlier, often at a higher X. Only the second player to be left alone is counted as a 1v1.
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
| Eco win rate | rounds won / rounds where the team was on `eco` or `semi-eco` |
| Full-buy win rate | rounds won / rounds on `full-buy` |
| Anti-eco conversion | rounds won / rounds on `full-buy` against an `eco` or `semi-eco` |
| Opening kill share | rounds where the team got first blood / rounds with any kill |
| Win rate after first blood | rounds won / rounds with first blood |
| Win rate after conceding first blood | rounds won / rounds where the opponent got first blood |
| Plant rate | attack rounds with a plant / attack rounds |
| Post-plant win rate | attack rounds won after planting / attack rounds with a plant |
| Retake win rate | defense rounds won after a plant / defense rounds with a plant |

Every metric is returned as `{rate, successes, n}`, so the UI and the assistant always show the
sample size behind a percentage.

### Buy types

From the team's total loadout value at the end of the buy phase
(`backend/pipeline/reference.py`, `BUY_THRESHOLDS`):

| Team loadout | Buy type |
|---|---|
| any value, rounds 1 and 13 played | `pistol` |
| < 5,000 | `eco` |
| 5,000 – 9,999 | `semi-eco` |
| 10,000 – 19,999 | `semi-buy` |
| ≥ 20,000 | `full-buy` |

These are loadout thresholds, not the team's intent. A team that saves on a bonus round and a
team that cannot afford rifles look the same.

## 4. Strengths, weaknesses and tendencies

### Team strengths and weaknesses

`backend/app/stats.py`, `compare_to_baseline`:

1. Compute the team's rate and the league rate over the same scope.
2. Build a **90% Wilson score interval** (z = 1.645) around the team's rate.
3. If the whole interval sits above the league rate, the metric is a **strength**. If it sits
   below, it is a **weakness**. Otherwise it is **inconclusive**.
4. Samples below **n = 20** are **insufficient** and never flagged.

The Wilson interval behaves well at small n and near 0% or 100%, which matters because many team
splits (pistols, retakes on one map) have only a few dozen rounds. Flags are listed by gap size.
With 13 metrics tested at 90%, about one false flag per team is expected by chance. So the UI
states the rule next to every flag, shows the sample size, and calls everything else "not
distinguishable from league average" rather than a weakness.

### Player tendencies

`backend/app/services/players.py`, `TENDENCY_METRICS`:

- The peer group is players of the same **role** (Duelist, Initiator, Controller, Sentinel). A
  player's main role is the role of the agents they played most rounds on.
- A metric reads **higher** or **lower** when the player is at least **15% above or below** the
  role average, as a relative difference. Example: FKPR 0.138 vs a role average of 0.115 is +20%.
- A player needs at least **100 rounds** in scope before any tendency is shown.
- Metrics: FKPR, FDPR, opening duel win rate, KAST, ADR, traded-death %, casts per round,
  final-blow HS %.

Tendencies describe *how a player differs from peers*, not whether that is good. A high FDPR on
an entry Duelist can be part of the job.

## 5. Map geometry: sites and zones

GRID gives positions in world coordinates but no bomb-site or callout labels.

**Bomb sites** (`backend/pipeline/derive.py`):

1. Per map, cluster valid-game plant positions with k-means (k-means++ initialisation, 8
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
polygons, so a zone is the Voronoi cell around a label. That is approximate near boundaries.
Zone tables in the UI only list zones with enough events to read.

## 6. Utility analytics

- **Ability casts** come from GRID `player-used-ability` events. The supplement adds 3D position,
  view direction, ability slot, and casts that GRID's feed missed (`in_grid = false`).
- **Phase** of a cast (`extract.py`, `phase_of`):

  | Phase | When |
  |---|---|
  | `buy` | before the round went live (end of freezetime) |
  | `live` | after the round went live, before any plant |
  | `post_plant` | after the plant |
  | `between` | after the round ended |

- **Timing** `t_ms` is milliseconds after the round went live. Negative values fall in the buy
  phase. Timing histograms use live and post-plant casts in 5-second buckets up to 120 s.
- **Per-round rates:** casts per round in rounds the agent played, split into won and lost rounds.
- **Opening sequences** (team filter): the first two abilities the team used after the buy phase
  in each round, grouped per side. Sequences seen in fewer than 5 rounds are dropped. Each
  sequence shows its share of side rounds and its round win rate.
- **Position is the caster's position plus view direction**, not where the utility landed. GRID
  does not report landing spots. Projectile and thrown abilities land elsewhere, so the cast map
  shows *where players stand to use utility*.
- **Sample rate:** VCT Americas 2025 positions are about 1 Hz, other events about 5 Hz. A series
  is flagged `low_rate_positions` when the median gap between supplement frames exceeds 600 ms.
  The UI offers a *precise only* filter.

## 7. Operator profiler

`backend/app/services/operator.py`:

- An **Operator round** means the player held an Operator in inventory at the end of the buy
  phase.
- **Operator kills** are kill events with weapon `operator`. Operator first kills are those that
  were also the round's first kill.
- **Operator-round K/D, win rate and survival** use every kill and death in Operator rounds.
  Deaths are an **upper bound** on Operator losses: the feed has no per-death inventory, so a
  player may have dropped or swapped the rifle before dying.
- **Kill timing** uses 10-second buckets after the round went live. **Kill zones** are the
  nearest callout to the shooter, per map and side.
- Leaderboard thresholds: by default, players need at least 20 Operator rounds; team usage
  shares need at least 5 games.

## 8. AI Scouting Assistant

Code: `backend/app/assistant/`.

### Two engines, one contract

| | Claude mode | Template mode |
|---|---|---|
| When | Anthropic credentials are configured (`ant auth login` or `ANTHROPIC_API_KEY`) | always available, offline |
| Reasoning | `claude-opus-5-5` chooses which tools to call and writes the report | fixed rules over the same tool outputs |
| Report kinds | team, player, matchup, free-form question | team, player, matchup |

Both engines produce the same structured `ScoutingReport`: a summary, 3–6 sections of
**findings**, review areas, and data gaps. Each finding is labelled:

- **Observation:** a statement read directly from the statistics, with **evidence** attached
  (label, value, sample size).
- **Hypothesis:** a possible explanation or tactical read that the data cannot prove, flagged
  for VOD review.

### Where the numbers come from

The model never sees raw data or SQL. It has ten tools that call the same cached service
functions the UI uses: find teams and players, team report, player report, compare teams, map
overview, utility summary, Operator profile, recent matches, and league overview. Tool outputs
convert fractions to percentages and carry their sample sizes and the significance and tendency
rules above, so the model applies the same thresholds as the UI.

The system prompt requires that every figure come from a tool result. Small samples must be
called small. A gap that the significance rule calls inconclusive may not be presented as a
strength. The data limits in sections 5–7 are listed as unavailable rather than guessed.

The Claude response is constrained to the report's JSON schema (structured outputs), and tool
inputs are validated before they run. Server-side refusal fallbacks are enabled
(`server-side-fallback-2026-07-01`, `fallbacks: "default"`). If the model declines, another model
answers and the report records which model served it.

### Grounding check

After a report is generated, `report.py`, `ground()`, re-checks it against the tool outputs:

1. Extract every number from the report's summary, findings, evidence values, samples and
   review notes. Thousands separators are removed.
2. Skip integers of 10 or less ("top 3", "2 maps"). They appear everywhere and prove nothing.
3. A figure **matches** if some number returned by a tool rounds to it at the precision it was
   written with. For example, `52%` matches `52.3` and `52.34%` does not. Signs are ignored,
   because prose says "18.9 points behind" for a gap of −18.9.
4. The UI shows *X of Y figures traced to tool data*, lists any unmatched figures, and counts
   observations without evidence.

An unmatched figure is not necessarily wrong. A model may compute a difference itself. But it is
not traceable, and the coach can see that. Template reports are built only from tool values and
trace 100% in testing.

**What the check does not cover.** It compares numbers, not sentences, so a correct figure can still
sit in a wrong statement. In one live Claude report reviewed by hand (December 2026), 179 of 180
figures traced to tool data, and the remaining one was a correct difference the model had
calculated. One sentence, however, described a 20.8% opening duel win rate as the share of duels
lost. Read the evidence under a finding before acting on it.

### Template rules (offline engine)

`template.py` applies fixed, conservative rules. Examples:

- best and worst maps only with 4+ maps played on each
- economy reads only for buy types with 20+ rounds
- regular-roster lines only for players with 200+ rounds
- Operator reads only for 20+ Operator rounds
- matchup edges only when the gap is at least 5 percentage points and both teams have 30+ rounds
- the map matrix only for maps both teams played 3+ times

Every rule-based tactical read is emitted as a hypothesis, never an observation.

### Data handling

In Claude mode, only the aggregated statistics returned by the tools are sent to the Anthropic
API: rates, counts and names, never raw feed files or the database. The UI states this before
generating. Template mode sends nothing anywhere. Saved reports stay in the local PostgreSQL
database.

## 9. Known limits

- No voice comms, crosshair data or economy calls. Buy types are inferred from loadout values.
- No utility landing positions. The cast position is the caster's.
- Sites and zones are inferred from geometry and public callouts.
- About 1 Hz positions in VCT Americas 2025 make positional plots coarser for those series.
- Statistical flags are screening tools at 90% confidence, not proof. Review the VODs.
- The AI grounding check covers figures, not the wording around them (section 8).
