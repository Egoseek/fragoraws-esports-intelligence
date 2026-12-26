"use client";

import { useMemo } from "react";
import { FORM_WINDOW, latest, PLAYER_MEASURES, roundsOf } from "@/lib/analysis/data";
import { inColumns, namedColumns, NARROW, overTime, skyline, TONE, type Range } from "@/lib/analysis/layouts";
import type { ChartProps, Plan, Size } from "@/lib/analysis/show";
import {
  seedsOf,
  teamBuys,
  teamBuySeats,
  teamFive,
  teamForm,
  teamFound,
  teamGames,
  teamMaps,
  teamMapSeats,
  teamMoments,
  teamRates,
  teamRounds,
  teamSkyline,
  type TeamNumbers,
} from "@/lib/analysis/subjects";
import { mapName, num, pct, plural } from "@/lib/format";
import { averageName } from "@/lib/teams";
import { Legend, type Named } from "../chart-parts";
import { Columns } from "../columns";
import { Ranking, sortingBy } from "../ranking";
import { nowReading, Skyline } from "../skyline";
import { TimeChart } from "../time";
import { Wheel } from "../wheel";
import { monthly, reading } from "./live";

type Props = ChartProps<TeamNumbers>;

const SIDES: Named[] = [
  { tone: "attack", name: "Attack" },
  { tone: "defense", name: "Defense" },
];
const team = ({ who, profile }: TeamNumbers) => ({ tone: who, name: profile.team.name });

function RoundsChart({ a, ...size }: Props) {
  const seats = useMemo(() => teamSkyline(a), [a]);
  const share = (p: { bright: number; dim: number }) => (p.bright + p.dim ? pct(p.bright / (p.bright + p.dim), 1) : "–");
  return (
    <Skyline
      {...size}
      seats={seats}
      of={SIDES}
      figures={[
        { show: ({ up, down }) => num(up.bright + up.dim + down.bright + down.dim), label: ({ up, down }) => `rounds, ${num(up.bright + down.bright)} won` },
        { show: ({ up }) => share(up), label: ({ up }) => `of ${num(up.bright + up.dim)} on attack won` },
        { show: ({ down }) => share(down), label: ({ down }) => `of ${num(down.bright + down.dim)} on defense won` },
      ]}
    >
      One point is one round, one column is one map<span className="phone:hidden">, the oldest on the left. Bright: won. Dim: lost</span>.
    </Skyline>
  );
}

function ProfileChart({ a, ...size }: Props) {
  const rates = teamRates(a);
  return <Wheel {...size} labels={rates.map((r) => r.label)} shapes={[{ ...team(a), corners: rates }]} step={0.05} average={averageName(a.profile.baseline_circuit)} />;
}

function BuysChart({ a, ...size }: Props) {
  const seats = useMemo(() => teamBuySeats(a), [a]);
  return (
    <Columns {...size} seats={seats} columns={teamBuys(a).map((b) => ({ key: b.buy, name: b.label, up: { value: b.rate, show: (v) => pct(v, 1), note: plural(b.n, "round") } }))}>
      <Legend of={[team(a)]} className="absolute bottom-0 left-0 bg-(--ground)">
        <span className="text-faint">Rounds won, by what the team bought. Bright points: won.</span>
      </Legend>
    </Columns>
  );
}

function PlayersChart({ a }: Props) {
  return (
    <Ranking rows={teamFive(a).map((p) => ({ key: p.player_id, name: p.name, tone: a.who, values: PLAYER_MEASURES.map((m) => m.of(p)) }))} measures={PLAYER_MEASURES}>
      <Legend of={[team(a)]}>
        <span className="text-faint">The latest five, with all of their rounds for this team</span>
      </Legend>
    </Ranking>
  );
}

const mapsIn = ({ w, rem }: Pick<Size, "w" | "rem">) => (w < NARROW * rem ? 7 : 10);

function MapsChart({ a, ...size }: Props) {
  const most = mapsIn(size);
  const seats = useMemo(() => teamMapSeats(a, most), [a, most]);
  return (
    <Columns
      {...size}
      seats={seats}
      columns={teamMaps(a, most).map((m) => ({
        key: m.map,
        name: mapName(m.map),
        map: m.map,
        up: { value: m.atk_round_win_rate, show: (v) => pct(v), note: `of ${m.atk_rounds}` },
        down: { value: m.def_round_win_rate, show: (v) => pct(v), note: `of ${m.def_rounds}` },
      }))}
    >
      <Legend of={SIDES} className="absolute bottom-0 left-0 bg-(--ground)">
        <span className="text-faint">Rounds won in percent. Bright points: won.</span>
      </Legend>
    </Columns>
  );
}

const SHARES: Range = [0.2, 0.8];

