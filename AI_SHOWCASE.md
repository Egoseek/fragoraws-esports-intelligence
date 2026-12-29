# How Junie wrote two features that a coach can trust

*Our story for the bonus prize "Best AI-Powered Workflow Story" of Sky's The Limit 2026. The project is
[Fragora WS](README.md), an app that helps VALORANT coaches prepare for the next opponent.*

Fragora WS tells a coach how sure each number is. So a wrong number is the worst fault it can have. It is also the fault that
an AI agent can make without anybody noticing: the code runs, the page looks right, and the count is wrong.

This is the story of how JetBrains Junie wrote two features of this app in WebStorm, how a second calculation checked each of
them, and which mistake was ours. Junie ran in JetBrains Air, the place for coding agents inside the IDE. The story ends with
what we did in PyCharm and WebStorm besides, and with six pieces of advice.

![Junie in WebStorm: its report about the second feature, with twelve changed files and a list of what it could not check](docs/screenshots/jetbrains/webstorm-junie-match-plan.png)

## In short

| | Clutch rates | Match plan as Markdown |
|---|---|---|
| **What a coach gets** | How often a player wins the round as the last one alive, from 1v1 to 1v5 | The plan for the next opponent as text, to paste into a chat or a document |
| **Written by** | Junie (Lite), in Air inside WebStorm | Junie (JetBrains AI Ultimate), in Air inside WebStorm |
| **Written from** | [A task](docs/prompts/junie-clutch-rate.md) with eleven test cases | [A task](docs/prompts/junie-match-plan-export.md) with eleven test cases, and [Junie's own plan](.junie/plans/prep-markdown-export.md) |
| **Checked with** | A second calculation in SQL, for all 811 players who had a clutch | A second version of the text, for 138 plans |
| **Result** | Every count was the same | Every number and name was the same, but the layout had three mistakes |
| **Commit** | `bd08dcd`, 25 December 2026 | `cefc23d`, 28 December 2026 |

## 1. A copy without secrets

Junie worked in its own copy of the repository, opened in WebStorm. This copy has the code, and it has no match data, no
`.env` file and no login for the database. The data is licensed and must not get into an AI chat. So Junie wrote code that
goes through about 40,000 rounds, and it never saw one of them.

Each task was a file, not a sentence in a chat. Both have the same parts: what to read first, what is off limits, the exact
definition, the test cases with their expected results, the checks to run, and what to report at the end. These two rules
stand in both:

> If something here does not match the code, stop and ask.

> If a test fails, fix the code. Do not change an expected result, skip a test or loosen a check.

In JetBrains Air, each feature was one session with its own tab in the editor. There Junie got its task, asked its questions, and
reported which files it had changed. It ran the tests, the linters and the TypeScript check by itself. When it wanted to run a command that was not on its
list of safe ones, it asked, and the developer decided. It was not allowed to commit.

## 2. The first feature: what is a clutch?

"Add clutch stats" sounds like a complete task, but it leaves the important questions open. When does a clutch begin? Does a
1v2 become a 1v1 when the player gets a kill? Can both teams have one in the same round? Is it won when the player dies, but
the spike explodes? Each answer leads to different numbers, and on the page they all look right.

So the task answers these questions first. Then it gives eleven small invented rounds, each with the right result. Junie
wrote the calculation, the API field, the panel on the player page, the tests and the notes about the method. Its code
replays every round, death by death.

After that came the check that we trust most. The same numbers were calculated a second time, separately and in a different
way: with one single SQL query. We compared both for all 811 players who had at least one clutch, and every count matched.
The comparison is now [a test](backend/tests/test_clutch.py), so it runs again after every change.

The review asked Junie for one small change, rates with one decimal. That took it 21 seconds:

![Junie in WebStorm: the change to one decimal, with the TypeScript check and ESLint passed](docs/screenshots/jetbrains/webstorm-junie.png)

The feature did not stay as it was. After a later review of the whole app, Claude Code changed three of its rules. For example,
deaths after a decided round no longer start a clutch. With the new rules, both calculations still agree. This is the panel today:

![The clutch rates of a player from 1v1 to 1v5, next to the average](docs/screenshots/player-clutches.png)

## 3. The second feature: first a plan, then the code

This time Junie had to write a plan and wait. [The plan](.junie/plans/prep-markdown-export.md) is in the repository. It
answered questions before there was a line of code:

- **An import that runs in a circle.** Our task warned that this could happen. The plan showed that it would, named the test that
  would meet it first, and put the import inside the function.
- **A test case that cannot happen.** We had asked for a case with a side that played no rounds. The plan explains that the app
  never lists such a side, and that the test must build this case by hand.
- **What cannot be tested there.** Without a database, nobody can call the new route. The plan names two other checks that would
  still show a broken import.

We compared the plan with the task and with the code. Then the developer confirmed it in WebStorm, and Junie began to write.
At 8:53 PM, about 80 minutes after the beginning, it reported twelve changed files, and every test that can run without a
database had passed. The report also says what Junie could not check: how the new text behaves with real team names.

## 4. Green tests, and three mistakes

A second version of the text had been written before Junie started. Now both versions made 138 plans from the real data, on the
developer's own PC, with different teams and filters. Every number and every name was the same. The layout was not:

1. A table said "them stronger" where the name of the team belongs.
2. The rates and the hypothesis stood on the same level as their title, not below it.
3. Two lines stuck to the list above them, because empty lines were missing.

And all tests were green. The three mistakes were Junie's, but the hole in the tests was ours: each test case in our task looked
for one piece of the text, and none of them looked at the whole.

So [the corrections](docs/prompts/junie-match-plan-fixes.md) asked for exactly this test: one small invented plan, compared
line by line. Junie wrote it together with the repair, and made its module simpler, from 190 to 132 lines.

![Junie in WebStorm: its report after the corrections. It asks for the comparison to be run again](docs/screenshots/jetbrains/webstorm-junie-corrections.png)

The best sentence of this story is in that report. Junie had changed how it prints the counts, and it wrote:

> Counts are now printed as they arrive rather than converted first, so please rerun your 138-matchup comparison.

The agent knew which check its own change could break, and asked for it. We ran the comparison again, and both versions agreed in
every letter. The commit followed at 9:17 PM, an hour and three quarters after the beginning.

## 5. What we did in PyCharm and WebStorm besides

| Tool | What we did with it | Evidence |
|---|---|---|
| **PyCharm**, test runner | Ran the tests of the backend, 45 at that time | [Picture](docs/screenshots/jetbrains/pycharm-tests.png), [run configuration](backend/.idea/runConfigurations/pytest_in_tests.xml) |
| **PyCharm**, run configuration | Ran the API that the website talks to | [Picture](docs/screenshots/jetbrains/pycharm-server.png), [run configuration](backend/.idea/runConfigurations/API_server.xml) |
| **PyCharm**, debugger | Stopped a live request and looked at what it carries | [Picture](docs/screenshots/jetbrains/pycharm-debug.png) |
| **PyCharm**, Database tool | Counted the loaded data with SQL: 857 series, 2,081 maps, 42,547 rounds | [Picture](docs/screenshots/jetbrains/pycharm-database.png) |
| **WebStorm** | Ran the website against the API in PyCharm | [Picture](docs/screenshots/jetbrains/webstorm-dev-server.png), [run configuration](frontend/.idea/runConfigurations/Next_js__server_side.xml) |
| **WebStorm** | Ran ESLint and the TypeScript check | [Picture of ESLint](docs/screenshots/jetbrains/webstorm-lint.png), run configurations for [ESLint](frontend/.idea/runConfigurations/lint.xml) and [TypeScript](frontend/.idea/runConfigurations/typecheck.xml) |

The debugger shows what no page shows. A breakpoint in `get_team` stopped a request for one team, and the variables were all there:
every circuit, no dates, and `include_invalid=False`. This is the rule behind the words "valid games only" on every page.

![PyCharm: a live request, stopped at a breakpoint, with its filters](docs/screenshots/jetbrains/pycharm-debug.png)

The run configurations are in the repository. Open `backend/` in PyCharm and `frontend/` in WebStorm, and you can start the same
things.

## 6. Who did what

Junie wrote these two features with their tests and notes. It did not write the whole app: most of the code comes from
Claude Code, which worked outside the JetBrains IDEs. For Junie's features, Claude Code wrote the two tasks and the
corrections, made the second calculations, and reviewed the code. The developer set the goals and the rules, ran Junie, confirmed
its plan, decided about its commands, did the work in PyCharm, and decided what goes in.

For the second feature, Junie ran with Claude Fable 5.2 and with its own saving mode (Eco). Claude Fable 5.2 made the plan, a
cheaper model that Junie chose (GPT-6 Luna) wrote the first version, and both worked on the corrections.

The full record of every JetBrains tool is in [docs/JETBRAINS.md](docs/JETBRAINS.md). How we worked with the other AI tools, and
what the checks caught there, is in [docs/AI_WORKFLOW.md](docs/AI_WORKFLOW.md).

## 7. What we would tell another team

1. **Write the definition before the feature.** Our first task has 177 lines, and the main file that Junie wrote from it has
   157. The task was the important part.
2. **Give the agent a copy without secrets.** It cannot pass on what it has never seen.
3. **Let it plan, and read the plan.** A sentence is easier to correct than twelve files.
4. **Calculate twice, in two different ways.** Two different ways rarely make the same mistake.
5. **Green tests answer only the questions that you asked.** Let one test look at the whole result.
6. **Read what the agent could not check.** That list is your work.

## Try it

The [live demo](https://fragora-ws.vercel.app) has both features. All its teams and players are invented.

- Open **Match Prep**, choose two teams, and click **Markdown**.
- Open a player and click **Clutches**.

The [demo video](https://youtu.be/m-bPhU0Gkac?t=113) shows both from 1:53 on, with the app's official GRID data.
