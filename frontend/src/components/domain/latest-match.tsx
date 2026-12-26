"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MapPlot, type PlotPoint } from "@/components/charts/map-plot";
import { MapSilhouette } from "@/components/charts/map-shape";
import { Section } from "@/components/kit/sections";
import { SeriesScore, SplitScore } from "@/components/kit/split-score";
import { ErrorState } from "@/components/kit/states";
import type { S } from "@/lib/api";
import { date, mapName, prettyId, seconds, winType } from "@/lib/format";
import { facing } from "@/lib/match";
import { useOutlines } from "@/lib/outlines";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { cn } from "@/lib/utils";
import { MoreLink, ScopedLink } from "./links";

type Game = S["GameDetail"];

/** A round with its first kill, seen from our team. */
type Opening = { n: number; attack: boolean; won: boolean | null; first: boolean | null; words: string; point: PlotPoint | null };

function openings(g: Game, us: string): Opening[] {
  const player = new Map(g.players.map((p) => [p.player_id, p.name]));
  const team = new Map(g.teams.map((t) => [t.team_id, t.name]));
  const first = new Map(g.kills.filter((k) => k.is_first_kill).map((k) => [k.round_number, k]));
  return g.rounds.map((r) => {
    const k = first.get(r.round_number);
    const ours = k ? k.killer_team_id === us : null;
    const who = k && `${player.get(k.killer_id) ?? "Unknown player"} killed ${player.get(k.victim_id) ?? "an unknown player"}`;
    const how = k && [seconds(k.t_ms), k.weapon && prettyId(k.weapon), k.killer_zone && `from ${k.killer_zone}`].filter(Boolean).join(", ");
    const end = r.winner_team_id ? `${team.get(r.winner_team_id) ?? "The other team"} won the round (${winType(r.win_type).toLowerCase()}).` : "";
    const words = `Round ${r.round_number}: ${k ? `${who} (${how}).` : "no first kill logged."} ${end}`;
    return {
      n: r.round_number,
      attack: r.attacker_team_id === us,
      won: r.winner_team_id ? r.winner_team_id === us : null,
      first: ours,
      words,
      point:
        k && k.killer_x !== null && k.killer_y !== null
          ? { id: r.round_number, x: k.killer_x, y: k.killer_y, x2: k.victim_x, y2: k.victim_y, cross: true, color: ours ? "var(--us)" : "var(--them)", r: 5, tip: words }
          : null,
    };
  });
}

/** True from the first moment on in which a good part of the element is in the window. */
function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen] as const;
}

