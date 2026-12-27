"use client";

import { ArrowRight, ArrowUpDown, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ResultMark } from "@/components/kit/badges";
import { Board, BoardFigures } from "@/components/kit/board";
import { Rate } from "@/components/kit/figure";
import { FormBars } from "@/components/kit/form-bars";
import type { S } from "@/lib/api";
import { date, monthYear, num, plural, shortDate } from "@/lib/format";
import { monogram } from "@/lib/monogram";
import { useFilters } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { matches } from "@/lib/search";
import { circuitName, formGames, resultsOf, type Result } from "@/lib/teams";
import { cn } from "@/lib/utils";
import { ScopedLink } from "./links";

type Team = S["TeamOption"];
type Profile = S["TeamProfile"];

const SHOWN = 5;
const prepHref = (us: string, them: string) => `/prep?us=${encodeURIComponent(us)}&them=${encodeURIComponent(them)}`;

/** The start page opens with our team and its record, and next to it the question that this app answers. */
export function HomeBoard({ team, d }: { team: Team | undefined; d: Profile | undefined }) {
  const { scope } = useScope();
  const s = d?.summary;
  const played = !!s && s.maps > 0;
  const results = useMemo(() => (d ? resultsOf(d.team.id, d.recent_matches) : []), [d]);
  // With a map filter the result of a series would cover the other maps too.
  const series = played && !scope.map && `${s.series_won}–${s.series_lost}`;
  const maps = played && `${s.maps_won}–${s.maps - s.maps_won}`;
  return (
    <Board
      size="profile"
      title="Prepare the next match"
      label={team ? `${team.name}: record and next opponent` : "Prepare the next match"}
      left={{
        tone: "us",
        name: team?.name ?? "",
        href: team && `/teams/${encodeURIComponent(team.id)}`,
        slim: played && [series && `${series} series`, `${maps} maps`].filter(Boolean).join(", "),
        top: team && (
          <span className="flex flex-wrap gap-x-3.5">
            <b>{circuitName(team.circuit)}</b>
            {d?.recent_matches[0] && <span>Latest match {date(d.recent_matches[0].scheduled_start)}</span>}
          </span>
        ),
        facts: s && (played ? <BoardFigures figures={[...(series ? [{ value: series, label: "series" }] : []), { value: maps, label: "maps" }, { value: <Rate value={s.round_win_rate} />, label: `of ${num(s.rounds_played)} rounds won` }]} /> : <NoMaps team={d.team} />),
        children: d && d.form.length > 0 && (
          <div className="absolute top-7 right-(--g) phone:static">
            <FormBars games={formGames(d.form)} className="wide:text-right" />
          </div>
        ),
      }}
      right={{
        tone: "plain",
        slim: team && (
          <>
            <b className="mr-2.5 text-[0.9375rem]">Who do you play next?</b>
            {results.slice(0, 4).map((r, i) => (
              <QuickPick key={r.id} us={team.id} r={r} className={cn(i > 1 && "max-[1279px]:hidden", i > 2 && "max-[1399px]:hidden")} />
            ))}
          </>
        ),
        children: <NextOpponent key={team?.id} us={team} results={results} loaded={!!d} />,
      }}
    />
  );
}

const askCls = "mt-4 flex h-[clamp(3.25rem,4vw,4.5rem)] shrink-0 items-center gap-3 bg-them px-4 text-[clamp(1.125rem,1.4vw,1.625rem)] text-ink focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-foreground";
const halfCls = "flex h-full flex-col pt-5 pr-(--m) pb-3.5 pl-(--g) phone:p-0";

function Question() {
  return <h2 className="type-wide text-[clamp(1.875rem,3.62vw,4.25rem)] leading-[0.98] tracking-[-0.026em] text-balance">Who do you play next?</h2>;
}

/** The question before the page knows its address and its teams. */
export function NextOpponentLoading() {
  return (
    <div className={halfCls}>
      <Question />
      <div className={askCls}>
        <Search className="size-[1.1em] shrink-0" strokeWidth={2.4} aria-hidden />
        <span className="font-semibold">Type a team name</span>
      </div>
    </div>
  );
}

