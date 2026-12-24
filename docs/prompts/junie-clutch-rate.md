# Task: add clutch rate to the player profile

Add a clutch block to the player profile API and page. It shows how often a player wins the round
after becoming the last one alive on their team, split by the number of opponents still alive.

Read these first and follow their style: `backend/app/services/players.py`,
`backend/app/services/common.py`, `backend/app/stats.py`, `backend/app/scope.py`,
`backend/tests/test_api.py`, `frontend/src/components/views/player-profile-view.tsx`,
`frontend/AGENTS.md`, `docs/METHODOLOGY.md`.

Show me a short plan before you edit anything.

## Rules

- Do not open, print or edit `.env`, `.local/`, any `.idea/` folder, or the data folder next to this
  repository. The match data is licensed and must not be copied into code, tests, docs or chat.
- This copy has no database login on purpose. Do not look for one, create a `.env` file or try to
  connect in another way. I will run the database checks myself after you finish.
- Do not run the pipeline or migrations, change the database schema, or add a dependency.
- Do not start servers. Ports 8000 and 3000 are in use. Use FastAPI's `TestClient`, as the tests do.
- Do not change the AI assistant (`backend/app/assistant/`), `docs/JETBRAINS.md`,
  `docs/DEMO_SCRIPT.md` or `docs/SUBMISSION.md`.
- Do not commit, push or upload. I will review the changes first.
- If something here does not match the code, stop and ask.

## Definition

1. A **clutch situation** starts when a death leaves a player as the last one alive on their team
   while at least one opponent is alive.
2. **X** is the number of opponents alive at that moment, from 1 to 5. It stays fixed, even if the
   player then gets kills.
3. Each team can have at most one situation per round. Both teams can have one in the same round.
4. It is **won** if the player's team wins the round (`round.winner_team_id`), even if the player
   dies, for example when the spike explodes.

Use these sources:

- Roster per round: `round_player` (`team_id`, `player_id`).
- Deaths: `kill.victim_id`, ordered in SQL by `occurred_at, id`.
- Only a player's first death in a round counts. Ignore later deaths of the same player and victims
  who are not on the roster.
- Skip a round that has no winner, or that does not have two teams of exactly five players.
- Apply `scope.where()`, so invalid games stay excluded by default.

## Backend

1. Create `backend/app/services/clutch.py` with:
   - A pure function with no database access:
     `find_clutches(teams: dict[str, set[str]], deaths: list[str], winner_team_id: str | None)`.
     It returns situations in the order they start, each with player id, X and won.
   - A loader that reads rounds, rosters and deaths for a scope. It can be limited to the rounds one
     player took part in.
   - The player's result and the league result for the same scope. Both must use `find_clutches`.
   - A cache for the league result, similar to `_role_baselines_cached` in `players.py`, but with
     `cache.data_version(db)` in the key so a new ingest refreshes it.
2. Add `clutch` to `player_profile()` and to `PlayerProfile` in `schemas.py`. It is a list of exactly
   five rows, for X = 1 to 5 in order, including rows with no situations:

   ```
   opponents: int
   player: Metric            # rate, successes, n
   league: Metric            # all players in the same scope, including this one
   verdict: "above" | "below" | "inconclusive" | "insufficient"
   ```

   - Get `verdict` from `compare_to_baseline()`, with the league rate as baseline and `min_n=20`.
   - When `n` is 0, `rate` is `null`, never 0.
   - Do not add one overall clutch rate. It would mostly reflect the mix of 1v1 and 1v5 situations.
3. Compute the default-scope league result in `_prewarm()` in `backend/app/main.py`.

## Frontend

1. Run `npm run gen:api`. Do not edit `openapi.json` or `api-types.ts` by hand.
2. Add a full-width **Clutches** panel to `player-profile-view.tsx`, after the row with
   "Tendencies" and "Form by series". Use the existing `Panel`, `DataTable`, `SampleSize` and
   `EmptyState` components, and `pct` and `num` for formatting.
3. Columns: Situation (1v1 to 1v5), Won (for example "12 of 40"), Win rate, League rate, Sample
   (`SampleSize` with `unit="clutches"`), and Compared with league.