/** The latest match of a team on its maps: who got the first kill of every round, where, and who won the round. */
export function LatestMatch({ team, match }: { team: S["TeamInfo"]; match: S["MatchItem"] }) {
  const maps = match.maps ?? [];
  const { scope } = useScope();
  const [chosen, setChosen] = useState<string>();
  const [round, setRound] = useState<number | null>(null);
  const [box, seen] = useSeen<HTMLDivElement>();
  const outlines = useOutlines();
  const f = facing(match, team.id);
  const item = maps.find((m) => m.game_id === chosen) ?? maps.find((m) => m.map === scope.map) ?? maps[0];
  const q = useApi<Game>(item ? `/games/${encodeURIComponent(item.game_id)}` : null);
  // While another map loads, the query still holds the one before it.
  const g = q.data?.id === item?.game_id ? q.data : undefined;
  const list = useMemo(() => (g ? openings(g, team.id) : []), [g, team.id]);
  const points = useMemo(() => list.flatMap((o) => o.point ?? []), [list]);
  if (!item) return null;

  const outline = outlines.get(item.map);
  const pick = (id: string) => {
    setChosen(id);
    setRound(null);
  };
  return (
    <Section
      id="latest"
      label="Latest match"
      title="Latest match, duel by duel"
      info="Only the first kill of each round is drawn, because the team that gets it wins most rounds. Positions are logged with every kill."
      aside={<p>One line is the first kill of one round: the dot is the player who got it, the cross is where the other player died. Point at a round to see its duel.</p>}
    >
      <div className="halves items-start gap-y-8">
        <div ref={box} className={cn("min-w-0", seen && "duels-draw")} key={item.game_id}>
          {q.error && !g ? (
            <ErrorState error={q.error} onRetry={() => q.refetch()} />
          ) : (
            <MapPlot
              bare
              showLines
              className="[--map-height:clamp(20rem,38vw,34rem)] phone:[--map-height:min(88vw,34rem)]"
              ariaLabel={`${mapName(item.map)} from above with the first kill of each round. The rounds next to it have the same information in words.`}
              points={points}
              outline={outline}
              sites={g?.sites.map((s) => ({ label: s.site, x: s.centroid_x, y: s.centroid_y }))}
              callouts={g?.callouts}
              active={round}
              onActive={(id) => setRound(typeof id === "number" ? id : null)}
            />
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <div>
            <SeriesScore left={f.left.name} right={f.right.name} scores={[f.left.score, f.right.score]} winner={match.winner_team_id ? (f.left.won ? "left" : "right") : null} />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-5 text-sm text-muted-foreground">
              <span className="min-w-0">
                {date(match.scheduled_start)}, {match.event}
              </span>
              <MoreLink href={`/matches/${encodeURIComponent(match.id)}`} className="text-foreground">
                Open the match
              </MoreLink>
            </div>
          </div>

          <div role="group" aria-label="Map" className="grid grid-cols-[repeat(auto-fit,minmax(min(9.5rem,45%),1fr))] gap-[3px]">
            {maps.map((m) => {
              const s = f.map(m);
              const on = m.game_id === item.game_id;
              return (
                <button
                  key={m.game_id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => pick(m.game_id)}
                  className={cn("flex h-17 min-w-0 items-center gap-3 px-3 text-left", on ? "bg-accent shadow-[inset_0_3px_0_var(--foreground)]" : "bg-card text-muted-foreground hover:bg-popover hover:text-foreground")}
                >
                  <MapSilhouette map={m.map} className={cn("h-11 w-12", s.winner === "left" ? (on ? "text-us" : "text-us-dim") : s.winner === "right" && (on ? "text-them" : "text-them-dim"))} />
                  <span className="min-w-0">
                    <span className="type-wide block truncate text-sm leading-tight">{mapName(m.map)}</span>
                    <span className="type-figure mt-1.5 block text-xl">
                      {s.left ?? "–"}–{s.right ?? "–"}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {g && <Openings list={list} names={[f.left.name, f.right.name]} game={g.id} round={round} onRound={setRound} />}
        </div>
      </div>
    </Section>
  );
}

function Openings({ list, names, game, round, onRound }: { list: Opening[]; names: [string, string]; game: string; round: number | null; onRound: (n: number | null) => void }) {
  const ours = list.filter((o) => o.first === true);
  const theirs = list.filter((o) => o.first === false);
  const after = (of: Opening[], won: boolean) => of.filter((o) => o.won === won).length;
  // Twelve rounds, then the sides change, then again after 24 in overtime.
  const parts = [list.slice(0, 12), list.slice(12, 24), list.slice(24)].filter((p) => p.length > 0);
  return (
    <>
      <div>
        <h3 className="mb-2 text-sm font-semibold">First kills</h3>
        <SplitScore left={ours.length} right={theirs.length} winner={ours.length === theirs.length ? null : ours.length > theirs.length ? "left" : "right"} />
        <div className="mt-1.5 flex justify-between gap-5 text-sm text-muted-foreground">
          <span>
            {names[0]} won {after(ours, true)} of these rounds
          </span>
          <span className="text-right">
            {names[1]} won {after(theirs, false)} of these
          </span>
        </div>
      </div>
      <div onMouseLeave={() => onRound(null)}>
        <h3 className="mb-2 flex flex-wrap items-baseline justify-between gap-x-5 text-sm">
          <span className="font-semibold">Rounds</span>
          <span className="text-xs text-muted-foreground">Block: who won it. Line above: who got the first kill.</span>
        </h3>
        <div className="flex flex-col gap-3">
          {parts.map((part, i) => (
            <div key={i} className="flex items-end gap-3">
              <ul className="grid flex-1 grid-cols-12 gap-[3px]">
                {part.map((o) => (
                  <li key={o.n}>
                    <ScopedLink
                      href={`/games/${encodeURIComponent(game)}?round=${o.n}`}
                      aria-label={`${o.words} Open the round.`}
                      onMouseEnter={() => onRound(o.n)}
                      onFocus={() => onRound(o.n)}
                      onBlur={() => onRound(null)}
                      className={cn("group/round block", round !== null && round !== o.n && "opacity-45")}
                    >
                      <i className={cn("mb-[3px] block h-1", o.first === null ? "bg-accent" : o.first ? "bg-us" : "bg-them")} />
                      <span className={cn("tabular grid h-8 place-items-center text-xs font-bold", o.won === null ? "bg-accent text-muted-foreground" : cn("text-ink", o.won ? "bg-us" : "bg-them"))}>{o.n}</span>
                    </ScopedLink>
                  </li>
                ))}
              </ul>
              <span className="w-18 shrink-0 text-xs leading-tight text-muted-foreground">{i < 2 ? `${names[0]} ${part[0].attack ? "attack" : "defend"}` : "Overtime"}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 min-h-10 text-sm text-pretty text-muted-foreground" aria-live="polite">
          {list.find((o) => o.n === round)?.words ?? "A click on a round opens it with all its kills."}
        </p>
      </div>
    </>
  );
}
