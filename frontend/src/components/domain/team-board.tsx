"use client";

import { ArrowLeftRight, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Board, BoardAction, Choice, CHOICE_FITS, ChoiceLink } from "@/components/kit/board";
import { Rate } from "@/components/kit/figure";
import { FormBars } from "@/components/kit/form-bars";
import type { S } from "@/lib/api";
import { date, num } from "@/lib/format";
import { useFilters, useOurs } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { averageName, circuitName, formGames, homeTeams, opponentsOf, type Opponent } from "@/lib/teams";
import { cn } from "@/lib/utils";
import { ScopedLink } from "./links";
import { TeamPicker } from "./team-picker";

type Profile = S["TeamProfile"];
type Team = Opponent & { circuit?: string | null };

/** Two teams next to each other, ours always on the left. */
export const compareHref = (a: string, b: string) => `/teams/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`;

/** The left half of a page about one team: our teams, the team itself, and the search for another one. */
export function TeamChoices({ team, href }: { team: Opponent | undefined; href: (id: string) => string }) {
  const { data } = useFilters();
  const { withScope } = useScope();
  const router = useRouter();
  const homes = homeTeams(data?.teams ?? []);
  const shown: Opponent[] = team && !homes.some((t) => t.id === team.id) ? [team, ...homes] : homes;
  return (
    <div role="group" aria-label="Team" className="flex min-w-0 items-center">
      {shown.map((t) => (
        <ChoiceLink key={t.id} href={href(t.id)} active={t.id === team?.id} className={cn("phone:hidden", t.id !== team?.id && CHOICE_FITS)}>
          {t.name}
        </ChoiceLink>
      ))}
      <TeamPicker
        value={team?.id}
        onChange={(id) => router.push(withScope(href(id)))}
        label="Team"
        trigger={
          <Choice aria-label="Another team">
            <Search className="size-4" strokeWidth={2.4} aria-hidden />
            <span className="wide:hidden">Change</span>
          </Choice>
        }
      />
    </div>
  );
}

/** How many teams stand next to the average. */
const RIVALS = 4;

/** The right half: the average, or one of the teams that this one met last. `active` is the one it is compared with, null while nobody is chosen. */
export function RivalChoices({ team, matches, average, active }: { team: Team; matches: S["MatchItem"][]; average: string; active?: Opponent | null }) {
  const { data } = useFilters();
  const { withScope } = useScope();
  const router = useRouter();
  const ours = useOurs();
  const href = (other: string) => (ours.has(other) && !ours.has(team.id) ? compareHref(other, team.id) : compareHref(team.id, other));
  // An opponent is best compared with our own team of the same circuit.
  const home = ours.has(team.id) ? undefined : homeTeams(data?.teams ?? []).find((t) => t.circuit === team.circuit);
  const all: Opponent[] = [...(home ? [home] : []), ...opponentsOf(team.id, matches).filter((o) => o.id !== home?.id)];
  const rivals = active && !all.slice(0, RIVALS).some((t) => t.id === active.id) ? [active, ...all.slice(0, RIVALS - 1)] : all.slice(0, RIVALS);
  return (
    <div role="group" aria-label="Compared with" className={cn("flex min-w-0 items-center justify-end", active === undefined && "phone:hidden")}>
      <ChoiceLink href={`/teams/${encodeURIComponent(team.id)}`} active={active === undefined} className="phone:hidden">
        {average}
      </ChoiceLink>
      {rivals.map((t, i) => (
        <ChoiceLink key={t.id} href={href(t.id)} active={t.id === active?.id} className={cn("phone:hidden", t.id !== active?.id && [CHOICE_FITS, i > 0 && "max-[1199px]:hidden", i > 2 && "max-[1399px]:hidden"])}>
          {t.name}
        </ChoiceLink>
      ))}
      <TeamPicker
        value={active?.id}
        exclude={team.id}
        onChange={(other) => router.push(withScope(href(other)))}
        label="Compare with another team"
        align="end"
        trigger={
          <Choice aria-label="Compare with another team">
            <Search className="size-4" strokeWidth={2.4} aria-hidden />
            <span className="wide:hidden">Change</span>
          </Choice>
        }
      />
    </div>
  );
}