function NextOpponent({ us, results, loaded }: { us: Team | undefined; results: Result[]; loaded: boolean }) {
  const { data } = useFilters();
  const { withScope } = useScope();
  const router = useRouter();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [typed, setTyped] = useState("");

  // Teams of the same circuit first: the others can only meet in the data, not in a match.
  const teams = useMemo(() => {
    const others = (data?.teams ?? []).filter((t) => t.id !== us?.id);
    return [...others].sort((a, b) => Number(b.circuit === us?.circuit) - Number(a.circuit === us?.circuit));
  }, [data, us]);
  const rivals = teams.filter((t) => t.circuit === us?.circuit).length;
  const found = typed.trim() ? matches(teams, typed, (t) => t.name, (t) => monogram(t.name)).map((m) => m.item) : null;
  const met = new Map(results.map((r) => [r.id, r]));
  // Without its year, a result of last season would look like a mistake in the order.
  const year = (day: string) => date(day).slice(-4);
  const when = (r: Result) => (year(r.date) === year(results[0].date) ? shortDate(r.date) : monthYear(r.date));
  const rows = (found ?? results).slice(0, SHOWN);

  const open = (e: FormEvent) => {
    e.preventDefault();
    if (us && found?.length) router.push(withScope(prepHref(us.id, found[0].id)));
    else field.current?.focus();
  };
  /** The arrow keys go from the field into the list and through it. */
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const stops = [field.current, ...(list.current?.querySelectorAll("a") ?? [])];
    const next = stops[stops.indexOf(document.activeElement as HTMLInputElement) + (e.key === "ArrowDown" ? 1 : -1)];
    if (!next) return;
    e.preventDefault();
    next.focus();
  };

  return (
    <div className={halfCls} onKeyDown={onKeyDown}>
      <Question />
      <form role="search" onSubmit={open} className={askCls}>
        <Search className="size-[1.1em] shrink-0" strokeWidth={2.4} aria-hidden />
        <label className="sr-only" htmlFor={id}>
          Next opponent{us && ` of ${us.name}`}
        </label>
        <input
          ref={field}
          id={id}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          placeholder="Type a team name"
          className="h-full min-w-0 flex-1 bg-transparent font-semibold !outline-none placeholder:text-ink placeholder:opacity-100"
        />
        {rivals > 0 && (
          <span className="text-sm font-medium whitespace-nowrap" aria-hidden>
            {num(rivals)} {us?.circuit === "vct" ? "VCT teams" : "teams"}
          </span>
        )}
      </form>
      <p role="status" className="mt-3.5 mb-1 text-sm text-pretty text-muted-foreground">
        {found
          ? found.length
            ? `${plural(found.length, "team")} found${found.length > SHOWN ? ", the best matches first" : ""}. Enter opens the first one.`
            : "No team in the data has this name."
          : results.length || !loaded
            ? "Latest results. Pick a team to prepare for it again."
            : `No match of ${us?.name ?? "this team"} in the current filters. Type a team name.`}
      </p>
      <ul ref={list} className="flex flex-1 flex-col phone:flex-none">
        {us &&
          rows.map((t) => {
            const result = met.get(t.id);
            return (
              <li key={t.id} className="min-h-8 flex-[0_1_20%] border-t border-border phone:min-h-12">
                <OpponentLink us={us} team={t} result={result} when={result && when(result)} circuit={"circuit" in t ? t.circuit : us.circuit} />
              </li>
            );
          })}
      </ul>
    </div>
  );
}

function OpponentLink({ us, team, result: r, when, circuit }: { us: Team; team: { id: string; name: string }; result?: Result; when?: string; circuit: string | null }) {
  return (
    <ScopedLink
      href={prepHref(us.id, team.id)}
      aria-label={`Prepare for ${team.name}${r ? `. Latest result ${r.own}–${r.other}, ${date(r.date)}` : ""}`}
      className="group/opp grid h-full grid-cols-[minmax(0,1fr)_4.875rem_4.25rem_5.5rem] items-center gap-2.5 text-sm transition-[padding] duration-100 hover:bg-them hover:px-3 hover:text-ink focus-visible:bg-them focus-visible:px-3 focus-visible:text-ink focus-visible:-outline-offset-3 phone:min-h-12 phone:grid-cols-[minmax(0,1fr)_4.875rem_1rem]"
    >
      <span className="type-wide truncate text-[clamp(1rem,1.25vw,1.4375rem)]">
        <span data-fly className="inline-block max-w-full truncate align-bottom">
          {team.name}
        </span>
      </span>
      {r ? (
        <>
          <span className="flex items-center gap-2">
            <ResultMark won={r.won} className="group-hover/opp:bg-ink group-hover/opp:text-foreground group-hover/opp:ring-0 group-focus-visible/opp:bg-ink group-focus-visible/opp:text-foreground group-focus-visible/opp:ring-0" />
            <b className="type-figure text-[1.375rem]">
              {r.own}–{r.other}
            </b>
          </span>
          <span className="text-right text-muted-foreground group-hover/opp:text-ink group-focus-visible/opp:text-ink phone:hidden">{when}</span>
        </>
      ) : (
        <span className="text-muted-foreground group-hover/opp:text-ink group-focus-visible/opp:text-ink wide:col-span-2">{circuit === us.circuit ? "not met" : circuit === "vct" ? "VCT" : "GC"}</span>
      )}
      <span className="flex items-center justify-end gap-1.5 font-semibold text-muted-foreground group-hover/opp:text-ink group-focus-visible/opp:text-ink">
        <span className="phone:sr-only">Prepare</span> <ArrowRight className="size-3.5" strokeWidth={2.4} aria-hidden />
      </span>
    </ScopedLink>
  );
}

