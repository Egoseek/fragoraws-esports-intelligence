/**
 * What the robot has to show. Everything here comes from the run of an analysis (lib/analysis/run.ts), the same source
 * as the checklist, the bar and the charts. The robot knows no times and no numbers of its own.
 */

/** What its hands do: they gather the data of both sides, they compare it, or they let the result go. "rest": nothing. */
export type Act = "rest" | "gather" | "compare" | "release";

/** One word for each eye, with not more than four letters: what it does, and with what. */
export type Words = readonly [left: string, right: string];

/** What the robot does while something is worked on, and what it says. */
export type Cue = {
  act: Act;
  eyes?: Words;
  /** On its chest. */
  chest: string;
  /** The same on a small screen, where long words cannot be read. */
  short?: string;
  /** Grows with every piece of the work, when nobody knows how many pieces there are. It can be heard, not seen. */
  beat?: number;
};

/** The work in the stages. Which stage has which work stands in the plans (components/analysis/plans). */
export const CUES = {
  rounds: { act: "gather", eyes: ["SCAN", "RND"], chest: "READING ROUNDS", short: "ROUNDS" },
  matches: { act: "gather", eyes: ["SCAN", "GAME"], chest: "READING MATCHES", short: "MATCHES" },
  situations: { act: "gather", eyes: ["READ", "SIDE"], chest: "SITUATIONS" },
  profiles: { act: "gather", eyes: ["TEAM", "COMP"], chest: "PROFILES" },
  /** One team against the average of its circuit. */
  profile: { act: "gather", eyes: ["TEAM", "AVG"], chest: "TEAM PROFILE", short: "PROFILE" },
  habits: { act: "gather", eyes: ["PLAY", "AVG"], chest: "PLAYER HABITS", short: "HABITS" },
  buys: { act: "gather", eyes: ["BUYS", "READ"], chest: "ROUND BUYS", short: "BUYS" },
  agents: { act: "gather", eyes: ["PICK", "READ"], chest: "AGENTS" },
  teams: { act: "compare", eyes: ["TEAM", "COMP"], chest: "TEAMS" },
  players: { act: "compare", eyes: ["PLAY", "COMP"], chest: "PLAYERS" },
  fives: { act: "compare", eyes: ["PLAY", "5V5"], chest: "PLAYERS" },
  maps: { act: "compare", eyes: ["MAPS", "SCAN"], chest: "MAP ANALYSIS", short: "MAPS" },
  weapons: { act: "compare", eyes: ["GUNS", "READ"], chest: "WEAPONS" },
  form: { act: "compare", eyes: ["FORM", "READ"], chest: "RECENT FORM", short: "FORM" },
  simulation: { act: "compare", eyes: ["SIM", "RUN"], chest: "SIMULATING" },
  /** These two teams never met the same opponents, and the page says why. */
  skipped: { act: "compare", chest: "NO SIMULATION", short: "SKIPPED" },
  /** All numbers are there, and the result stands on the screen. */
  result: { act: "release", eyes: ["SUM", "UP"], chest: "RESULT" },
  /** The AI looks something up. */
  reading: { act: "compare", eyes: ["READ", "DATA"], chest: "READING DATA", short: "READING" },
  writing: { act: "compare", eyes: ["GEN", "RPT"], chest: "WRITING REPORT", short: "REPORT" },
  answering: { act: "compare", eyes: ["GEN", "TEXT"], chest: "WRITING ANSWER", short: "ANSWER" },
  /** The figures of a report are compared with the data. */
  checking: { act: "compare", eyes: ["SCAN", "FACT"], chest: "CHECKING" },
} satisfies Record<string, Cue>;

/** What the robot shows when no stage runs. */
const STATES = {
  /** Nobody has started it yet. */
  ready: { act: "rest", chest: "READY" },
  /** The numbers are on their way. */
  loading: { act: "gather", eyes: ["LOAD", "DATA"], chest: "LOADING" },
  paused: { act: "gather", eyes: ["HOLD", "II"], chest: "PAUSED" },
  /** The reader looks at a finished stage again. */
  review: { act: "gather", chest: "REVIEW" },
  done: { act: "release", eyes: ["DONE", "100%"], chest: "COMPLETE" },
  failed: { act: "rest", eyes: ["ERR", "STOP"], chest: "FAILED" },
  /** There is nothing to analyze with these filters. */
  empty: { act: "rest", chest: "NO DATA" },
} satisfies Record<string, Cue>;

export type Scene = {
  /** Every start of an analysis has its own number. Nothing of the last one may go on in the next one. */
  run: number;
  life: keyof typeof STATES | "working";
  /** What is worked on. In a pause and while the reader looks back, it is what goes on after that. */
  cue?: Cue;
  /** The part of this work that is done, from 0 to 1. Missing when nobody can count it. */
  part?: number;
};

/** What the robot does and says now. In a pause and while the reader looks back, its hands stay where the work is. */
export function cueOf({ life, cue }: Scene): Cue {
  if (life === "working") return cue ?? STATES.loading;
  const state = STATES[life];
  return cue && (life === "paused" || life === "review") ? { ...state, act: cue.act } : state;
}

/** Never rounded up: it says 100% only when everything is done. */
export const percent = (part: number) => `${Math.floor(Math.min(1, Math.max(0, part)) * 100 + 1e-9)}%`;