export type Action = { href: string; label: string };

/** What to do with this team next. The first one is the main button. */
export function teamActions(id: string, isOurs: boolean): Action[] {
  const q = encodeURIComponent(id);
  return [
    { href: isOurs ? `/prep?us=${q}` : `/prep?them=${q}`, label: isOurs ? "Prepare a match" : "Prepare this match" },
    { href: `/assistant?team=${q}`, label: "AI scouting report" },
    { href: `/utility?team=${q}`, label: "Utility" },
  ];
}

/** What to do next, at the lower edge of the right half. */
export function BoardActions({ actions }: { actions: Action[] }) {
  return (
    <div className="absolute right-(--m) bottom-(--figure-bottom) flex flex-col items-end gap-1">
      {actions.map((a, i) => (
        <BoardAction key={a.href} href={a.href} main={i === 0}>
          {a.label}
        </BoardAction>
      ))}
    </div>
  );
}

/** The latest maps at the lower edge of a half, next to the figure. */
function BoardForm({ d }: { d: Profile | undefined }) {
  if (!d?.form.length) return null;
  return (
    <div className="absolute bottom-(--figure-bottom) left-(--m) [--bar:clamp(0.375rem,0.7vw,0.9375rem)] [--form:clamp(3rem,4.2vw,5rem)] max-[1099px]:hidden">
      <FormBars games={formGames(d.form)} />
    </div>
  );
}

/** One fact on a board: the number first, in bold. */
export const fact = (key: string, value: ReactNode, text: ReactNode) => (
  <span key={key}>
    <b>{value}</b> {text}
  </span>
);

/** The actions of a board on a phone, where the halves have no room for them. */
export function PhoneActions({ actions }: { actions: Action[] }) {
  return (
    <div className="no-print mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 wide:hidden">
      {actions.map((a, i) => (
        <ScopedLink key={a.href} href={a.href} className={cn("inline-flex h-11 items-center text-[0.9375rem] font-semibold", i === 0 ? "bg-foreground px-4 text-ink" : "quiet-link")}>
          {a.label}
        </ScopedLink>
      ))}
    </div>
  );
}

/** One team against the average of its circuit. The names stand at once, the numbers follow. */
export function TeamBoard({ team, d }: { team: Team; d: Profile | undefined }) {
  const { scope } = useScope();
  const filters = useFilters();
  const ours = useOurs();
  const isOurs = ours.has(team.id);
  const played = d && d.summary.maps > 0 ? d : undefined;
  const s = played?.summary;
  const average = averageName(played ? played.baseline_circuit : (team.circuit ?? "all"));
  // The biggest figures of the page must not claim more than the data shows.
  const verdict = played?.strengths_weaknesses.find((f) => f.metric === "round_win")?.verdict;
  const namesake = (filters.data?.teams ?? []).some((t) => t.id !== team.id && t.name === team.name && t.circuit === team.circuit);
  return (
    <Board
      size="versus"
      label={`${team.name} against the ${average}`}
      seam={s && `Rounds won, ${verdict === "strength" ? "clearly above" : verdict === "weakness" ? "clearly below" : "not clear"}`}
      left={{
        tone: isOurs ? "us" : "them",
        name: team.name,
        figure: s && <Rate value={s.round_win_rate} />,
        slim: s && `${s.maps_won}–${s.maps - s.maps_won} maps`,
        top: <TeamChoices team={team} href={(id) => `/teams/${encodeURIComponent(id)}`} />,
        facts: played && s && (
          <>
            {fact("series", `${s.series_won}–${s.series_lost}`, scope.map ? "series with this map" : "series")}
            {fact("maps", `${s.maps_won}–${s.maps - s.maps_won}`, "maps")}
            {fact("rounds", num(played.round_metrics.round_win.successes), `of ${num(s.rounds_played)} rounds won`)}
            <span>Latest match {date(played.recent_matches[0]?.scheduled_start ?? played.team.last_seen)}</span>
            {namesake && <span>ID {team.id} (another team has the same name)</span>}
          </>
        ),
        children: <BoardForm d={d} />,
      }}
      right={{
        tone: "average",
        name: average,
        figure: played && <Rate value={played.baseline_metrics.round_win?.rate} />,
        slim: "Rounds won",
        top: d && <RivalChoices team={d.team} matches={d.recent_matches} average={average} />,
        facts: played && <span>All {played.baseline_circuit === "all" ? "" : `${circuitName(played.baseline_circuit)} `}teams<span className="phone:hidden"> with the same filters</span></span>,
        children: <BoardActions actions={teamActions(team.id, isOurs)} />,
      }}
    />
  );
}

