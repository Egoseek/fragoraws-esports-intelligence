import type { QueryClient } from "@tanstack/react-query";
import { api, type Params, type S } from "./api";
import { readScope, SCOPE_KEYS, scopeParams } from "./scope";

/** What the lists ask for until a reader changes it. Their pages use the same values, so both mean the same request. */
export const FIRST = {
  teams: { min_maps: 3 },
  players: { min_rounds: 100, sort: "rounds", limit: 2000 },
  matches: { limit: 25, offset: 0 },
  operator: { min_op_rounds: 20 },
} as const;

type Request = [path: string, params?: Params];

/** The main numbers of the page behind a link: what its view asks for first. */
function requestsOf(href: string): Request[] {
  const { pathname, searchParams: sp } = new URL(href, window.location.origin);
  const [, page = "", id, part] = pathname.split("/");
  const scope = scopeParams(readScope(sp));
  if (page === "prep" || page === "analysis") {
    const us = sp.get("us");
    const them = sp.get("them");
    if (!us || !them) return [];
    const both: Request[] = [["/prep", { ...scope, us, them }], ["/matches", { ...scope, team: us, limit: 100 }]];
    return page === "prep" ? both : [...both, [`/teams/${us}/log`, scope], [`/teams/${them}/log`, scope], ["/simulation", { ...scope, us, them }], ["/simulation/check"]];
  }
  if (id) {
    if (part || id === "compare") return [];
    if (page === "teams" || page === "players") return [[`/${page}/${id}`, scope]];
    if (page === "matches" || page === "games") return [[`/${page}/${id}`]];
    if (page === "maps") return [[`/maps/${id.toLowerCase()}`, { ...scope, map: undefined }]];
    return page === "operator" ? [[`/operator/players/${id}`, scope]] : [];
  }
  // A list with a choice of its own in the address asks for something else.
  if ([...sp.keys()].some((key) => !SCOPE_KEYS.includes(key as (typeof SCOPE_KEYS)[number]))) return [];
  if (page in FIRST) return [[`/${page}`, { ...scope, ...FIRST[page as keyof typeof FIRST] }]];
  if (page === "maps" || page === "utility") return [[`/${page}`, scope]];
  return page === "" ? [["/overview", scope]] : [];
}

/** Same key as in useApi, so the page finds the answer. If it fails, the page asks again and shows the error. */
const load = <T>(client: QueryClient, path: string, params?: Params): Promise<T | undefined> =>
  client.fetchQuery<T>({ queryKey: [path, params ?? {}], queryFn: ({ signal }) => api.get<T>(path, params, signal), staleTime: 5 * 60_000 }).catch(() => undefined);

/** Loads the numbers of a page before it is opened, so that it has them at once. */
export function loadAhead(client: QueryClient, href: string) {
  for (const [path, params] of requestsOf(href)) {
    const answer = load(client, path, params);
    // The page of a match also draws the rounds of each of its maps.
    if (path.startsWith("/matches/")) void answer.then((match) => (match as S["SeriesDetail"] | undefined)?.maps.forEach((m) => void load(client, `/games/${encodeURIComponent(m.game_id)}`)));
  }
}

/** The outlines of the maps are on most pages, and they never change. */
export const loadOutlines = (client: QueryClient) => void load(client, "/maps/outlines");
