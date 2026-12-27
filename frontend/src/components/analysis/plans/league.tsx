"use client";

import { useMemo } from "react";
import { ATTACK, DEFENSE, inColumns, namedColumns, NARROW, PAPER } from "@/lib/analysis/layouts";
import type { ChartProps, Plan, Size } from "@/lib/analysis/show";
import { leagueFound, leagueMaps, leaguePoints, leagueSeats, roundsPerPoint, type LeagueNumbers } from "@/lib/analysis/subjects";
import { mapName, num, pct, plural } from "@/lib/format";
import { useOurs } from "@/lib/queries";
import { CUES } from "@/lib/robot/scene";
import { Legend, type Named, type Tone } from "../chart-parts";
import { Columns } from "../columns";
import { Ranking, ranking, rankingMs, type Measure, type Row } from "../ranking";
import { addingUp, sortingAndReading } from "./work";

type Props = ChartProps<LeagueNumbers>;
const SIDES: Named[] = [
  { tone: "attack", name: "Attack" },
  { tone: "defense", name: "Defense" },
];
const mapsIn = ({ w, rem }: Pick<Size, "w" | "rem">) => (w < NARROW * rem ? 7 : 13);

function MapsChart({ a, ...size }: Props) {
  const most = mapsIn(size);
  const seats = useMemo(() => leagueSeats(a, most), [a, most]);
  const unit = roundsPerPoint(a);
  return (
    <Columns
      {...size}
      timing="opening"
      seats={seats}
      columns={leagueMaps(a, most).map((m) => ({
        key: m.map,
        name: mapName(m.map),
        map: m.map,
        up: { value: m.atk_round_win_rate, show: (v) => pct(v), lit: m.favors === "attack" ? "attack" : undefined },
        down: { value: m.atk_round_win_rate === null ? null : 1 - m.atk_round_win_rate, show: (v) => pct(v), lit: m.favors === "defense" ? "defense" : undefined },
      }))}
    >
      <Legend of={SIDES} className="absolute bottom-0 left-0 bg-(--ground)">
        <span className="text-faint">
          Rounds won, in color: a clear difference.<span className="phone:hidden"> One point is {plural(unit, "round")}.</span>
        </span>
      </Legend>
    </Columns>
  );
}

const TEAM_MEASURES: Measure[] = [
  { label: "Rounds won", show: (v) => pct(v, 1) },
  { label: "On attack", show: (v) => pct(v, 1) },
  { label: "On defense", show: (v) => pct(v, 1) },
];
const PLAYER_MEASURES: Measure[] = [
  { label: "Damage per round", show: (v) => num(v, 1) },
  { label: "Kills per death", show: (v) => num(v, 2) },
  { label: "First kills in 100 rounds", show: (v) => num(v, 1) },
];
const AGENT_MEASURES: Measure[] = [
  { label: "Share of line-ups", show: (v) => pct(v) },
  { label: "Maps won", show: (v) => pct(v, 1) },
];

/** Our own teams and players are blue, also between all others. */
const useTone = (): ToneOf => {
  const ours = useOurs();
  return (teamId) => (ours.has(teamId ?? "") ? "us" : "them");
};
type ToneOf = (teamId: string | null | undefined) => Tone;
const noTone: ToneOf = () => "none";

const teams = (a: LeagueNumbers, toneOf = noTone): Row[] => a.team_comparison.map((t) => ({ key: t.team_id, name: t.name, tone: toneOf(t.team_id), values: [t.round_win_rate, t.atk_round_win_rate, t.def_round_win_rate] }));
const players = (a: LeagueNumbers, toneOf = noTone): Row[] => a.top_players.map((p) => ({ key: p.player_id, name: p.name, tone: toneOf(p.team_id), values: [p.adr, p.kd, p.fkpr === null ? null : p.fkpr * 100] }));
const agents = (a: LeagueNumbers): Row[] => a.agent_meta.slice(0, 10).map((x) => ({ key: x.agent, name: x.name, tone: "none", values: [x.pick_rate, x.win_rate] }));

function TeamsChart({ a }: Props) {
  const toneOf = useTone();
  return (
    <Ranking wide measures={TEAM_MEASURES} rows={teams(a, toneOf)}>
      <p className="text-xs text-faint">The {a.team_comparison.length} teams with the most maps</p>
    </Ranking>
  );
}

function PlayersChart({ a }: Props) {
  const toneOf = useTone();
  return (
    <Ranking measures={PLAYER_MEASURES} rows={players(a, toneOf)}>
      <p className="text-xs text-faint">The {a.top_players.length} players with the most damage per round, of those with {num(a.top_players_min_rounds)} rounds or more</p>
    </Ranking>
  );
}

function AgentsChart({ a }: Props) {
  return (
    <Ranking measures={AGENT_MEASURES} rows={agents(a)}>
      <p className="text-xs text-faint">The {agents(a).length} agents that are picked most</p>
    </Ranking>
  );
}

/** All matches of the filters, for a question that names nobody. */
export const LEAGUE: Plan<LeagueNumbers> = {
  loading: "Loading all matches",
  points(a) {
    const n = leaguePoints(a);
    return { n, seeds: Array.from({ length: n }, () => ({ side: 0, color: PAPER })) };
  },
  stages: [
    {
      key: "maps",
      timing: "opening",
      title: "Maps",
      doing: "Reading every map",
      soon: "Attack and defense on each map",
      done: (a) => `${plural(a.kpis.games, "map")}, ${plural(a.kpis.rounds, "round")}`,
      ms: 4900,
      Chart: MapsChart,
      // The hands gather here, because it is the first stage.
      cue: { ...CUES.maps, act: "gather" },
      found: leagueFound.maps,
      cloud(a, room) {
        const [seats, place] = [leagueSeats(a, mapsIn({ w: room.chart.w, rem: room.rem })), room.box("columns")];
        return inColumns(room, seats, place, namedColumns(seats.columns, true, place.w, place.h, room.rem));
      },
      work({ a, w, rem }) {
        const maps = leagueMaps(a, mapsIn({ w, rem }));
        return sortingAndReading("opening", maps, addingUp(maps, (m) => m.rounds, "rounds"), (m) => `${mapName(m.map)}: ${plural(m.rounds, "round")}`);
      },
    },
    { key: "teams", timing: "players", title: "Teams", doing: "Comparing the teams", soon: "Rounds won by each team", done: (a) => `${plural(a.kpis.teams, "team")} in the data`, ms: rankingMs(3), Chart: TeamsChart, cue: CUES.teams, found: leagueFound.teams, work: ({ a }) => ranking(teams(a), TEAM_MEASURES) },
    { key: "players", timing: "players", title: "Players", doing: "Measuring the players", soon: "The most damage", done: (a) => `${plural(a.kpis.players, "player")} in the data`, ms: rankingMs(3), Chart: PlayersChart, cue: CUES.players, found: leagueFound.players, work: ({ a }) => ranking(players(a), PLAYER_MEASURES) },
    { key: "agents", timing: "players", title: "Agents", doing: "Counting the agents", soon: "Who is picked most", done: (a) => plural(a.agent_meta.length, "agent"), ms: rankingMs(2), Chart: AgentsChart, cue: { ...CUES.agents, act: "compare" }, found: leagueFound.agents, work: ({ a }) => ranking(agents(a), AGENT_MEASURES) },
  ],
};
export const leagueColors = () => [ATTACK, DEFENSE];
