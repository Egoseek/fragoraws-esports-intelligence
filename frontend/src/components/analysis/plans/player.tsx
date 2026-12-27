"use client";

import { useMemo } from "react";
import { inColumns, namedColumns, NARROW, overTime, skyline, TONE } from "@/lib/analysis/layouts";
import type { ChartProps, Plan, Size } from "@/lib/analysis/show";
import {
  PLAYER_WINDOW,
  playerAgents,
  playerAgentSeats,
  playerForm,
  playerFound,
  playerGames,
  playerHabits,
  playerMaps,
  playerMapSeats,
  playerMoments,
  playerPeers,
  playerPoints,
  playerRange,
  playerSkyline,
  playerWeapons,
  playerWeaponSeats,
  seedsOf,
  type PlayerNumbers,
} from "@/lib/analysis/subjects";
import { mapName, num, pct, plural, prettyId } from "@/lib/format";
import { CUES } from "@/lib/robot/scene";
import { Legend } from "../chart-parts";
import { Columns, type PileEnd } from "../columns";
import { Skyline } from "../skyline";
import { TimeChart } from "../time";
import { Wheel } from "../wheel";
import { addingUp, reading, sortingAndReading, throughTime } from "./work";

type Props = ChartProps<PlayerNumbers>;
const player = ({ who, profile }: PlayerNumbers) => ({ tone: who, name: profile.player.name });
/** So many columns have room next to each other. */
const columnsIn = ({ w, rem }: Pick<Size, "w" | "rem">) => (w < NARROW * rem ? 6 : 10);

function MatchesChart({ a, ...size }: Props) {
  const seats = useMemo(() => playerSkyline(a), [a]);
  return (
    <Skyline
      {...size}
      seats={seats}
      of={[player(a)]}
      figures={[
        { show: ({ up }) => num(up.bright), label: () => `kills in ${plural(a.profile.totals.rounds, "round")}` },
        { show: ({ down }) => num(down.dim), label: () => "deaths" },
        { show: ({ up, down }) => (down.dim ? num(up.bright / down.dim, 2) : "–"), label: () => "kills per death" },
      ]}
    >
      One column is one match<span className="phone:hidden">, the oldest on the left</span>. Above: kills. Below: deaths.
    </Skyline>
  );
}

function HabitsChart({ a, ...size }: Props) {
  const habits = playerHabits(a);
  if (habits.length < 3) return <p className="chart-pop mt-4 max-w-xl text-lg text-pretty text-muted-foreground">There are not enough rounds to compare the habits of {a.profile.player.name} with {playerPeers(a)}.</p>;
  return <Wheel {...size} labels={habits.map((h) => h.label)} shapes={[{ ...player(a), corners: habits }]} step={0.2} average={`Average of ${playerPeers(a)}`} />;
}

/** Kills per death at the end of a pile, and what it is made of. */
const ratio = (x: { kd: number | null; kills: number; deaths: number }): PileEnd => ({ value: x.kd, show: (v) => num(v, 2), note: `${num(x.kills)}–${num(x.deaths)}` });

function AgentsChart({ a, ...size }: Props) {
  const most = columnsIn(size);
  const seats = useMemo(() => playerAgentSeats(a, most), [a, most]);
  return (
    <Columns {...size} seats={seats} columns={playerAgents(a, most).map((x, i) => ({ key: x.agent_id ?? `${i}`, name: x.agent_name ?? "Unknown", up: ratio(x) }))}>
      <Legend of={[player(a)]} className="absolute bottom-0 left-0 bg-(--ground)">
        <span className="text-faint">Kills per death with each agent. Above: kills. Below: deaths.</span>
      </Legend>
    </Columns>
  );
}

function MapsChart({ a, ...size }: Props) {
  const most = columnsIn(size);
  const seats = useMemo(() => playerMapSeats(a, most), [a, most]);
  return (
    <Columns {...size} seats={seats} columns={playerMaps(a, most).map((x) => ({ key: x.map, name: mapName(x.map), map: x.map, up: ratio(x) }))}>
      <Legend of={[player(a)]} className="absolute bottom-0 left-0 bg-(--ground)">
        <span className="text-faint">Kills per death on each map. Above: kills. Below: deaths.</span>
      </Legend>
    </Columns>
  );
}

function WeaponsChart({ a, ...size }: Props) {
  const most = columnsIn(size) - 1;
  const seats = useMemo(() => playerWeaponSeats(a, most), [a, most]);
  return (
    <Columns {...size} seats={seats} columns={playerWeapons(a, most).map((x) => ({ key: x.weapon, name: prettyId(x.weapon), up: { value: x.kills, show: (v) => num(v), note: pct(x.headshots / Math.max(1, x.kills)) } }))}>
      <Legend of={[player(a)]} className="absolute bottom-0 left-0 bg-(--ground)">
        <span className="text-faint">Kills with each weapon. Bright, and in percent: the final hit was to the head.</span>
      </Legend>
    </Columns>
  );
}

function FormChart({ a, ...size }: Props) {
  const form = playerForm(a);
  return (
    <TimeChart {...size} lines={[{ ...player(a), form }]} {...playerRange(form)} show={(v) => num(v)}>
      Mark: one match. Line: damage per round over the last {PLAYER_WINDOW} matches
    </TimeChart>
  );
}

