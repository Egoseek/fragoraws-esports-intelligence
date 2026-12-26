import type { S } from "./api";

type Teams = Pick<S["MatchItem"], "team1_id" | "team1_name" | "team1_score" | "team2_id" | "team2_name" | "team2_score" | "winner_team_id">;
type MapLine = Pick<S["MapScore"], "team1_score" | "team2_score" | "winner_team_id">;

export type Contestant = { id: string | null; name: string; score: number; won: boolean };

/**
 * A match with one team on the left, whichever team the data lists first: our own (`first` is the set of their ids),
 * or the team that a page is about (`first` is its id). `map` turns the score of one map in the same way, so always
 * use both together.
 */
export function facing(m: Teams, first: string | ReadonlySet<string> | undefined) {
  const wanted = (id: string | null) => !!id && (typeof first === "string" ? id === first : !!first?.has(id));
  const won = (id: string | null) => !!m.winner_team_id && m.winner_team_id === id;
  const turned = wanted(m.team2_id) && !wanted(m.team1_id);
  const one: Contestant = { id: m.team1_id, name: m.team1_name ?? "Unknown team", score: m.team1_score, won: won(m.team1_id) };
  const two: Contestant = { id: m.team2_id, name: m.team2_name ?? "Unknown team", score: m.team2_score, won: won(m.team2_id) };
  const [left, right] = turned ? [two, one] : [one, two];
  return {
    turned,
    left,
    right,
    map: (g: MapLine) => ({
      left: turned ? g.team2_score : g.team1_score,
      right: turned ? g.team1_score : g.team2_score,
      winner: !g.winner_team_id ? null : g.winner_team_id === left.id ? ("left" as const) : g.winner_team_id === right.id ? ("right" as const) : null,
    }),
  };
}
