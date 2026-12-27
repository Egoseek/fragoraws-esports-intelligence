# Notices

## Code

The source code in this repository is released under the [MIT License](LICENSE). That license does
not cover the match data described below.

## Match data

Match data is provided by GRID. The app runs on the data of the *Sky's The Limit 2026* hackathon,
which is **not included in this repository**. It is licensed separately, for building and judging
hackathon projects only. It may not be redistributed or used commercially. Read the license in the
[official data repository](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter) before
you download it.

- GRID series event files: © GRID eSports GmbH and Riot Games, Inc.
- Ability supplements, indexes, metadata and data documentation: © 2026 Cloud9 Esports, Inc.

The screenshots in `docs/screenshots/` show the app's results for the hackathon's judges and
organizers. They are not a copy of the data.

The sample data and the public demo contain no GRID data. A program of this project invents their teams,
players and matches (`backend/pipeline/sample.py`).

## Map callouts

Map callout names and positions are downloaded during setup from the public
[valorant-api.com](https://valorant-api.com). They are not stored in this repository, and no game
art is bundled.

## Typefaces

The saved sheets (pictures and PDFs) use parts of two typefaces, both under the SIL Open Font License 1.1:

- Special Gothic, © 2023 [The Special Gothic Project Authors](https://github.com/AlistairMcCready/Special-Gothic)
- JetBrains Mono, © 2020 [The JetBrains Mono Project Authors](https://github.com/JetBrains/JetBrainsMono)

The files in `frontend/public/fonts/` are made by `scripts/make_sheet_fonts.py`: fixed widths and weights, and only
Latin letters (JetBrains Mono also Greek and Cyrillic). The license texts stand next to them.

## The robot of the analyses

The robot analyst and its sound were made with ChatGPT (GPT-6.3 Astra, Extra High) and supplied by the developer of
this project.

The robot came as a finished asset: three silent films and a list with the places of its eyes and its chest display in
every picture. The films were rendered with a small C++ program that builds the robot from its own shapes. That program
is not part of this repository, and no game art is used. The files are in `frontend/public/robot/`, together with
still pictures taken from the films. The app writes the words in the eyes and on the chest itself
(`frontend/src/lib/robot/displays.ts`, based on a helper that came with the films).

Two more silent films show how the robot waits while it has no work: `idle.mp4` in the match analysis and `teaser.mp4` on
the start page. Claude Code wrote this movement and rendered it with the same program. The robot itself is unchanged.

The sound came as one recording of twelve seconds that belongs to the long film. `scripts/cut_robot_sound.py` cut it into
the four files in `frontend/public/robot/sound/`. No other sound was added, and everything that the app plays comes from
these files.

## Trademarks and affiliation

VALORANT is a trademark of Riot Games, Inc. The names of Cloud9, JetBrains, GRID, and the teams,
players and events shown in the app belong to their owners. The app uses no official logos and no portraits:
the emblems in the analyses are its own shapes with the short name of a team, and the mark of the app (a blue and a
white wing with a small green pair above them) was drawn for this project and is not the logo of any of them.

This is an independent hackathon entry. It is not affiliated with or endorsed by Riot Games, Cloud9,
JetBrains or GRID.

Cloud9 Esports Intelligence isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot
Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all
associated properties are trademarks or registered trademarks of Riot Games, Inc.
