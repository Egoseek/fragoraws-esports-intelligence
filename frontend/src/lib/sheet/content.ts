import { bestMap, latest, mapRows, offAverage, profileAxes, roundsOf, roundsWon, sharesOf, verdict, WHO, type Analysis, type Who } from "../analysis/data";
import { mapName, num, pct, plural } from "../format";
import { monogram } from "../monogram";
import type { Outline } from "../outlines";
import { edgesOf, record } from "../prep";
import { circuitName } from "../teams";

export type Value = { share: number | null; text: string };
/** One line with a bar for each team. With `parts` the bars count something and have that many pieces. */
export type Row = { label: string; us: Value; them: Value; parts?: Record<Who, number> };
export type Sign = "player" | "attack" | "defense" | "round";
export type Fact = { who: Who; sign: Sign; head: string; more: string };
export type BestMap = { who: Who; team: string; name: string; rate: string; outline?: Outline };
export type Score = { who: Who; text: string; share: number };

/** Everything that stands on the saved analysis, in words. Both sheets show the same. */
export type Content = {
  names: Record<Who, string>;
  letters: Record<Who, string>;
  /** The two big numbers and what they count, short for the picture and longer for the paper. */
  figures: Record<Who, { share: string; short: string; long: string }>;
  /** Not there when the two teams cannot be simulated. `reason` says why. */
  chance?: { matches: number; bestOf: number; scores: Score[] };
  reason?: string;
  verdict: string;
  summary: string;
  rows: Row[];
  maps: { title: string; best: BestMap[] };
  facts: Fact[];
  /** How often the simulation was right about past matches. */
  check?: string;
  /** What it learned from: ["6,792 rounds", "21 teams"]. */
  learned: string[];
  /** Which matches the numbers come from. */
  data: string;
  /** Who may see it: the license of the real data allows only the team. */
  mark: string;
  date: string;
};

const possessive = (name: string) => `${name}${/s$/i.test(name) ? "’" : "’s"}`;

/** "NRG won 54.3% on defense": what a team did, for each rate of the profile. */
const DEEDS: Record<string, [sign: Sign, say: (rate: string) => string]> = {
  atk_round_win: ["attack", (r) => `won ${r} on attack`],
  def_round_win: ["defense", (r) => `won ${r} on defense`],
  pistol_win: ["round", (r) => `won ${r} of the pistol rounds`],
  first_kill_rate: ["player", (r) => `got ${r} of the first kills`],
  fk_conversion: ["player", (r) => `won ${r} after the first kill`],
  fd_recovery: ["round", (r) => `won ${r} with one player down`],
  post_plant_win: ["attack", (r) => `won ${r} after planting`],
  retake_win: ["defense", (r) => `won ${r} of the retakes`],
};

function factsOf(a: Analysis, names: Record<Who, string>): Fact[] {
  const { prep } = a;
  const facts: Fact[] = [];
  const best = WHO.flatMap((who) => prep[who].lineup.map((p) => ({ who, name: p.name, adr: p.adr ?? -1 }))).sort((x, y) => y.adr - x.adr)[0];
  if (best && best.adr > 0) facts.push({ who: best.who, sign: "player", head: `${possessive(names[best.who])} ${best.name} led both teams`, more: `with ${num(best.adr, 1)} damage per round.` });

  const clear = profileAxes(prep)
    .flatMap((axis) => WHO.map((who) => ({ who, key: axis.key, side: axis[who] })))
    .filter((x) => DEEDS[x.key] && (x.side?.verdict === "above" || x.side?.verdict === "below"))
    .sort((x, y) => Math.abs(offAverage(y.side) ?? 0) - Math.abs(offAverage(x.side) ?? 0));
  for (const { who, key, side } of clear) {
    const [sign, say] = DEEDS[key];
    facts.push({ who, sign, head: `${names[who]} ${say(pct(side!.rate, 1))}`, more: `compared with the ${pct(side!.league, 1)} average.` });
  }

  const [us, them] = record(prep);
  if (us + them) {
    const who: Who = us >= them ? "us" : "them";
    facts.push({ who, sign: "round", head: us + them === 1 ? `${names[who]} won the only match` : `${names[who]} won ${Math.max(us, them)} of ${us + them} matches`, more: `against ${names[who === "us" ? "them" : "us"]} in this data.` });
  }
  return facts.slice(0, 2);
}

function mapsOf(a: Analysis, names: Record<Who, string>, outlines: Map<string, Outline>): Content["maps"] {
  const best = WHO.flatMap((who) => {
    const m = bestMap(a, who);
    return m ? [{ who, team: names[who], name: mapName(m.map), rate: pct(m.rate), outline: outlines.get(m.map) }] : [];
  });
  return { title: a.simulation?.available ? "Simulated win rate" : "Rounds won", best };
}