/** One player: every kill and every death, then the habits, the agents, the maps and the weapons. */
export const PLAYER: Plan<PlayerNumbers> = {
  loading: "Loading the player",
  points: (a) => ({ n: playerPoints(a), seeds: seedsOf(playerPoints(a), a.who) }),
  stages: [
    {
      key: "matches",
      timing: "skyline",
      title: "Matches",
      doing: "Reading every match",
      soon: "Every kill and every death",
      done: ({ profile: d }) => `${plural(d.trend.length, "match", "matches")}, ${plural(d.totals.rounds, "round")}`,
      ms: 4800,
      Chart: MatchesChart,
      cue: CUES.matches,
      found: playerFound.matches,
      cloud: (a, room) => inColumns(room, playerSkyline(a), room.box("skyline"), skyline(room.rem)),
      work({ a }) {
        const games = playerGames(a);
        return sortingAndReading("skyline", games, addingUp(games, (g) => g.rounds, "rounds"), (g) => g.text, `${plural(a.profile.totals.rounds, "round")} in ${plural(a.profile.trend.length, "match", "matches")}`);
      },
    },
    {
      key: "habits",
      timing: "profile",
      title: "Habits",
      doing: "Comparing the habits",
      soon: "Against others with the same role",
      done: (a) => {
        const clear = playerHabits(a).filter((h) => h.clear).length;
        return clear ? plural(clear, "clear difference") : "No clear difference";
      },
      ms: 3800,
      Chart: HabitsChart,
      cue: CUES.habits,
      found: playerFound.habits,
      work: ({ a }) => (a.profile.tendencies.length < 3 ? undefined : reading("profile", playerHabits(a), (h) => `${h.label}: ${h.text} against ${playerPeers(a)}`)),
    },
    {
      key: "agents",
      timing: "columns",
      title: "Agents",
      doing: "Sorting by agent",
      soon: "Kills and deaths with each one",
      done: ({ profile: d }) => plural(d.agents.length, "agent"),
      ms: 4200,
      Chart: AgentsChart,
      cue: CUES.agents,
      found: playerFound.agents,
      cloud(a, room) {
        const [seats, place] = [playerAgentSeats(a, columnsIn({ w: room.chart.w, rem: room.rem })), room.box("columns")];
        return inColumns(room, seats, place, namedColumns(seats.columns, false, place.w, place.h, room.rem));
      },
      work: ({ a, w, rem }) =>
        sortingAndReading(
          "columns",
          playerAgents(a, columnsIn({ w, rem })),
          (x) => `Sorting the kills by agent: ${x.agent_name ?? "Unknown"}`,
          (x) => `${x.agent_name ?? "Unknown"}: ${plural(x.maps, "map")}, ${num(x.adr, 1)} damage per round`,
        ),
    },
    {
      key: "maps",
      timing: "columns",
      title: "Maps",
      doing: "Rating every map",
      soon: "Kills and deaths on each one",
      done: ({ profile: d }) => plural(d.maps.length, "map"),
      ms: 4400,
      Chart: MapsChart,
      cue: CUES.maps,
      found: playerFound.maps,
      cloud(a, room) {
        const [seats, place] = [playerMapSeats(a, columnsIn({ w: room.chart.w, rem: room.rem })), room.box("columns")];
        return inColumns(room, seats, place, namedColumns(seats.columns, true, place.w, place.h, room.rem));
      },
      work: ({ a, w, rem }) =>
        sortingAndReading(
          "columns",
          playerMaps(a, columnsIn({ w, rem })),
          (x) => `Sorting the kills by map: ${mapName(x.map)}`,
          (x) => `${mapName(x.map)}: ${plural(x.maps, "map")}, ${num(x.adr, 1)} damage per round`,
        ),
    },
    {
      key: "weapons",
      timing: "columns",
      title: "Weapons",
      doing: "Counting the weapons",
      soon: "Kills with each one",
      done(a) {
        const [first] = playerWeapons(a, 1);
        return first ? `${prettyId(first.weapon)}: ${plural(first.kills, "kill")}` : "No kills";
      },
      ms: 4200,
      Chart: WeaponsChart,
      cue: CUES.weapons,
      found: playerFound.weapons,
      cloud(a, room) {
        const [seats, place] = [playerWeaponSeats(a, columnsIn({ w: room.chart.w, rem: room.rem }) - 1), room.box("columns")];
        return inColumns(room, seats, place, namedColumns(seats.columns, false, place.w, place.h, room.rem));
      },
      work: ({ a, w, rem }) =>
        sortingAndReading(
          "columns",
          playerWeapons(a, columnsIn({ w, rem }) - 1),
          (x) => `Sorting the kills by weapon: ${prettyId(x.weapon)}`,
          (x) => `${prettyId(x.weapon)}: ${plural(x.kills, "kill")}, ${num(x.headshots)} to the head`,
        ),
    },
    {
      key: "form",
      timing: "form",
      title: "Form",
      doing: "Following the form",
      soon: "Damage per round over time",
      done: ({ profile: d }) => `${num(d.totals.adr, 1)} damage per round`,
      ms: 4200,
      Chart: FormChart,
      cue: CUES.form,
      found: playerFound.form,
      cloud(a, room) {
        const form = playerForm(a);
        return overTime(room, playerMoments(a), [form], playerRange(form).range, room.chart, room.rem);
      },
      work({ a, ...size }) {
        const form = playerForm(a);
        return throughTime([form], playerRange(form).range, size, (v) => `${num(v, 1)} damage per round`, "Putting the matches in order of time");
      },
    },
  ],
};
export const playerColors = (a: PlayerNumbers) => [TONE[a.who]];
