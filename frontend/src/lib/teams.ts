import type { FormGame } from "@/components/kit/form-bars";
import type { S } from "./api";
import { date, mapName } from "./format";
import { facing } from "./match";

type TeamOption = S["TeamOption"];

/** The short name of a circuit, as used in badges and next to averages. */
export function circuitName(circuit: string | null | undefined): string {
  return circuit === "vct" ? "VCT" : circuit === "gc" ? "Game Changers" : "all circuits";
}

/** "VCT average", "Game Changers average", "average of all circuits". */
export function averageName(circuit: string | null | undefined): string {
  return circuit === "vct" || circuit === "gc" ? `${circuitName(circuit)} average` : "average of all circuits";
}

/** The same for two teams. When they play in different circuits, each one has its own average. */
export const averageOfBoth = (us: string | null | undefined, them: string | null | undefined) => (us === them ? averageName(us) : "average of the team's circuit");

/**
 * The teams this app is made for: Cloud9's own (the VCT team first, then Game Changers).
 * Data without Cloud9, such as the fictional sample, falls back to the first team of each circuit.
 */
export function homeTeams(teams: TeamOption[]): TeamOption[] {
  const own = teams.filter((t) => /^cloud9\b/i.test(t.name));
  const list = own.length ? own : (["vct", "gc"] as const).flatMap((c) => teams.filter((t) => t.circuit === c).slice(0, 1));
  return [...list].sort((a, b) => Number(b.circuit === "vct") - Number(a.circuit === "vct"));
}

/** A team or a player in the address that is not in the data, for example in an old link, is no choice. Before the list is there, it counts. */
export const known = (id: string | null, all: readonly { id: string }[] | undefined): string | undefined => (id && (!all || all.some((x) => x.id === id)) ? id : undefined);

/** What is still to choose before two teams can meet, in words, or null. */
export function whoIsMissing(us: string | null | undefined, them: string | null | undefined): string | null {
  if (us && them) return us === them ? "Choose two different teams." : null;
  return us ? "Choose the opponent." : them ? "Choose our team." : "Choose our team and the opponent.";
}

export type Opponent = { id: string; name: string };

/** The teams that `us` met in these matches, in their order: the API lists the latest match first. */
export function opponentsOf(us: string | undefined, matches: S["MatchItem"][]): Opponent[] {
  const found = new Map<string, Opponent>();
  for (const m of matches) {
    const [id, name] = m.team1_id === us ? [m.team2_id, m.team2_name] : [m.team1_id, m.team1_name];
    if (id && name && !found.has(id)) found.set(id, { id, name });
  }
  return [...found.values()];
}

export type Result = Opponent & { own: number; other: number; won: boolean | null; date: string };

/** The latest result of `us` against each team in these matches, in their order. */
export function resultsOf(us: string, matches: S["MatchItem"][]): Result[] {
  const found = new Map<string, Result>();
  for (const m of matches) {
    const { left, right } = facing(m, us);
    if (right.id && !found.has(right.id)) found.set(right.id, { id: right.id, name: right.name, own: left.score, other: right.score, won: m.winner_team_id ? left.won : null, date: m.scheduled_start });
  }
  return [...found.values()];
}

/** The latest maps of a team for <FormBars>. */
export function formGames(form: S["FormEntry"][]): FormGame[] {
  return form.map((g) => ({
    key: g.game_id,
    won: g.won,
    own: g.score,
    opp: g.opp_score,
    label: `${g.won ? "Won" : "Lost"} ${mapName(g.map)} ${g.score}–${g.opp_score} against ${g.opponent_name}, ${date(g.scheduled_start)}`,
  }));
}
