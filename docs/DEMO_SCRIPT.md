# Demo script (2 min 50 s)

A walkthrough for the submission video or a live demo. The story: *a coach preparing for NRG
uses Cloud9 Esports Intelligence to scout them, check one player, and leave with a report.*
Narration is about 380 words, a comfortable pace for under three minutes.

## Before recording

- Run the production build (see README, *Running a demo*), with the browser window at
  1440 × 900 or wider and the zoom at 100%.
- Scope bar: **All** circuits, all events, all maps, invalid games off.
- Close other tabs and notifications. Record only the browser window.
- Open these pages in order, or bookmark them:
  1. `/`
  2. `/teams/97` (NRG)
  3. `/teams/compare?a=79&b=97`
  4. `/players/<NRG player id>` (pick one from the NRG roster)
  5. the most recent Cloud9 vs NRG map, from `/matches?team=79&opponent=97`
  6. `/utility?team=97`
  7. `/operator`
  8. `/assistant?kind=compare&team=79&team_b=97`
- Do one dry run. Template mode is instant. Claude mode takes longer, so if you use it, generate
  the report once beforehand and cut the wait in editing.

## Script

| Time | Screen | Narration |
|---|---|---|
| 0:00 – 0:15 | Overview | "Cloud9 Esports Intelligence turns the official GRID VALORANT feed, over 800 series and nearly 2,000 maps, into a scouting tool for coaches. Every number you'll see is computed from that data, with its sample size." |
| 0:15 – 0:30 | Overview: change the scope bar to **VCT**, then back | "One scope bar filters everything: circuit, event, map and dates. It lives in the URL, so any view can be shared with the staff." |
| 0:30 – 0:55 | NRG team profile: strengths and weaknesses panel, then the map pool | "Say we play NRG next. Their profile shows record, map pool, sides, pistols and economy. NRG wins 8.5% of eco and semi-eco rounds across 82 rounds, versus 16.0% for the league. Cloud9 can review those low-buy rounds; this is an observation, not a cause." |
| 0:55 – 1:15 | Compare Cloud9 vs NRG | "Head to head, the comparison puts both teams against the league on the same rounds, with sample sizes next to every bar, plus a map matrix for veto prep." |
| 1:15 – 1:35 | Player profile | "On players, we see opening duels, KAST, ADR, two headshot measures, and tendencies against players in the same role. [Name one tendency the chosen player actually shows, for example: this player takes more first duels than other duelists, so that's where our utility goes.]" |
| 1:35 – 1:55 | Match analysis: round timeline, click a round to show the kill feed | "Every map breaks down round by round: buys, first blood, plant site, win condition, and the kill feed with positions." |
| 1:55 – 2:15 | Utility (NRG), then Operator | "Utility analytics shows when abilities are used, before or after the plant, how usage differs in won and lost rounds, and the team's recurring opening sequences. The Operator profiler shows who buys it, when they get kills, and from where." |
| 2:15 – 2:45 | AI Scouting Assistant: Matchup, **Generate report**, scroll the findings, point at the Grounding check | "Finally, the AI Scouting Assistant. It reads the same statistics through read-only tools and writes a matchup report. Each finding is either an observation, with its evidence and sample, or a hypothesis to verify on VOD. Then every figure is checked against the data: here, all of them trace back." |
| 2:45 – 2:50 | Click **Save to reports** | "Save it, export it to Markdown, and it's ready for the team meeting." |

## Fallbacks

- **Claude mode is slow or unavailable:** template mode produces the same report structure
  offline. Say: "This is the offline engine. Claude mode uses the same tools and the same
  checks."
- **A page is still loading:** keep talking about the previous view. Every page shows skeletons,
  never empty charts.
- **Numbers differ from earlier takes:** they won't for the same scope, because the data is
  historical. If you changed the scope bar, reset it to *All*.
