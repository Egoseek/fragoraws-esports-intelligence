# Working with AI tools: a short case study

AI tools wrote most of the code in this project. The risk is the same as with an AI scouting report:
text and numbers that look right and are not. So one rule was used for both. **Nothing counts until a
separate check confirms it.**

## Who did what

| Who | Job |
|---|---|
| The developer | Set the goals and the rules, worked in PyCharm and WebStorm, ran Junie, and decided what goes in |
| **Junie** in WebStorm (JetBrains Air) | Wrote the clutch rates and the match plan as Markdown, each from a written task |
| **PyCharm** and **WebStorm** | Tests, server, debugger, database checks, TypeScript check, ESLint |
| Claude Code in Visual Studio Code | Pipeline, API, website, documents, the waiting movement of the robot, the recording and the cut of the demo video, and the reviews and drafts described below |
| ChatGPT (Skydive) | Project checks, documentation, demo editing |
| ChatGPT (GPT-6.3 Astra, Extra High) | The robot analyst: its films and its sound |
| ElevenLabs | The voice of the demo video |

The evidence for the JetBrains part is in [JETBRAINS.md](JETBRAINS.md), and the story of Junie's two features is in
[AI_SHOWCASE.md](../AI_SHOWCASE.md).

## 1. Turn every rule into a check

The brief had three hard rules: never invent a statistic, keep observations apart from hypotheses, never
publish the licensed data. A rule in a prompt is a wish, so each one became something a machine can
test:

- **Statistics:** eleven checks compare the database with itself and with GRID's own results, and the
  tests compare what different pages say about the same thing.
- **AI reports:** the assistant can only read through ten tools, and two checks compare the finished
  report with what those tools returned.