function QuickPick({ us, r, mark, className }: { us: string; r: Result; /** With its latest result. */ mark?: boolean; className?: string }) {
  return (
    <ScopedLink
      href={prepHref(us, r.id)}
      aria-label={`Prepare for ${r.name}`}
      className={cn("group/opp inline-flex h-8 items-center gap-2 px-2.5 text-sm font-semibold whitespace-nowrap hover:bg-them hover:text-ink", className)}
    >
      {mark && <ResultMark won={r.won} className="group-hover/opp:bg-ink group-hover/opp:text-foreground group-hover/opp:ring-0" />}
      <span data-fly>{r.name}</span>
    </ScopedLink>
  );
}

/** Our other team in one strip below the board. It changes places with the team above. */
export function SecondTeam({ team, d, onSwap }: { team: Team; d: Profile | undefined; onSwap: () => void }) {
  const { scope } = useScope();
  const s = d?.summary;
  const results = d ? resultsOf(team.id, d.recent_matches) : [];
  return (
    <section aria-label={team.name} className="no-print relative z-1 mt-[3px] grid bg-card wide:h-[clamp(3.625rem,4.5vw,5rem)] wide:grid-cols-2">
      <button type="button" onClick={onSwap} aria-label={`Show ${team.name} on the board`} className="flex items-center gap-x-4 bg-us-dim pr-(--g) pl-(--m) text-sm hover:bg-[#28528d] focus-visible:-outline-offset-4 phone:h-15">
        <span className="type-wide text-[clamp(1.25rem,1.7vw,2rem)] tracking-[-0.02em] whitespace-nowrap">{team.name}</span>
        <span className="whitespace-nowrap phone:hidden">{circuitName(team.circuit)}</span>
        {s && s.maps > 0 && (
          <span className="ml-auto whitespace-nowrap">
            {scope.map ? (
              <>
                Maps <b>{`${s.maps_won}–${s.maps - s.maps_won}`}</b>
              </>
            ) : (
              <>
                Series <b>{`${s.series_won}–${s.series_lost}`}</b>
              </>
            )}
          </span>
        )}
        <ArrowUpDown className={cn("size-5 shrink-0", !(s && s.maps > 0) && "ml-auto")} aria-hidden />
      </button>
      <div className="flex items-center gap-x-0.5 pr-(--m) pl-(--g) text-sm phone:flex-wrap phone:gap-y-1 phone:px-(--m) phone:py-2.5">
        {results.length > 0 ? (
          <>
            <span className="mr-2 whitespace-nowrap text-muted-foreground phone:w-full">Prepare for</span>
            {results.slice(0, SHOWN).map((r, i) => (
              <QuickPick key={r.id} us={team.id} r={r} mark className={cn("phone:-ml-2.5 phone:mr-2.5", i > 1 && "min-[1000px]:max-[1199px]:hidden", i > 2 && "min-[1000px]:max-[1359px]:hidden", i > 3 && "min-[1000px]:max-[1839px]:hidden")} />
            ))}
          </>
        ) : (
          s && <span className="text-muted-foreground">No maps in the current filters.</span>
        )}
      </div>
    </section>
  );
}

/** The filters leave nothing of this team: say why, and offer the way out. */
function NoMaps({ team }: { team: S["TeamInfo"] }) {
  const { scope, setParams } = useScope();
  const otherCircuit = scope.circuit !== "all" && team.circuit !== scope.circuit;
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="max-w-[46ch] text-pretty">
        <b>No maps in the current filters.</b>{" "}
        {otherCircuit
          ? `${team.name} plays in ${circuitName(team.circuit)}, and the filters show ${circuitName(scope.circuit)} only.`
          : team.first_seen && team.last_seen && `The matches of ${team.name} in the data run from ${date(team.first_seen)} to ${date(team.last_seen)}.`}
      </p>
      <button type="button" onClick={() => setParams({ circuit: null, event: null, map: null, date_from: null, date_to: null })} className="h-11 bg-ink px-4 font-semibold text-foreground hover:bg-accent">
        Show all matches
      </button>
    </div>
  );
}
