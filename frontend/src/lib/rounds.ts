import type { S } from "./api";
import { buyType, num, prettyId, seconds, winType } from "./format";

type Game = S["GameDetail"];
type Round = S["RoundOut"];
type Kill = S["KillOut"];

export type Pair = [S["GameTeamOut"], S["GameTeamOut"]];

/** The two teams of a map as the page shows them: ours on the left, otherwise in the order of the match. */
export function pairOf(game: Game, ours: ReadonlySet<string>): Pair | null {
  const [a, b] = game.teams;
  if (!a || !b) return null;
  return ours.has(b.team_id) && !ours.has(a.team_id) ? [b, a] : [a, b];
}

/** First half, second half, overtime. The sides change once after the first half, and then after every round of overtime. */
export function partsOf(rounds: Round[]): Round[][] {
  const change = rounds.findIndex((r) => r.attacker_team_id !== rounds[0].attacker_team_id);
  const half = change > 0 ? change : 12;
  return [rounds.slice(0, half), rounds.slice(half, half + 12), rounds.slice(half + 12)].filter((part) => part.length > 0);
}

/** How many rounds the left team is in front after each round, below zero when it is behind. */
export function leadsOf(rounds: Round[], left: string): number[] {
  let lead = 0;
  return rounds.map((r) => {
    if (r.winner_team_id) lead += r.winner_team_id === left ? 1 : -1;
    return lead;
  });
}

export function wins(rounds: Round[], team: string) {
  return rounds.filter((r) => r.winner_team_id === team).length;
}

/** What a team bought in a round, and on which side it played. */
export function buyOf(r: Round, team: string) {
  const attacks = r.attacker_team_id === team;
  return { attacks, buy: attacks ? r.atk_buy : r.def_buy, loadout: attacks ? r.atk_loadout : r.def_loadout };
}

/** A round in one or two sentences: the words behind its column in the chart. */
export function describeRound(r: Round, teams: Pair, score: [number, number]): string {
  const name = (id: string | null) => teams.find((t) => t.team_id === id)?.name ?? "Unknown team";
  const buys = teams.map((t) => {
    const { attacks, buy, loadout } = buyOf(r, t.team_id);
    return `${t.name} on ${attacks ? "attack" : "defense"}: ${buyType(buy).toLowerCase()}, ${num(loadout)} credits`;
  });
  const parts = [
    r.winner_team_id ? `Round ${r.round_number}, won by ${name(r.winner_team_id)}: ${winType(r.win_type).toLowerCase()}` : `Round ${r.round_number}, no winner logged`,
    `Score ${score.join("–")}`,
    ...buys,
    r.first_kill_team_id && `First kill: ${name(r.first_kill_team_id)}${r.first_kill_ms === null ? "" : ` after ${seconds(r.first_kill_ms)}`}`,
    r.planted && (r.site ? `Planted on ${r.site}` : "Planted, site not logged"),
  ];
  return `${parts.filter(Boolean).join(". ")}.`;
}

/** The weapon and what else to know about a kill. */
export function killNotes(k: Kill): string[] {
  return [k.weapon && prettyId(k.weapon), k.is_first_kill && "first kill", k.is_trade && "trade", k.after_plant && "after the plant", k.victim_zone && `at ${k.victim_zone}`].filter((x): x is string => !!x);
}