- **Predictions:** the match simulation had to call 629 past matches, each from earlier results only. On average
  it gave the favorite 73%, and the favorite won 74%. The same test showed that it does not pick winners better
  than a simple rule, so [the method](METHODOLOGY.md#9-match-simulation) says that, too.
- **License:** a script that we run before every commit fails when it finds data files, database extracts,
  exported reports or match plans. The public demo runs on invented matches, and its setup stops when it finds a real one.

## 2. Give a definition, not a wish

The prompt for Junie did not say "add clutch stats". [It defines](prompts/junie-clutch-rate.md) the moment
when a clutch starts, what counts as won, which rounds to skip, which tests to write, and which files are
off limits. Junie worked in a separate copy of the repository without a login for the database.

Then the result met a second calculation, written separately and in a different way: Junie's code replays
each round death by death, the second one is a single SQL query. They were compared for all 811 players who
had at least one clutch situation, and every count matched. The comparison is now a test
(`test_every_player_matches_a_second_calculation`), so it runs again after every change. The reviews
described below did change three rules of the feature, and with the new rules both calculations still
agree.

The second task, [the match plan as a Markdown file](prompts/junie-match-plan-export.md), began with a plan. Junie had to
[write it down](../.junie/plans/prep-markdown-export.md) and wait, and the developer confirmed it only after a check against
the task and the code. Then the same method again: a second version, written before Junie started, made 138 plans from the
real data, with different teams and filters. Every number and name was the same. The layout was not: a table said "us
stronger" where the name of the team belongs, and two lines stuck to the list above them. All of Junie's tests had passed,
because none of them looked at the whole text. So [the corrections](prompts/junie-match-plan-fixes.md) asked for a test that
does, and Junie wrote it together with the repair. Now both versions agree in every letter.

## 3. Ask reviewers to disprove, not to approve

When the app looked finished, six AI reviewers went through it (separate Claude Code runs, so the same
tool that wrote most of the code), one area each: core numbers, maps and utility, the assistant, the look
of the pages, the website code, and the view of a hackathon judge. They reported 170 findings. Three
other reviewers were then told to disprove them. 162 held completely and 8 in part.

The most important ones were not bugs that a test would have shown. The code did what it was meant to do,
and the meaning was wrong:

- **Plants that changed nothing.** The feed keeps logging after a round is decided, so 1,602 plants were
  counted although the round was already won. The parser was corrected, all 857 series were loaded again,
  and two new checks guard it.
- **The wrong average.** VCT teams were compared with an average that came mostly from Game Changers
  rounds. Now every team is compared with its own circuit.
- **Too much confidence.** Rounds of one map are not independent, so the intervals were too narrow. They
  are now widened by a measured factor, and the flags are tested on later matches.
- **Claims without a test.** An offline report called the biggest gap "the clearest statistical
  difference". Now a gap is called clear only when it passes a test.

One result shows why this matters. Before the review, the app flagged NRG's play after the plant as a
weakness. With the corrected plants and honest intervals, that flag is gone. A coach would have prepared
for something the data does not support.

Then we did it again, because fixes can be wrong too. Four new reviewers went through the corrected
version and found 61 more points. A third of them were sentences in these documents that claimed more than
the data shows. The most useful one was a wrong selection: inside a series, our code sorted the maps by a
random id instead of the order of play. So "the last 10 maps" were sometimes not the last 10, and Cloud9's
recent defense looked better than it was. A new test now compares that window with the match list.

## 4. Let drafts compete, then test the look like code

The first interface was correct, and it looked like every other dark dashboard. So three AI designers got the same
brief and the same real data, and each drew a start page, a Match Prep page and a team page. Three AI judges
compared the drafts: one as a coach, one as a designer, one as a hackathon judge. They did not agree. Two preferred
a draft that opened with the answer in one sentence, and one preferred the scoreboard with two halves. We kept the
scoreboard as the frame, because it works on every page, and took the best ideas of the others into it. On Match
Prep the board now says who has an edge, and on what. The first kills of the latest match are drawn on the map.
The logo came about in the same way: the AI drew three marks, showed each one in the menu bar and in the browser tab,
and we picked one.

The rule of this project became part of the look: a bar is bright only when the test calls a difference clear.
Later it caught one of our own pages, which showed two almost equal rates, 52.4% and 52.6%, with one of them
bright.

A page that looks right with "NRG" can break with "Shopify Rebellion Gold (2026)". So a script opened about 300
different pages at three window widths, those with the longest names first, and reported every text that touched
another one and everything wider than its box. It found faults on pages that had looked finished.

A picture also cannot show that a click works. Shortly before the end, a walk through the demo with real
clicks stopped at a link that did nothing: an invisible box lay over it. So a second script now asks the browser what
lies on top of every link and button of a page. It found the same fault on the boards of several pages.

## 5. An animation must not invent anything either

While an analysis runs, a robot holds the data of both teams, compares it, and lets the result go. ChatGPT made it:
three finished films with written instructions. The easy way is to play them from start to end and to write "100%" under
the last picture. That would be a small lie, because a film does not know whether the work is done.

So the rule came first: the robot may show only what the program really does. One run is the source for the list of
steps, the bar, the charts and the robot. A film holds its pose as long as the work takes. The percentage counts the
pieces of data that were read. While an AI writes, there is no percentage, because nobody can know it.

Then came the check: tests play whole analyses with a clock of their own, also slow, paused, canceled and failed
ones. They fail when the robot says "complete" before the result is there, when it moves in a pause, or when a word
stands where the film has no eye. And the tests were tested, too: we broke the code on purpose to see them fail.

The robot also needed something to do while it waits. Claude Code wrote that movement with the drawing program of
ChatGPT's films. First it drew a picture that already existed and compared the two, so that it stays the same robot. Then a
script tried every moment at which somebody can click on "Generate analysis": is the robot close enough to the pose in
which its work begins? The script said yes. But pictures of the real page showed each hand twice for a moment. The
script had measured the head and the chest, and not the hands: a fingertip could be 70 pixels away. Now the hands come
back together with the head, and it is 17 pixels at most. A check only sees what it is told to look at.

The sound of the robot got the same rule. ChatGPT made it as one recording of twelve seconds, and an analysis can take
two minutes. So a script cut it into parts, and the program plays them as the work goes on. Claude Code built this and
could not hear the result. It could measure it: a test browser recorded what the page really plays, and a script compared
that with the pictures of the film, looked for clicks and holes, and counted the last notes. One of the tests ends the
work at 69 different moments. It found a case, a fiftieth of a second long, in which the last note would have been played
twice.

## 6. Try the expensive part without paying for it

Every real AI report costs money, so nobody likes to try what happens when it goes wrong. For this, a small program on
the PC plays the AI service. It answers like the real one, or slowly, or with an error in the middle, or with "no credit
left", and it writes down every request. With it, Claude Code reviewed the AI part of the app once more, and found faults
in its own work that no look at the page had shown:

- When the credit ran out in the middle of a report, the app threw the finished steps away, although they were paid.
- After two rare endings of an answer, it asked the service again and again: eight paid requests in one test.
- It refused a correct report when the AI had written a short note before it.
- "Stop" did not reach the AI when the server cannot notice that a page was closed, as may happen in the public demo.

Then a second Claude Code agent, which had not written the code, got the same program and tried to break the repaired
version. It found seven more faults, which the first one had missed. The worst: a tab that was closed in the first second
after the click let the AI write a whole report for nobody. Another one: when the connection to the database broke, the
app went on asking the AI, although there was no data to read any more. All seven are repaired, and every fault in this
section is a test now. We also ran the new tests of the API against the old code, to see them fail.

What such a program cannot show is how good a report is. That still needs a real run, and a person who reads it.

## The same rule inside the product

The Scouting Desk is checked the same way, and the checks were checked too. A random wrong figure
with one decimal passes the simple test ("does this number exist in the data?") in 12% of cases, because
some other number happens to be the same. Next to its sample size, it passes in only 2%. So the evidence
line with its decimal, not the sentence, is the part to rely on, and the app says so. Details are in
[METHODOLOGY.md](METHODOLOGY.md#10-scouting-desk).

## What we would tell another team

1. Write the rule, then the check, then the feature.
2. Give the AI a definition, a boundary and test cases.
3. For numbers, a second calculation is worth more than a second opinion.
4. Ask a reviewer to prove the work wrong. "Please review" gets approval, "please disprove" gets findings.
5. Test a page with the longest name in the data, not with the one in the demo.
6. Click through the whole demo before you call a page finished. A picture of a button is not a button.
7. A progress display is a claim, too. Let it count real work, or let it say nothing.
8. Build a stand-in for every service that costs money, and let it fail in every way you can think of.
