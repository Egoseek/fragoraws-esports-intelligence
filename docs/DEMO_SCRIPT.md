# Demo video: the script

The [demo video](https://youtu.be/m-bPhU0Gkac) is 2:54 long. It shows the running app with the official GRID data, on the developer's own PC. The live demo is the
same app with invented teams.

| Time | On the screen | Spoken |
|---|---|---|
| 0:00 – 0:14 | **The question.** The start page: "Who do you play next?", the teams, and the size of the data | Tonight, a coach prepares for the next opponent. There are hundreds of percentages. Which ones can you trust? This is Fragora WS, built on official GRID data: more than 800 series, 160 teams. |
| 0:14 – 0:35 | **Match Prep.** NRG is chosen. The scoreboard names the edges, then the strip about Corrode: the fact with its rounds, and the hypothesis below it | I choose NRG, and the scoreboard gives the answer: an edge on Corrode, and on defense. On Corrode, NRG win 64 percent of their rounds. Cloud9 win 41. The fact comes first, with its number of rounds. What it may mean is marked as a hypothesis, to check on video. |
| 0:35 – 0:58 | **The rounds behind a number.** The strip about lost full buys, the list of these rounds, and one of them played back on the map | It is honest about our own team, too. With a full buy, Cloud9 beat a low buy in 70 percent of the rounds. The average is 80. And here are the rounds they lost. In this one, Cloud9 had the better weapons, the first kill and the plant, and still lost. That is a round to watch together. |
| 0:58 – 1:09 | **No verdict.** The strip about Bind: too few maps, so the app does not take a side | And it says when it does not know. On Bind, Cloud9 won 26 of 31 rounds, but on only two maps. So there is no verdict. |
| 1:09 – 1:30 | **Utility and the Operator.** NRG's most frequent openings, where they use utility on Corrode, the Operator profile of mada, and the map of the Operator kills | NRG's most frequent opening is Omen's smoke, then Sova's recon: 25 rounds, 60 percent won. This is where they use utility on Corrode. And the Operator? On defense, mada holds it in 23 percent of the rounds. On attack, in 3. And this is where the kills came from. |
| 1:30 – 1:53 | **AI match analysis.** The robot analyst takes the rounds of both teams, plays 10,000 matches, and shows the result with its test on past matches | The robot analyst takes the data of both teams in its hands. Every point of light is one round. Then it plays ten thousand matches between them. NRG win 55 percent. We tested that number, too: on 629 past matches, the favorite got 73 percent, and won 74. |
| 1:53 – 2:13 | **JetBrains tools.** The clutch rates and the match plan as Markdown, both written by Junie in WebStorm. Then PyCharm: tests, debugger, database | Junie, the JetBrains coding agent, wrote two of these features in WebStorm. The clutch rates: we checked them for all 811 players, and every count matched. And the match plan as a Markdown file, for the notes of the team. In PyCharm, we ran the tests, debugged a live request, and checked the database. |
| 2:13 – 2:33 | **Scouting Desk.** The form, then the click and the AI at work on a real report (the waiting time is cut out). Then this report with its observations, a hypothesis and the figure check | The Scouting Desk writes a full report, with AI or with fixed rules. The AI never sees the raw data, only ten read-only tools. Every finding is an observation with its evidence, or a hypothesis. Then the app checks the figures, and lists what does not match. |
| 2:33 – 2:46 | **We test our own advice.** The method page with the test of the flags on later matches | And we tested our own advice. We set the flags on the first half of each team's maps, then looked at the second half. 74 percent still pointed the same way. Without a flag, only 53. |
| 2:46 – 2:54 | **End card.** Name and address of the live demo | Fragora WS. Prepare the next match, and know how sure you are. |

## How it was made

- Every page is the real app, recorded in a browser. A small program moves the pointer, so that each take can be repeated.
- The AI report in the Scouting Desk is real, and it was made for this video, in one try. The click and the AI at work are from
  this run; the waiting time in between is cut out. The form before it and the saved report after it were filmed separately.
- The speaker is an AI voice from ElevenLabs. The robot and its sound were made with ChatGPT.
- Claude Code recorded the pages, cut the video and wrote the subtitles.

## To show the app live

1. Open **Match Prep** and choose the opponent. Read the scoreboard, then one strip: first the fact, then the hypothesis.
2. Open the rounds behind a number and play one of them.
3. Show a map with too few games: the app gives no verdict.
4. Open **Utility Analytics** and **Operator Profiler** for the opponent.
5. Start **AI Matchup**. It takes about half a minute.
6. In the **Scouting Desk**, write a report with the offline rules. They are free and answer at once.
