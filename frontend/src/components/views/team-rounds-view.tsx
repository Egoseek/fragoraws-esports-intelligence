"use client";

import { ArrowLeft, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { MapSilhouette } from "@/components/charts/map-shape";
import { ScopedLink } from "@/components/domain/links";
import { ResultMark, SideDot, StrengthFlag } from "@/components/kit/badges";
import { Board, ChoiceLink, TitleBoard } from "@/components/kit/board";
import { BoardSelect } from "@/components/kit/board-select";
import { Duel, Duels, type DuelSide } from "@/components/kit/duel";
import { Rate } from "@/components/kit/figure";
import { InfoTip } from "@/components/kit/info-tip";
import { intervalText } from "@/components/kit/interval";
import { Pager } from "@/components/kit/pager";
import { Section, Sections } from "@/components/kit/sections";
import { Segmented } from "@/components/kit/segmented";
import { EmptyState, ErrorState, LoadingBlock, QueryView } from "@/components/kit/states";
import { SeamHead } from "@/components/kit/tally";
import { Desk, PageBody } from "@/components/shell/desk";
import { Button } from "@/components/ui/button";
import { useAddress } from "@/lib/address";
import type { S } from "@/lib/api";
import { buyType, DASH, date, mapName, num, pct, plural, side, winType } from "@/lib/format";
import { METRIC_LABEL, METRIC_OUTCOMES, ROUND_METRICS, ROUND_OUTCOME } from "@/lib/metrics";
import { usePageTitle } from "@/lib/page-title";
import { useApi, useFilters, useOurs } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { averageName } from "@/lib/teams";
import { tip } from "@/lib/tip";

type Rounds = S["RoundsBehind"];
type Round = S["RoundBehind"];
type Outcome = Rounds["outcome"];
type Words = { success: string; failure: string };

const PAGE = 50;
/** With fewer rounds than this the API gives no verdict on a rate. */
const MIN_ROUNDS = 20;
const OUTCOMES: Outcome[] = ["all", "success", "failure"];
const BUYS = "By the value of the whole team's loadout at the end of the buy phase: eco below 5,000 credits, semi-eco below 10,000, semi-buy below 20,000, full buy from 20,000.";

/** An address can be typed by hand or be out of date, so unknown values fall back to a valid choice. */
function readChoice(sp: { get(name: string): string | null }) {
  const page = Number(sp.get("page"));
  return {
    metric: ROUND_METRICS.find((m) => m.key === sp.get("metric")) ?? ROUND_METRICS[0],
    outcome: OUTCOMES.find((o) => o === sp.get("outcome")) ?? "all",
    page: Number.isInteger(page) && page > 0 && page < 10_000 ? page : 1,
  };
}

/** How the rate compares with the average, in the same words as the verdicts on the team profile. */
function verdictOf(d: S["TeamProfile"], metric: string): string {
  if (d.round_metrics[metric].n < MIN_ROUNDS) return "too few rounds";
  const verdict = d.strengths_weaknesses.find((f) => f.metric === metric)?.verdict;
  return verdict === "strength" ? "clearly above" : verdict === "weakness" ? "clearly below" : "not clearly different";
}

export function TeamRoundsView() {
  const id = useAddress("teamId");
  const { scope, params, searchParams, setParams } = useScope();
  const { metric, outcome, page } = readChoice(searchParams);
  const words = METRIC_OUTCOMES[metric.key] ?? ROUND_OUTCOME;
  const onMap = scope.map ? ` on ${mapName(scope.map)}` : "";
  const query = useApi<Rounds>(`/teams/${encodeURIComponent(id)}/rounds`, { ...params, metric: metric.key, outcome, limit: PAGE, offset: (page - 1) * PAGE });
  // The profile has the average and the interval of every metric. Coming from there, it is already loaded.
  const profile = useApi<S["TeamProfile"]>(`/teams/${encodeURIComponent(id)}`, params);
  const p = profile.data?.team.id === id && !profile.isPlaceholderData ? profile.data : undefined;
  const team = useFilters().data?.teams.find((t) => t.id === id) ?? p?.team;
  const tone = useOurs().has(id) ? "us" : "them";
  usePageTitle(team ? `${metric.label} of ${team.name}${onMap}` : null);

  const pages = Math.max(1, Math.ceil((query.data?.matching ?? 0) / PAGE));
  const pastTheEnd = !!query.data && !query.isPlaceholderData && page > pages;
  useEffect(() => {
    if (pastTheEnd) setParams({ page: pages > 1 ? pages : null });
  }, [pastTheEnd, pages, setParams]);

  const list = useRef<HTMLDivElement>(null);
  const openPage = (next: number) => {
    setParams({ page: next > 1 ? next : null }, { push: true });
    list.current?.closest("section")?.scrollIntoView({ block: "start" });
  };

  if (query.error && !team)
    return (
      <Sections>
        <TitleBoard title="Rounds" />
        <Desk />
        <PageBody className="pt-10">
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        </PageBody>
      </Sections>
    );

  const m = p?.round_metrics[metric.key];
  const base = p?.baseline_metrics[metric.key];
  // While the next metric loads, the last answer is still there. Its rounds must not stand under the new name.
  const total = query.data?.metric === metric.key ? query.data.total : undefined;
  return (
    <Sections>
      <Board
        size="versus"
        label={`${metric.label} of ${team?.name ?? "the team"} against the average`}
        seam={metric.label}
        left={{
          tone,
          name: team?.name ?? "",
          href: `/teams/${encodeURIComponent(id)}`,
          top: (
            <ChoiceLink href={`/teams/${encodeURIComponent(id)}`}>
              <ArrowLeft className="size-4" strokeWidth={2.4} aria-hidden /> Team profile
            </ChoiceLink>
          ),
          figure: m && <Rate value={m.rate} />,
          slim: metric.label,
          facts: m && (
            <>
              <span>
                <b>{num(m.successes)}</b> of {plural(m.n, "round")}
              </span>
              {m.n > 0 && <span>90% interval {intervalText(m.low, m.high)}</span>}
              {scope.map && <span>only {mapName(scope.map)}</span>}
            </>
          ),
        }}
        right={{
          tone: "average",
          name: averageName(p?.baseline_circuit ?? team?.circuit ?? "all"),
          figure: m && <Rate value={base?.rate} />,
          top: <BoardSelect label="Round metric" value={metric.key} align="end" onChange={(v) => setParams({ metric: v, page: null })} options={ROUND_METRICS.map((x) => ({ value: x.key, label: x.label }))} />,
          facts: p && m && base && (
            <>
              <span>{num(base.n)} rounds of all teams</span>
              {m.n > 0 && (
                <span>
                  <span className="phone:hidden">{team?.name}: </span>
                  <b>{verdictOf(p, metric.key)}</b>
                </span>
              )}
            </>
          ),
        }}
      />
      <Desk />
      <PageBody>
        <QueryView query={query} loading={<LoadingBlock rows={14} className="mt-10" />} className={query.data ? undefined : "mt-10"}>
          {(d) => (
            <>
              {d.by_side.length > 0 && <BySide d={d} />}
              <Section
                id="rounds"
                label="Rounds"
                title={d.matching ? `${num(d.matching)} ${d.matching === 1 ? "round" : "rounds"} to watch` : "Rounds"}
                aside={
                  <>
                    <p>{metric.def} Newest first. Open a round to see it on the match page.</p>
                    <Segmented
                      label="Which rounds"
                      value={outcome}
                      onChange={(v) => setParams({ outcome: v === "all" ? null : v, page: null })}
                      options={[
                        ["all", <Counted key="all" text="All" n={total?.n} />],
                        ["success", <Counted key="success" text={words.success} n={total?.successes} />],
                        ["failure", <Counted key="failure" text={words.failure} n={total && total.n - total.successes} />],
                      ]}
                      className="no-print mt-1"
                    />
                  </>
                }
              >
                <div ref={list}>
                  {d.items.length ? (
                    <>
                      <RoundList d={d} />
                      <Pager from={d.offset + 1} to={d.offset + d.items.length} of={d.matching} unit={d.matching === 1 ? "round" : "rounds"} page={d.offset / PAGE + 1} pages={pages} onOpen={openPage} />
                    </>
                  ) : d.matching ? (
                    // Past the end of the list: the last page is on its way.
                    <LoadingBlock rows={14} />
                  ) : (
                    <NoRounds d={d} words={words} onAll={() => setParams({ outcome: null, page: null })} />
                  )}
                </div>
              </Section>
            </>
          )}
        </QueryView>
      </PageBody>
    </Sections>
  );
}

function Counted({ text, n }: { text: string; n: number | undefined }) {
  return (
    <>
      {text} {n !== undefined && <span className="tabular">{num(n)}</span>}
    </>
  );
}

/** The same rate on attack and on defense: the first question after "is this number good?" is "where does it come from?". */
function BySide({ d }: { d: Rounds }) {
  const average = averageName(d.baseline_circuit);
  const half = (which: "attacker" | "defender"): DuelSide => {
    const s = d.by_side.find((x) => x.side === which);
    const name = side(which);
    if (!s) return { tone: which === "attacker" ? "attack" : "defense", rate: null, count: `no rounds on ${name.toLowerCase()}` };
    const clear = s.verdict === "above" || s.verdict === "below";
    return {
      tone: which === "attacker" ? "attack" : "defense",
      rate: s.rate,
      low: s.low,
      high: s.high,
      average: s.league,
      lit: clear,
      few: s.verdict === "insufficient",
      label: clear ? <StrengthFlag good={s.verdict === "above"}>{s.verdict === "above" ? "Clearly above" : "Clearly below"}</StrengthFlag> : <span className="font-[450] text-muted-foreground">{s.verdict === "insufficient" ? "Too few rounds" : "Not clearly different"}</span>,
      count: `${num(s.successes)} of ${num(s.n)}`,
      tip: `${name}: ${pct(s.rate, 1)}. 90% interval ${intervalText(s.low, s.high)}. ${average} on ${name.toLowerCase()}: ${pct(s.league, 1)}.`,
    };
  };
  return (
    <Section
      id="sides"
      label="By side"
      title="On attack or on defense?"
      info={`Each side is compared with the ${average} of the same side, by the same rule. It is a second look at the same rounds, so a colored side shows where to look. It is not a second proof.`}
      aside={<p>The same rate on each side. The white lines are the {average} on that side, the thin lines are the 90% interval.</p>}
    >
      <SeamHead left="Attack" right="Defense" tones={["attack", "defense"]} className="wide:mx-[8rem]" />
      <Duels>
        <Duel lit title={METRIC_LABEL[d.metric]} left={half("attacker")} right={half("defender")} averageName="average" />
      </Duels>
    </Section>
  );
}

/* ───────────── the rounds, map by map ───────────── */

const roundHref = (r: Round) => `/games/${encodeURIComponent(r.game_id)}?round=${r.round_number}`;

/** Consecutive rounds of the same map belong together: they are in one video. */
function byGame(items: Round[]): Round[][] {
  const groups: Round[][] = [];
  for (const r of items) {
    const last = groups.at(-1);
    if (last && last[0].game_id === r.game_id) last.push(r);
    else groups.push([r]);
  }
  return groups;
}

function GameHead({ r, n }: { r: Round; n: number }) {
  return (
    <span className="flex items-start gap-3.5">
      <MapSilhouette map={r.map} className="h-12 w-14 shrink-0" />
      <span className="min-w-0">
        <ScopedLink href={`/games/${encodeURIComponent(r.game_id)}`} className="type-wide block text-lg leading-tight underline-offset-3 hover:underline">
          {mapName(r.map)}
        </ScopedLink>
        <span className="block text-sm leading-snug font-medium">against {r.opponent_name ?? DASH}</span>
        <span className="mt-0.5 block text-xs leading-snug font-normal text-muted-foreground">
          {date(r.scheduled_start)}, {r.event}
        </span>
        {n > 1 && <span className="block text-xs leading-snug font-normal text-muted-foreground">{num(n)} of these rounds</span>}
      </span>
    </span>
  );
}

/** The number of the round, as the button that opens it. */
function OpenRound({ r }: { r: Round }) {
  return (
    <ScopedLink href={roundHref(r)} {...tip("Open this round on the match page")} aria-label={`Open round ${r.round_number} on ${mapName(r.map)}`} className="group/open inline-flex items-center gap-2.5">
      <span className="grid size-6 place-items-center bg-muted text-foreground group-hover/open:bg-foreground group-hover/open:text-ink group-hover/round:bg-foreground group-hover/round:text-ink">
        <Play className="size-3" fill="currentColor" aria-hidden />
      </span>
      <span className="type-figure text-[1.375rem]">{r.round_number}</span>
    </ScopedLink>
  );
}

const SideName = ({ r }: { r: Round }) => (
  <span className="inline-flex items-center gap-2">
    <SideDot side={r.side} />
    {side(r.side)}
  </span>
);
const plant = (r: Round) => (!r.planted ? "No" : r.site ? `Site ${r.site}` : "Site not logged");

function RoundList({ d }: { d: Rounds }) {
  const router = useRouter();
  const { withScope } = useScope();
  const groups = byGame(d.items);
  const head = (text: ReactNode, info?: ReactNode, className = "") => (
    <th scope="col" className={`border-b border-line pr-4 pb-2 text-left align-bottom text-xs font-medium whitespace-nowrap text-muted-foreground ${className}`}>
      <span className="inline-flex min-h-5 items-center gap-1">
        {text}
        {info && <InfoTip>{info}</InfoTip>}
      </span>
    </th>
  );
  const cell = "border-b border-border pr-4 whitespace-nowrap";
  return (
    <>
      <table className="w-full border-separate border-spacing-0 text-sm phone:hidden">
        <caption className="sr-only">
          {METRIC_LABEL[d.metric]}: rounds of {d.team_name}
        </caption>
        <thead className="sticky top-[calc(var(--bug)+var(--desk))] z-20 bg-background">
          <tr>
            {head("Map", undefined, "w-[26%]")}
            {head("Round")}
            {head("Side")}
            {head("Buy", BUYS)}
            {head("Opponent buy")}
            {head("First kill", `Whether ${d.team_name} got the first kill of the round.`)}
            {head("Plant", `The site where the spike was planted: by ${d.team_name} on attack, by the opponent on defense.`)}
            {head("How it ended")}
            {head("Result")}
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={`${g[0].game_id}-${g[0].round_number}`} className="break-inside-avoid">
            {g.map((r, i) => (
              <tr key={r.round_number} onClick={(e) => !(e.target as HTMLElement).closest("a,button,th") && router.push(withScope(roundHref(r)))} className="group/round h-10 cursor-pointer [&>td]:hover:bg-card">
                {i === 0 && (
                  <th scope="rowgroup" rowSpan={g.length} className="cursor-auto border-b border-border pr-6 text-left align-top">
                    <div className="sticky top-[calc(var(--bug)+var(--desk)+2.25rem)] py-2.5">
                      <GameHead r={r} n={g.length} />
                    </div>
                  </th>
                )}
                <td className={cell}>
                  <OpenRound r={r} />
                </td>
                <td className={cell}>
                  <SideName r={r} />
                </td>
                <td className={cell}>{buyType(r.buy)}</td>
                <td className={cell}>{buyType(r.opp_buy)}</td>
                <td className={cell}>{r.first_kill === null ? DASH : r.first_kill ? "Yes" : "No"}</td>
                <td className={cell}>{plant(r)}</td>
                <td className={cell}>{winType(r.win_type)}</td>
                <td className={cell}>
                  <ResultMark won={r.won} />
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      <ul className="wide:hidden">
        {groups.map((g) => (
          <li key={`${g[0].game_id}-${g[0].round_number}`} className="mb-7">
            <h3 className="border-b border-line pb-2.5">
              <GameHead r={g[0]} n={g.length} />
            </h3>
            <ul>
              {g.map((r) => (
                <li key={r.round_number} className="relative grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-border py-2.5 text-sm [&_a]:after:absolute [&_a]:after:inset-0">
                  <OpenRound r={r} />
                  <span className="min-w-0 leading-snug">
                    <span className="block font-medium">
                      <SideName r={r} />, {buyType(r.buy).toLowerCase()} against {buyType(r.opp_buy).toLowerCase()}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {r.first_kill === null ? "" : r.first_kill ? "First kill, " : "First death, "}
                      {!r.planted ? "no plant" : r.site ? `plant on ${r.site}` : "plant"}, {winType(r.win_type).toLowerCase()}
                    </span>
                  </span>
                  <ResultMark won={r.won} />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </>
  );
}

function NoRounds({ d, words, onAll }: { d: Rounds; words: Words; onAll: () => void }) {
  if (d.total.n === 0)
    return <EmptyState title="No such rounds with the current filters">{d.team_name} has no round that counts for this metric here. Widen the filters, or choose another metric at the top.</EmptyState>;
  const [asked, other] = d.outcome === "success" ? [words.success, words.failure] : [words.failure, words.success];
  return (
    <EmptyState title={`Nothing under "${asked}"`}>
      <p>
        {d.total.n === 1 ? "The only round of this metric is" : `All ${num(d.total.n)} rounds of this metric are`} under &quot;{other}&quot;.
      </p>
      <Button variant="outline" size="sm" className="mt-3" onClick={onAll}>
        Show all rounds
      </Button>
    </EmptyState>
  );
}