/** What to do with two teams. Match Prep takes the first team as ours. */
export function pairActions(a: string, b: string): Action[] {
  const [us, them] = [encodeURIComponent(a), encodeURIComponent(b)];
  return [
    { href: `/prep?us=${us}&them=${them}`, label: "Prepare this match" },
    { href: `/assistant?kind=compare&team=${us}&team_b=${them}`, label: "AI matchup report" },
  ];
}

/** Two teams next to each other. It is the board of the first team, with the other one in the place of the average. */
export function CompareBoard({ left, right, d, profile }: { left: Team | undefined; right: Team | undefined; d: S["TeamCompareOut"] | undefined; /** The left team, for its latest maps and opponents. */ profile: Profile | undefined }) {
  const ours = useOurs();
  const { setParams } = useScope();
  const facts = (t: S["CompareTeam"]) => (
    <>
      {fact("maps", `${t.summary.maps_won}–${t.summary.maps - t.summary.maps_won}`, "maps")}
      {t.round_metrics.round_win && fact("rounds", num(t.round_metrics.round_win.successes), `of ${num(t.round_metrics.round_win.n)} rounds won`)}
      {fact("kd", num(t.summary.kd, 2), "K/D")}
    </>
  );
  const [a, b] = d && d.teams.every((t) => t.summary.maps > 0) ? d.teams : [];
  const gap = d?.gaps.round_win?.verdict;
  // Ours always stands on the left, so only two teams of the same kind can change places.
  const swap = left && right && ours.has(left.id) === ours.has(right.id);
  return (
    <Board
      size="versus"
      className="on-color"
      label={left && right ? `${left.name} against ${right.name}` : "Compare teams"}
      title={left && right ? `Compare teams: ${left.name} and ${right.name}` : "Compare teams"}
      seam={a && `Rounds won, ${gap === "first" || gap === "second" ? "clear edge" : "not clear"}`}
      left={{
        tone: "us",
        name: left?.name ?? "",
        href: left && `/teams/${encodeURIComponent(left.id)}`,
        figure: a && <Rate value={a.summary.round_win_rate} />,
        slim: a && `${a.summary.maps_won}–${a.summary.maps - a.summary.maps_won} maps`,
        top: (
          <>
            <TeamChoices team={left} href={(id) => (right ? compareHref(id, right.id) : `/teams/compare?a=${encodeURIComponent(id)}`)} />
            {swap && (
              <Choice onClick={() => setParams({ a: right.id, b: left.id })} aria-label="Swap the teams" className="phone:hidden">
                <ArrowLeftRight className="size-4" strokeWidth={2.4} aria-hidden /> Swap
              </Choice>
            )}
          </>
        ),
        facts: a && facts(a),
        children: <BoardForm d={profile} />,
      }}
      right={{
        tone: "them",
        name: right?.name ?? (left ? "Against?" : ""),
        href: right && `/teams/${encodeURIComponent(right.id)}`,
        figure: b && <Rate value={b.summary.round_win_rate} />,
        slim: b && `${b.summary.maps_won}–${b.summary.maps - b.summary.maps_won} maps`,
        top: left && <RivalChoices team={left} matches={profile?.recent_matches ?? []} average={averageName(left.circuit)} active={right ?? null} />,
        facts: b && facts(b),
        children: left && right && <BoardActions actions={pairActions(left.id, right.id)} />,
      }}
    />
  );
}
