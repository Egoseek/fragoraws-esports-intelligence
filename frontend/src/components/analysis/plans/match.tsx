"use client";

import { useMemo } from "react";
import {
  doingText,
  doneText,
  findingsOf,
  FORM_WINDOW,
  formOf,
  mapRows,
  meetings,
  offAverage,
  PLAYER_MEASURES,
  profileAxes,
  roundPoints,
  roundsOf,
  situationName,
  STAGES,
  verdict,
  WHO,
  type Analysis,
  type StageKey,
  type Who,
} from "@/lib/analysis/data";
import type { Ends } from "@/lib/analysis/look";
import { board, boards, hill, inColumns, inHands, namedColumns, overTime, piles, THEM, TONE, US, wall, type Moment, type Range, type Seats } from "@/lib/analysis/layouts";
import type { ChartProps, Plan, Stage } from "@/lib/analysis/show";
import type { S } from "@/lib/api";
import { mapName, num, pct, plural, points } from "@/lib/format";
import { isClear } from "@/lib/prep";
import { CUES } from "@/lib/robot/scene";
import { averageOfBoth } from "@/lib/teams";
import { Legend, type Named } from "../chart-parts";
import { Columns, type PileEnd } from "../columns";
import { Ranking, ranking, type Row } from "../ranking";
import { ResultChart } from "../result";
import { readingRounds, RoundsChart } from "../rounds";
import { countingMatches, SimulationChart } from "../simulation";
import { SituationsChart } from "../situations";
import { TimeChart } from "../time";
import { Wheel } from "../wheel";
import { nothingToCount, reading, sortingAndReading, throughTime } from "./work";

/** Two teams against each other. Ours is blue and on the left. */
export const MATCH_ENDS: Ends = [{ color: US }, { color: THEM }];

/** So many matches are simulated, and each one gets a point. The points are there before the answer of the API. */
const MATCHES = 10_000;

const names = (a: Analysis): (Named & { tone: "us" | "them" })[] => WHO.map((who) => ({ tone: who, name: a.prep[who].name }));
const signed = (v: number | null) => (v === null ? "–" : `${v >= 0 ? "+" : "−"}${points(Math.abs(v))}`);

function ProfileChart({ a, ...size }: ChartProps<Analysis>) {
  const axes = profileAxes(a.prep);
  return (
    <Wheel
      {...size}
      labels={axes.map((x) => x.label)}
      shapes={names(a).map((team) => ({
        ...team,
        corners: axes.map((x) => {
          const side = x[team.tone];
          const gap = offAverage(side);
          return { gap, text: signed(gap), clear: !!side && isClear(side) };
        }),
      }))}
      step={0.05}
      average={averageOfBoth(a.prep.us.baseline_circuit, a.prep.them.baseline_circuit)}
    />
  );
}

const players = (a: Analysis): Row[] => WHO.flatMap((who) => a.prep[who].lineup.map((p) => ({ key: `${who}${p.player_id}`, name: p.name, tone: who, values: PLAYER_MEASURES.map((m) => m.of(p)) })));

function PlayersChart({ a }: ChartProps<Analysis>) {
  return (
    <Ranking rows={players(a)} measures={PLAYER_MEASURES}>
      <Legend of={names(a)}>
        <span className="text-faint">The latest five of each team, with all of their rounds</span>
      </Legend>
    </Ranking>
  );
}

/** The rounds pile up at their maps: ours above, theirs below. */
function onMaps(a: Analysis): Seats {
  const maps = mapRows(a.prep).map((m) => m.map);
  return {
    columns: maps.length,
    of: roundPoints(a.logs).map((r) => {
      const column = maps.indexOf(r.map);
      return column < 0 ? undefined : { column, up: !r.who, bright: r.won, color: TONE[WHO[r.who]] };
    }),
  };
}

function MapsChart({ a, ...size }: ChartProps<Analysis>) {
  const seats = useMemo(() => onMaps(a), [a]);
  const end = (m: S["PrepMap"], who: Who): PileEnd => {
    const team = m[who];
    return { value: team?.round_win_rate ?? null, show: (v) => pct(v), note: team ? `${team.maps_won}–${team.maps - team.maps_won}` : "0–0", lit: m.edge === who ? who : undefined };
  };
  return (
    <Columns {...size} seats={seats} columns={mapRows(a.prep).map((m) => ({ key: m.map, name: mapName(m.map), map: m.map, up: end(m, "us"), down: end(m, "them") }))}>
      <Legend of={names(a)} className="absolute bottom-0 left-0 bg-(--ground)">
        <span className="text-faint">Rounds won in percent, maps won and lost. In color: a clear edge.</span>
      </Legend>
    </Columns>
  );
}

/** Nearly every map lies in this part, the others stand on its edge. */
const SHARES: Range = [0.2, 0.8];
const forms = (a: Analysis) => a.logs.map(formOf);