4. In the last column, write the verdict as text: "Above league", "Below league", "No clear
   difference" or "Too few". Show a dash for 1v4 and 1v5, where wins are too rare to judge.
5. If all five rows have `n = 0`, show an empty state instead of the table.
6. Tooltip text: "Counted once per round, when this player becomes the last one alive. 1vX uses the
   opponents alive at that moment. Won means the team won the round. Compare with the league rate,
   not with 50%."

## Tests

Create `backend/tests/test_clutch.py` for `find_clutches`. Use only these invented ids. Team A is a1
to a5 and team B is b1 to b5. Each expected result is (player, X, won).

| # | Case | Deaths in order | Winner | Expected |
|---|---|---|---|---|
| 1 | Nobody is left alone | a1 b1 a2 b2 a3 | A | none |
| 2 | 1v2 won | b1 b2 b3 a1 a2 a3 a4 | A | (a5, 2, won) |
| 3 | 1v2 lost | b1 b2 b3 a1 a2 a3 a4 | B | (a5, 2, lost) |
| 4 | Both teams have one; X stays fixed | b1 b2 a1 a2 a3 a4 b3 b4 b5 | A | (a5, 3, won), (b5, 1, lost) |
| 5 | 1v5 lost | a1 a2 a3 a4 a5 | B | (a5, 5, lost) |
| 6 | No opponent alive, so none for a5 | b1 b2 b3 a1 a2 a3 b4 b5 a4 | A | (b5, 2, lost) |
| 7 | Same player dies twice | a1 a1 a2 a3 | B | none |
| 8 | Victim not on the roster | x9 a1 a2 a3 | B | none |
| 9 | Player dies but the team wins | b1 b2 b3 a1 a2 a3 a4 a5 | A | (a5, 2, won) |
| 10 | Team A has only a1 to a4 | a1 a2 a3 | B | none |
| 11 | No winner recorded | a1 a2 a3 a4 | none | none |

Add tests to `backend/tests/test_api.py`, using its `get` and `check_metric` helpers. Pick players
from the `/players` endpoint, as the existing tests do:

- `clutch` has five rows, with `opponents` equal to 1, 2, 3, 4 and 5 in order.
- `check_metric` passes for `player` and `league` in every row, and the player's `n` and `successes`
  are never larger than the league's.
- `verdict` is "insufficient" whenever the player's `n` is below 20.
- The player's five `n` values add up to no more than their rounds in scope.
- For each X, `successes` and `n` in the `vct` and `gc` scopes add up to the `all` scope, for both
  player and league.
- A scope with no rounds for the player returns five rows with `n = 0` and `rate = null`.

If a test fails, fix the code. Do not change an expected result, skip a test or loosen a check. If
you think an expected result is wrong, stop and tell me why.

## Documentation

In `docs/METHODOLOGY.md`:

- Remove clutch rate from "Not computed".
- Add a short "Clutch rate" section with the definition above, the 20-situation minimum, and these
  limitations:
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

In `docs/ROADMAP.md`, remove the "Planned next" line about clutch rate, remove "clutch rate, planned
with JetBrains Junie" from the open items in phase 8, and add clutch rate by situation to "Delivered
beyond the MVP". Do not change the test count in
phase 7. I will update it after the database tests have run.

In `docs/ARCHITECTURE.md`, add `clutch` to the list of services.

## Checks

The packages are already installed, so do not run `npm install` or `pip install`. Run all of these
in PowerShell, from the repository root:

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m ruff check app pipeline tests
cd ..\frontend
npm run gen:api
npm run typecheck
npm run lint
cd ..
git status --short
```

Tests that need the database will be skipped here, which is expected. Before your change, 29 tests
pass and 16 are skipped. All tests in `test_clutch.py` must run and pass. Write the new tests in
`test_api.py` even though they are skipped here, and say in your report that they have not run yet.

Keep the league calculation fast: it covers about 40,000 rounds and should take less than 5 seconds.
I will measure it. Do not add tables or indexes.

## When you finish, report

1. The files you changed and why.
2. The real output of each check: tests passed, failed and skipped, plus any errors.
3. Anything you were unsure about, did not finish or could not test here.