/** `sample`: the database holds the fictional matches of this project (backend/pipeline/sample.py). */
export function contentOf(a: Analysis, outlines: Map<string, Outline>, data: string, sample: boolean): Content {
  const { prep, logs } = a;
  const names: Record<Who, string> = { us: prep.us.name, them: prep.them.name };
  const s = a.simulation?.available ? a.simulation : undefined;
  const shares = sharesOf(a);
  const figure = (who: Who) => {
    const { share, won, of } = shares[who];
    const circuit = circuitName(prep[who].circuit);
    const words = s ? { short: `${num(won)} wins`, long: `${num(won)} simulated wins` } : { short: `rounds won in ${circuit}`, long: `${num(won)} of ${num(of)} rounds in ${circuit}` };
    return { share: pct(share), ...words };
  };

  // The map that says most: the clearest edge, or without one the map that both have played most.
  const maps = mapRows(prep).filter((m) => m.us?.round_win_rate != null && m.them?.round_win_rate != null);
  const edge = maps.filter((m) => m.edge === "us" || m.edge === "them").sort((x, y) => Math.abs(y.gap?.diff ?? 0) - Math.abs(x.gap?.diff ?? 0))[0];
  const map = edge ?? maps[0];

  const [us, them] = logs.map((log) => latest(log));
  const form = us[0] === them[0] && us[1] === them[1] ? `Both teams won ${us[0]} of their last ${plural(us[1], "map")}.` : `${names.us} won ${us[0]} of their last ${plural(us[1], "map")}, ${names.them} ${them[0]} of ${them[1]}.`;
  const why = () => {
    if (edge) {
      const [better, worse]: Who[] = edge.edge === "us" ? ["us", "them"] : ["them", "us"];
      return `On ${mapName(edge.map)}, ${names[better]} won ${pct(edge[better]?.round_win_rate)} of the rounds, compared with ${pct(edge[worse]?.round_win_rate)} for ${names[worse]}.`;
    }
    const situation = WHO.flatMap((who) => edgesOf(prep, who).map((e) => `${names[who]} have a clear edge ${e.text}.`))[0];
    return situation ?? "No map and no situation gives one of the teams a clear edge.";
  };

  const count = Math.max(us[1], them[1]);
  const share = logs.map((log) => roundsWon(log) / Math.max(1, roundsOf(log)));
  const rate = (v: number | null | undefined, digits: number): Value => ({ share: v ?? null, text: pct(v, digits) });
  const rows: Row[] = [
    { label: `Map wins (last ${count})`, us: { share: us[0] / Math.max(1, us[1]), text: us.join("/") }, them: { share: them[0] / Math.max(1, them[1]), text: them.join("/") }, parts: { us: us[1], them: them[1] } },
    { label: "Overall round win rate", us: rate(share[0], 1), them: rate(share[1], 1) },
  ];
  if (map) rows.push({ label: `Rounds won on ${mapName(map.map)}`, us: rate(map.us?.round_win_rate, 0), them: rate(map.them?.round_win_rate, 0) });

  const { check } = a;
  return {
    names,
    letters: { us: monogram(names.us), them: monogram(names.them) },
    figures: { us: figure("us"), them: figure("them") },
    chance: s && {
      matches: s.matches,
      bestOf: s.best_of ?? 3,
      scores: s.results.map((r) => ({ who: r.us > r.them ? "us" : "them", text: `${r.us}–${r.them}`, share: r.matches / s.matches })),
    },
    reason: s ? undefined : (a.simulation?.reason ?? undefined),
    verdict: verdict(a),
    summary: `${form} ${why()}`,
    rows,
    maps: mapsOf(a, names, outlines),
    facts: factsOf(a, names),
    check:
      s && check?.said != null && check.right != null
        ? `Across ${plural(check.matches, "past match", "past matches")}, the model gave favorites a ${pct(check.said)} chance of winning on average. They won ${pct(check.right)} of the time. Each prediction used only earlier results.`
        : undefined,
    learned: s?.trained_on ? [`${num(s.trained_on.rounds)} rounds`, plural(s.trained_on.teams, "team")] : [`${num(roundsOf(logs[0]) + roundsOf(logs[1]))} rounds`, plural(logs[0].maps.length + logs[1].maps.length, "map")],
    data: sample ? `${data}. Teams, players and results are invented` : data,
    mark: sample ? "Fictional sample" : "Team use only",
    date: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
  };
}