function FormChart({ a, ...size }: Props) {
  return (
    <TimeChart {...size} lines={[{ ...team(a), form: teamForm(a) }]} range={SHARES} ticks={[0.3, 0.4, 0.5, 0.6, 0.7]} middle={0.5} show={(v) => pct(v)}>
      Mark: one map. Line: rounds won over the last {FORM_WINDOW} maps
    </TimeChart>
  );
}

/** One team: its rounds become its profile, its buys, its maps and its form. */
export const TEAM: Plan<TeamNumbers> = {
  loading: "Loading the team",
  points: (a) => {
    const n = teamRounds(a.log).length;
    return { n, seeds: seedsOf(n, a.who) };
  },
  stages: [
    {
      key: "rounds",
      timing: "skyline",
      title: "Rounds",
      doing: "Reading every round",
      soon: "Every round the team played",
      done: ({ log }) => `${plural(roundsOf(log), "round")}, ${plural(log.maps.length, "map")}`,
      ms: 4800,
      Chart: RoundsChart,
      found: teamFound.rounds,
      cloud: (a, room) => inColumns(room, teamSkyline(a), room.box("skyline"), skyline(room.rem)),
      live: ({ a }) => nowReading(teamGames(a), (part) => `Loading ${num(roundsOf(a.log) * part)} rounds`, `${plural(roundsOf(a.log), "round")} on ${plural(a.log.maps.length, "map")}`),
    },
    {
      key: "profile",
      timing: "profile",
      title: "Profile",
      doing: "Drawing the profile",
      soon: "Ten rates against the average",
      done: (a) => {
        const [good, bad] = ["strength", "weakness"].map((v) => a.profile.strengths_weaknesses.filter((f) => f.verdict === v).length);
        return good + bad ? `${plural(good, "strength")}, ${plural(bad, "weakness", "weaknesses")}` : "Close to the average";
      },
      ms: 3800,
      Chart: ProfileChart,
      found: teamFound.profile,
      live: ({ a }) => reading("profile", teamRates(a), (r) => `${r.label}: ${pct(r.rate, 1)}, the average is ${pct(r.average, 1)}`),
    },
    {
      key: "buys",
      timing: "columns",
      title: "Buys",
      doing: "Sorting the rounds by buy",
      soon: "Pistols, low buys, full buys",
      done: (a) => `${plural(teamBuys(a).length, "kind")} of rounds`,
      ms: 4200,
      Chart: BuysChart,
      found: teamFound.buys,
      cloud(a, room) {
        const [seats, place] = [teamBuySeats(a), room.box("columns")];
        return inColumns(room, seats, place, namedColumns(seats.columns, false, place.w, place.h, room.rem));
      },
      live: ({ a }) => reading("columns", teamBuys(a), (b) => `${b.label}: ${num(b.won)} of ${plural(b.n, "round")} won`, "Looking up what they bought"),
    },
    {
      key: "players",
      timing: "players",
      title: "Players",
      doing: "Measuring the players",
      soon: "The latest five",
      done: (a) => `${plural(teamFive(a).length, "player")}, ${PLAYER_MEASURES.length} measures`,
      ms: 5000,
      Chart: PlayersChart,
      found: teamFound.players,
      live: () => sortingBy(PLAYER_MEASURES),
    },
    {
      key: "maps",
      timing: "columns",
      title: "Maps",
      doing: "Rating every map",
      soon: "Attack and defense on each map",
      done: ({ profile }) => plural(profile.maps.length, "map"),
      ms: 4400,
      Chart: MapsChart,
      found: teamFound.maps,
      cloud(a, room) {
        const [seats, place] = [teamMapSeats(a, mapsIn({ w: room.chart.w, rem: room.rem })), room.box("columns")];
        return inColumns(room, seats, place, namedColumns(seats.columns, true, place.w, place.h, room.rem));
      },
      live: ({ a, w, rem }) => reading("columns", teamMaps(a, mapsIn({ w, rem })), (m) => `${mapName(m.map)}: ${plural(m.maps_won, "win")} on ${plural(m.maps, "map")}, ${pct(m.round_win_rate)} of the rounds`, "Sorting the rounds by map"),
    },
    {
      key: "form",
      timing: "form",
      title: "Form",
      doing: "Following the form",
      soon: "Every map over time",
      done: ({ log }) => `Last maps: ${latest(log).join(" of ")}`,
      ms: 4200,
      Chart: FormChart,
      found: teamFound.form,
      cloud: (a, room) => overTime(room, teamMoments(a), [teamForm(a)], SHARES, room.chart, room.rem),
      live: ({ a, ...size }) => monthly([teamForm(a)], SHARES, size, (v) => pct(v), "Putting the maps in order of time"),
    },
  ],
};
export const teamColors = (a: TeamNumbers) => [TONE[a.who]];