function FormChart({ a, ...size }: ChartProps<Analysis>) {
  const met = meetings(a.logs);
  const lines = forms(a);
  return (
    <TimeChart {...size} lines={names(a).map((team, i) => ({ ...team, form: lines[i] }))} range={SHARES} ticks={[0.3, 0.4, 0.5, 0.6, 0.7]} middle={0.5} show={(v) => pct(v)} marks={met.map((m) => ({ time: m.time, text: `${m.us}–${m.them}` }))}>
      Mark: one map. Line: rounds won over the last {FORM_WINDOW} maps
      {met.length > 0 && ". Dashed: matches against each other"}
    </TimeChart>
  );
}

/** The words of a stage stand in lib/analysis/data.ts. */
const stage = (key: StageKey, rest: Pick<Stage<Analysis>, "timing" | "Chart" | "cue"> & Partial<Stage<Analysis>>): Stage<Analysis> => ({
  ...STAGES.find((s) => s.key === key)!,
  doing: (a) => doingText(key, a),
  done: (a) => doneText(key, a),
  found: (a) => findingsOf(key, a),
  ...rest,
});
const simulationOf = (a: Analysis) => (a.simulation?.available ? a.simulation : undefined);

export const MATCH: Plan<Analysis> = {
  loading: "Loading both teams",
  points(a) {
    const rounds = roundPoints(a.logs);
    return { n: Math.max(rounds.length, simulationOf(a)?.matches ?? MATCHES), seeds: rounds.map((r) => ({ side: r.who, color: TONE[WHO[r.who]] })) };
  },
  stages: [
    stage("rounds", {
      timing: "rounds",
      Chart: RoundsChart,
      cue: CUES.rounds,
      cloud: (a, room) => wall(room, roundPoints(a.logs), a.logs, room.box("wall")),
      work: ({ a, ...size }) => readingRounds(a.logs, size, `${num(roundsOf(a.logs[0]) + roundsOf(a.logs[1]))} rounds of ${plural(a.logs[0].maps.length + a.logs[1].maps.length, "map")}`),
    }),
    stage("situations", {
      timing: "situations",
      Chart: SituationsChart,
      cue: CUES.situations,
      work: ({ a: { prep } }) => reading("situations", prep.matchups, (m) => `${situationName(m.key, prep.us.name, prep.them.name, m.title)}: ${pct(m.us.rate, 1)} and ${pct(m.them.rate, 1)}`),
    }),
    stage("profile", {
      timing: "profile",
      Chart: ProfileChart,
      cue: CUES.profiles,
      work: ({ a }) => reading("profile", profileAxes(a.prep), (x) => `${x.label}: ${signed(offAverage(x.us))} and ${signed(offAverage(x.them))} points`),
    }),
    stage("players", { timing: "players", Chart: PlayersChart, cue: ({ prep }) => (WHO.every((who) => prep[who].lineup.length === 5) ? CUES.fives : CUES.players), work: ({ a }) => ranking(players(a), PLAYER_MEASURES) }),
    stage("maps", {
      timing: "columns",
      Chart: MapsChart,
      cue: CUES.maps,
      cloud(a, room) {
        const [seats, place] = [onMaps(a), room.box("columns")];
        return inColumns(room, seats, place, namedColumns(seats.columns, true, place.w, place.h, room.rem));
      },
      work: ({ a }) =>
        sortingAndReading(
          "columns",
          mapRows(a.prep),
          (m) => `Sorting the rounds by map: ${mapName(m.map)}`,
          (m) => `${mapName(m.map)}: ${plural(m.us?.rounds_played ?? 0, "round")} and ${num(m.them?.rounds_played ?? 0)}`,
        ),
    }),
    stage("form", {
      timing: "form",
      Chart: FormChart,
      cue: CUES.form,
      cloud(a, room) {
        const moments = roundPoints(a.logs).map((r): Moment => ({ line: r.who, at: r.game, k: r.round, color: TONE[WHO[r.who]] }));
        return overTime(room, moments, forms(a), SHARES, room.chart, room.rem);
      },
      work: ({ a, ...size }) => throughTime(forms(a), SHARES, size, (v) => pct(v), "Putting the maps in order of time"),
    }),
    stage("simulation", {
      timing: "simulation",
      Chart: SimulationChart,
      cue: (a) => (a.simulation && !a.simulation.available ? CUES.skipped : CUES.simulation),
      ready: (a) => !!a.simulation,
      lasts: (a) => (a.simulation && !a.simulation.available ? 2600 : 7000),
      cloud(a, room, layout) {
        const s = simulationOf(a);
        if (!s) return inHands(room.n, MATCH.points(a).seeds);
        return layout === "hill" ? hill(room, s, room.box("hill")) : piles(room, s, room.box("piles"));
      },
      work({ a }) {
        const s = simulationOf(a);
        return s && countingMatches(s);
      },
    }),
    stage("result", {
      timing: "result",
      Chart: ResultChart,
      cue: CUES.result,
      ready: (a) => !!a.simulation,
      found: undefined,
      verdict,
      cloud(a, room) {
        const s = simulationOf(a);
        return s ? board(room, s, room.box("board")) : boards(room, roundPoints(a.logs), room.box("board"), room.rem);
      },
      work({ a }) {
        const learned = a.simulation?.trained_on;
        return nothingToCount(learned ? `Best of ${a.simulation?.best_of}, learned from ${num(learned.rounds)} rounds of ${plural(learned.teams, "team")}` : "Everything in one place");
      },
    }),
  ],
};
