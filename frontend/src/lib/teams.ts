import type { S } from "./api";

type TeamOption = S["TeamOption"];

/** The short name of a circuit, as used in badges and next to averages. */
export function circuitName(circuit: string | null | undefined): string {
  return circuit === "vct" ? "VCT" : circuit === "gc" ? "Game Changers" : "all circuits";
}

/** "VCT average", "Game Changers average", "average of all circuits". */
export function averageName(circuit: string | null | undefined): string {
  return circuit === "vct" || circuit === "gc" ? `${circuitName(circuit)} average` : "average of all circuits";
}

/**
 * The teams this app is made for: Cloud9's own (the VCT team first, then Game Changers).
 * Data without Cloud9, such as the fictional sample, falls back to the first team of each circuit.
 */
export function homeTeams(teams: TeamOption[]): TeamOption[] {
  const own = teams.filter((t) => /^cloud9\b/i.test(t.name));
  const list = own.length ? own : (["vct", "gc"] as const).flatMap((c) => teams.filter((t) => t.circuit === c).slice(0, 1));
  return [...list].sort((a, b) => Number(b.circuit === "vct") - Number(a.circuit === "vct"));
}
