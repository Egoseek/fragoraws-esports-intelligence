# GRID Data Schema: what the hackathon dataset actually contains

Phase 1 output. Everything below was verified by streaming real files from the
[official starter repository](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter),
not assumed. The data itself is licensed for the hackathon only and is **never** stored
in this repository (see [Data handling rules](#data-handling-rules)).

## 1. Inventory

| Folder | Content | Files | Size (compressed) |
|---|---|---:|---:|
| `val/` | GRID event feed, one file per VALORANT series | 857 + `series.csv` | ~813 MB |
| `val-ability-supplements/` | Per-cast 3D position / aim / velocity | 856 + README | ~161 MB |
| `meta/` | CSV lookup tables (both games, `title` column) | 6 | ~5 MB |
| `lol/` | League of Legends feeds | 745 | ~354 MB (**not used**) |

VALORANT scope: **857 series, 2,081 maps, 160 teams, 820 players, 29 agents, 13 maps,
patches 10.00 – 13.05**, Jan 2025 – Sep 2026.

Events covered: VCT Americas (Kickoff, Stage 1, Stage 2 2025), Masters Toronto 2025, and
Game Changers (NA, BR, LATAM, EMEA, JPN, KR, SEA, Pacific, Oceania, Championship).
Cloud9 appears as **Cloud9** (19 VCT Americas series) and **Cloud9 GC** (9 Game Changers
NA 2026 series).

Uncompressed, the VALORANT feeds are ~160 GB, so all processing **streams** with
`compression.zstd` (Python 3.14+) and never decompresses to disk. Streaming one 2-map
series takes ~2 s.

## 2. Metadata tables (`meta/*.csv`)

All IDs are strings, unique per `title` (`val` / `lol`). Join on `(title, id)`.

| Table | Grain | Columns used |
|---|---|---|
| `tournaments.csv` | tournament stage | `tournament_id, tournament_name, event, event_tournament_id, stage, series_count, first_scheduled, last_scheduled` |
| `teams.csv` | team | `team_id, name, other_names (; sep), series_count, events, first_seen, last_seen` |
| `players.csv` | player | `player_id, name, other_names, latest_team_id, latest_team_name, team_ids, series_count, first_seen, last_seen` |
| `characters.csv` | agent | `character_id` (e.g. `omen`), `name`, `games_played` |
| `games.csv` | map played | `series_id, game_id, game_number, map, patch, started_at, finished, winner_team_id, team{1,2}_id/name/side/score, session, session_valid` |
| `rosters.csv` | player × map | `series_id, game_id, game_number, team_id, team_name, side, player_id, player_name, character_id, character_name, participation_status, session` |
| `val/series.csv` | series | `series_id, event, stage, scheduled_start, teams, file, ability_supplement` |

Observed: 98 of 2,081 VALORANT game rows have `session_valid = False`; all rows are `finished = True`.
Map frequency: haven 419, lotus 338, split 233, ascent 190, pearl 182, sunset 140, bind 140,
icebox 119, fracture 94, corrode 86, breeze 81, abyss 56, summit 3.

## 3. Event feed format

Each line is an **envelope**: `id, correlationId, occurredAt (UTC ms), seriesId, sequenceNumber, events[]`.
Each event: `id, type, actor, action, target, seriesState, seriesStateDelta, includesFullState`,
with `type == "{actor.type}-{action}-{target.type}"`. A `!` action (e.g. `series-!started-game`)
reverses an earlier event.

`actor` / `target` carry `type, id, state, stateDelta`. For players, `state` is split into
`series`, `game` and `round` scopes. `seriesState` is a **complete snapshot only when
`includesFullState` is true** (series/game/round/freezetime boundaries and bomb plants).

### 3.1 VALORANT event types (per 2-map series, typical counts)

| Event type | ~Count | Full state | Used for |
|---|---:|:-:|---|
| `player-damaged-player` | 1,000–1,700 | | hit regions, weapon damage |
| `player-used-ability` | 1,200–1,600 | | utility analytics |
| `player-killed-player` | 270–350 | | kills, first bloods, trades, positions, weapon |
| `game-started-round` / `game-ended-round` | per round | ✔ | round boundaries |
| `round-started-freezetime` / `round-ended-freezetime` | per round | ✔ | **economy + inventory snapshot** |
| `team-won-round` | per round | | winner + `winType` |
| `player-completed-plantBomb` | per plant | ✔ | plant position, planter |
| `player-completed-defuseBomb` / `explodeBomb` | | | round outcome detail |
| `player-completed-begin/stopDefuseBomb`, `reachDefuseBombCheckpoint` | | | defuse attempts |
| `player-pickedUp-item` / `player-dropped-item` | | | weapon movement (not used in MVP) |
| `player-completed-captureUltimateOrb` | | | ult orb control |
| `player-selfdamaged/selfkilled/teamdamaged/teamkilled-player`, `player-selfrevived-player` | rare | | excluded from combat stats |
| `series-started-game`, `team-won-game`, `series-ended-game`, `team-won-series` | | ✔ | game/series lifecycle |
| `grid-started-feed` / `grid-ended-feed` | 1 | ✔ (no `seriesState` on end) | session boundaries |

**Not present for VALORANT:** purchase events, map veto / `draftActions` (always empty),
round timer per kill (derived from timestamps instead), ability landing positions.

### 3.2 Full `seriesState` (verified structure)

```
series: id, format ("best-of-3"), started, finished, valid, startedAt, duration
  teams[]: id, name, score, won, kills, deaths, headshots, weaponKills{weapon:n},
           killAssists*, firstKill, objectives[]
    players[]: same counters per series
  games[]: id, sequenceNumber, map{name, bounds{min{x,y}, max{x,y}}}, titleVersion.name (patch),
           started, finished, startedAt, duration (ISO-8601), clock
    teams[]: id, name, side ("attacker"|"defender"), score, won, money, loadoutValue, netWorth,
             kills, deaths, headshots, weaponKills, damageDealt, damageTaken,
             damageDealtSources[] {source.name (weapon/ability), damageAmount, occurrenceCount},
             damageDealtTargets[] {target.name (head|body|leg|general), damageAmount, occurrenceCount}
      players[]: id, name, participationStatus, character{id,name}, money, loadoutValue, netWorth,
                 kills, deaths, killAssistsGiven, headshots, weaponKills, firstKill,
                 inventory.items[] {id (e.g. "vandal","operator"), quantity, equipped, stashed},
                 abilities[] {id, charges, ready}, position{x,y}, alive, currentHealth,
                 currentArmor, damageDealt, damageTaken, ultimatePoints, objectives[]
    segments[] (rounds): id ("round-N"), sequenceNumber, startedAt, duration, finished
      teams[]: id, side, won, winType, kills, deaths, firstKill, damageDealt, headshots
        players[]: per-round kills, deaths, assists, firstKill, alive, damage
      segments[]: freezetime sub-segment with duration
```

### 3.3 Key event payloads

- **`player-killed-player`**: `actor.state` = killer {name, teamId, side, `game.position{x,y}`},
  `target.state` = victim {… `game.position`}, `actor.stateDelta.round.weaponKills` = the weapon
  (`{"operator": 1}`), `actor.stateDelta.round.firstKill` = opening-kill flag.
- **`player-used-ability`**: `target.id` = ability id (e.g. `sky-smoke`), caster `side`, `teamId`,
  2D `game.position`, remaining `charges`.
- **`team-won-round`**: `actor.state.round.winType` ∈ `opponentEliminated | bombExploded | bombDefused | timeExpired`.
- **`player-completed-plantBomb`**: planter id and 2D position. **No site label** is provided.
- **`player-damaged-player`**: deltas of `damageDealtSources` (weapon or ability) and
  `damageDealtTargets` (`head|body|leg|general`). Events are **coarse**: they do not map 1:1 to
  bullets. GRID's `headshots` counter equals the number of head-region damage events, not headshot kills.

### 3.4 Coordinates

2D `{x, y}` in centimetres of world space; each game has `map.bounds`. The supplement adds `z`.
No minimap images or callouts are included in the dataset.

## 4. Ability supplement (`val-ability-supplements/{seriesId}.jsonl.zst`)

One line per cast: `series_id, game_id, grid_event_id, in_grid, occurred_at, player_id, ability,
slot (ABILITY_1|ABILITY_2|GRENADE|ULTIMATE), charges_consumed, frame_before, frame_after,
interpolated{position{x,y,z}, view{x,y,z}, velocity, weight}, quality`.

- Join: `grid_event_id == events[].id` of `player-used-ability`. ~9% of casts are `in_grid: false`
  (mostly buy-phase / between-round casts).
- `quality` ∈ `ok | gap_exceeded | missing_after | missing_before | missing_both`. Use `interpolated`
  only for `ok`.
- **VCT Americas 2025 is 1 Hz** (frame gap ≈ 1000 ms); all other series are 5 Hz. Position
  precision for VCT Americas casts is several metres; the UI flags this.
- **Ultimates are only distinguishable via the supplement `slot`.** The GRID feed has the ability id only.

## 5. Data caveats handled by the pipeline

| Caveat | Handling |
|---|---|
| `valid: false` series (40 VAL) | Ingested but flagged; excluded from aggregates by default |
| Two feed sessions in one file (2855006, 2890336) | Sessions split at `grid-started-feed`; games keyed by game id |
| Restarted / abandoned maps (`series-!started-game`) | Events of rolled-back game ids are discarded |
| Missing `team-won-series` / missing games | Results derived from per-game state, not the series event |
| Team renames / duplicate names | Teams keyed by id; `other_names` kept |
| Invalidated series 2855902 | No games; skipped |
| Low-rate positions (VCT Americas 2025) | `low_rate_positions` flag on series |

## 6. Feature support matrix

| Requested feature | Supported? | Source |
|---|---|---|
| Team records, map W/L, side win %, pistol rounds | ✅ | full state + rounds |
| Match history, filters by team/map/date/event | ✅ | `series.csv`, `games.csv` |
| Round-by-round timeline (winner, win type, side, first blood, plant) | ✅ | round events |
| Economy / buy type per round | ✅ derived | `loadoutValue` at end of freezetime |
| Player K/D/A, ADR, first kills/deaths, KAST, multi-kills | ✅ derived | kills + per-round state |
| Agent pools and compositions per map | ✅ | rosters |
| Historical trends | ✅ | per-series aggregation over dates |
| Utility usage counts, timing, by side/map/round outcome | ✅ | `player-used-ability` |
| Utility positions on map | ✅ cast position + aim | supplement (landing spot **not** available) |
| Operator profile: buy rate, kills, opening picks, positions, map split | ✅ | inventory + kills |
| Operator "deaths while holding" | ⚠️ approximate | inventory at round start, no per-death inventory |
| Bomb site labels (A/B/C) | ⚠️ inferred | k-means on plant positions, named by the nearest public "Site" callout (valorant-api.com; one-to-one on all 13 maps) |
| Callout zones for kills, casts and Operator angles | ⚠️ approximate | nearest public callout to the position (Voronoi-like) |
| Map veto / picks & bans | ❌ not in data | marked unavailable; the assistant may only *hypothesise* about vetoes from map records |
| ACS (official combat score) | ❌ not in data | ADR/KAST used instead |
| Ability landing locations | ❌ not in data | only cast origin + aim direction |
| Voice comms, crosshair placement, economy calls | ❌ not in data | listed under "data gaps" in every assistant report |

Derived reference data (not from GRID): public map callouts and minimap transforms are fetched by
`python -m pipeline callouts` from valorant-api.com into `map_callout`, and cached in the git-ignored `.local/`.

## Data handling rules

- The data repo lives **next to** this project (default `../stl-hackathon-2026-grid-starter`,
  override with `STL_DATA_DIR`), never inside it.
- The PostgreSQL cluster and any extracts live in git-ignored directories (`.local/`).
- No raw data, extracts or database dumps are committed, uploaded or published.
