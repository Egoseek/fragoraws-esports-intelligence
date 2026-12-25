"use client";

import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef } from "react";
import { ScopedLink } from "@/components/domain/links";
import { SideDot } from "@/components/kit/badges";
import { DataTable } from "@/components/kit/data-table";
import { InfoTip } from "@/components/kit/info-tip";
import { IntervalBar, intervalText, sharedDomain } from "@/components/kit/interval";
import { PageHeader } from "@/components/kit/page-header";
import { Panel } from "@/components/kit/panel";
import { Segmented } from "@/components/kit/segmented";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { S } from "@/lib/api";
import { buyType, DASH, date, mapName, num, pct, plural, side, winType } from "@/lib/format";
import { METRIC_LABEL, METRIC_OUTCOMES, ROUND_METRICS, ROUND_OUTCOME } from "@/lib/metrics";
import { usePageTitle } from "@/lib/page-title";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { averageName } from "@/lib/teams";
import { cn } from "@/lib/utils";

type Rounds = S["RoundsBehind"];
type Round = S["RoundBehind"];
type Outcome = Rounds["outcome"];
type Words = { success: string; failure: string };

const PAGE = 50;
/** With fewer rounds than this the API gives no verdict on a rate. */
const MIN_ROUNDS = 20;
const OUTCOMES: Outcome[] = ["all", "success", "failure"];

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
function comparison(d: S["TeamProfile"], metric: string): string | null {
  const m = d.round_metrics[metric];
  const average = d.baseline_metrics[metric]?.rate;
  if (!m?.n || average === null || average === undefined) return null;
  const than = `the ${averageName(d.baseline_circuit)} of ${pct(average, 1)}`;
  if (m.n < MIN_ROUNDS) return `Too few rounds to compare with ${than}.`;
  const verdict = d.strengths_weaknesses.find((f) => f.metric === metric)?.verdict;
  const words = verdict === "strength" ? "Clearly above" : verdict === "weakness" ? "Clearly below" : "Not clearly different from";
  return `${words} ${than} (90% interval ${intervalText(m.low, m.high)}).`;
}

export function TeamRoundsView({ id }: { id: string }) {
  const { scope, params, searchParams, setParams } = useScope();
  const { metric, outcome, page } = readChoice(searchParams);
  const words = METRIC_OUTCOMES[metric.key] ?? ROUND_OUTCOME;
  const onMap = scope.map ? ` on ${mapName(scope.map)}` : "";
  const q = useApi<Rounds>(`/teams/${encodeURIComponent(id)}/rounds`, { ...params, metric: metric.key, outcome, limit: PAGE, offset: (page - 1) * PAGE });
  // The profile has the average. Coming from there, it is already loaded.
  const profile = useApi<S["TeamProfile"]>(`/teams/${encodeURIComponent(id)}`, params);
  const versus = profile.data && !profile.isPlaceholderData ? comparison(profile.data, metric.key) : null;
  const team = q.data?.team_name;
  usePageTitle(team ? `${metric.label} of ${team}${onMap}` : null);

  // While the next metric loads, the last answer is still there. Its totals must not stand under the new name.
  const total = q.data?.metric === metric.key ? q.data.total : undefined;
  const pages = Math.max(1, Math.ceil((q.data?.matching ?? 0) / PAGE));
  const pastTheEnd = !!q.data && !q.isPlaceholderData && page > pages;
  useEffect(() => {
    if (pastTheEnd) setParams({ page: pages > 1 ? pages : null });
  }, [pastTheEnd, pages, setParams]);

  const top = useRef<HTMLDivElement>(null);
  const openPage = (next: number) => {
    setParams({ page: next > 1 ? next : null }, { push: true });
    top.current?.scrollIntoView({ block: "start" });
  };

  return (
    <>
      <PageHeader eyebrow={team ?? "Team"} title={`${metric.label}${onMap}: the rounds behind it`} description={metric.def}>
        <Button asChild variant="outline" size="sm">
          <ScopedLink href={`/teams/${encodeURIComponent(id)}`}>
            <ArrowLeft /> {team ? `Profile of ${team}` : "Team profile"}
          </ScopedLink>
        </Button>
      </PageHeader>
      <div ref={top} className="scroll-mt-20">
        <Panel
          title={total?.n ? <span className="tabular">{`${num(total.successes)} of ${num(total.n)} rounds, ${pct(total.rate, 1)}`}</span> : "Rounds"}
          description={
            <>
              {versus && <span className="tabular mb-0.5 block text-[13px] text-foreground">{versus}</span>}
              Newest first. Open a row to see that round on the match page.
            </>
          }
          bodyClassName="pt-3"
          action={
            <>
              <Select value={metric.key} onValueChange={(v) => setParams({ metric: v, page: null })}>
                <SelectTrigger size="sm" className="h-8 w-52 text-xs" aria-label="Round metric">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROUND_METRICS.map((m) => (
                    <SelectItem key={m.key} value={m.key}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Segmented
                label="Which rounds"
                value={outcome}
                onChange={(v) => setParams({ outcome: v === "all" ? null : v, page: null })}
                options={[
                  ["all", <Count key="all" text="All" n={total?.n} />],
                  ["success", <Count key="success" text={words.success} n={total?.successes} />],
                  ["failure", <Count key="failure" text={words.failure} n={total && total.n - total.successes} />],
                ]}
                className="h-8"
              />
            </>
          }
        >
          <QueryView query={q} loading={<LoadingBlock rows={14} />}>
            {(d) =>
              d.items.length ? (
                <>
                  <BySide d={d} />
                  <RoundTable d={d} />
                  <Pager d={d} page={page} pages={pages} onOpen={openPage} />
                </>
              ) : d.matching ? (
                // Past the end of the list: the last page is on its way.
                <LoadingBlock rows={14} />
              ) : (
                <NoRounds d={d} words={words} onAll={() => setParams({ outcome: null, page: null })} />
              )
            }
          </QueryView>
        </Panel>
      </div>
    </>
  );
}

const SIDE_VERDICT: Record<S["SideRate"]["verdict"], { words: string; tone: "good" | "bad" | "neutral"; className: string }> = {
  above: { words: "Clearly above", tone: "good", className: "font-medium text-good" },
  below: { words: "Clearly below", tone: "bad", className: "font-medium text-bad" },
  inconclusive: { words: "Not clearly different from", tone: "neutral", className: "text-muted-foreground" },
  insufficient: { words: "Too few rounds to compare with", tone: "neutral", className: "text-muted-foreground" },
};

/** The same rate on attack and on defense: the first question after "is this number good?" is "where does it come from?". */
function BySide({ d }: { d: Rounds }) {
  if (!d.by_side.length) return null;
  const domain = sharedDomain(d.by_side);
  return (
    <section className="mb-4">
      <h3 className="mb-2 flex items-center gap-1.5 text-xs font-medium">
        The same rate by side
        <InfoTip label="How the sides are compared">
          Each side is compared with the {averageName(d.baseline_circuit)} of the same side, by the same rule. It is a second look at the same rounds, so a colored side shows where to look. It is not a second proof.
        </InfoTip>
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {d.by_side.map((s) => {
          const verdict = SIDE_VERDICT[s.verdict];
          return (
            <div key={s.side} className="rounded-lg border border-border px-3 py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-medium">
                  <SideDot side={s.side} />
                  {side(s.side)}
                </span>
                <span className="tabular text-xs text-muted-foreground">
                  <span className="mr-1.5 text-sm font-semibold text-foreground">{pct(s.rate, 1)}</span>
                  {num(s.successes)} of {num(s.n)}
                </span>
              </div>
              <IntervalBar rate={s.rate} low={s.low} high={s.high} league={s.league} tone={verdict.tone} domain={domain} className="my-1" />
              <p className={cn("tabular text-xs text-pretty", verdict.className)}>
                {verdict.words} the {averageName(d.baseline_circuit)} on {side(s.side).toLowerCase()}: {pct(s.league, 1)}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Count({ text, n }: { text: string; n: number | undefined }) {
  return (
    <>
      {text} {n !== undefined && <span className="tabular">{num(n)}</span>}
    </>
  );
}

const gameHref = (r: Round) => `/games/${encodeURIComponent(r.game_id)}?round=${r.round_number}`;

function RoundTable({ d }: { d: Rounds }) {
  const { withScope } = useScope();
  return (
    <DataTable
      dense
      caption={`${METRIC_LABEL[d.metric]}: rounds of ${d.team_name}`}
      rows={d.items}
      rowKey={(r) => `${r.game_id}-${r.round_number}`}
      rowHref={(r) => withScope(gameHref(r))}
      columns={[
        {
          key: "date",
          header: "Date",
          cell: (r) => (
            <ScopedLink href={gameHref(r)} title={r.event} className="font-medium underline-offset-2 hover:text-primary hover:underline">
              {date(r.scheduled_start)}
              <span className="sr-only">
                : open round {r.round_number} on {mapName(r.map)}
              </span>
            </ScopedLink>
          ),
        },
        { key: "opponent", header: "Opponent", cell: (r) => r.opponent_name ?? DASH },
        { key: "map", header: "Map", cell: (r) => mapName(r.map) },
        { key: "round", header: "Round", align: "right", cell: (r) => r.round_number },
        {
          key: "side",
          header: "Side",
          cell: (r) => (
            <span className="inline-flex items-center gap-1.5">
              <SideDot side={r.side} />
              {side(r.side)}
            </span>
          ),
        },
        {
          key: "buy",
          header: "Buy",
          info: "By the value of the whole team's loadout at the end of the buy phase: eco below 5,000 credits, semi-eco below 10,000, semi-buy below 20,000, full buy from 20,000.",
          cell: (r) => buyType(r.buy),
        },
        { key: "opp_buy", header: "Opponent buy", cell: (r) => buyType(r.opp_buy) },
        { key: "first_kill", header: "First kill", info: `Whether ${d.team_name} got the first kill of the round.`, cell: (r) => (r.first_kill === null ? DASH : r.first_kill ? "Yes" : "No") },
        { key: "plant", header: "Plant", info: `The site where the spike was planted: by ${d.team_name} on attack, by the opponent on defense.`, cell: (r) => (!r.planted ? "No" : r.site ? `Site ${r.site}` : "Site not logged") },
        { key: "end", header: "How it ended", cell: (r) => winType(r.win_type) },
        { key: "result", header: "Result", cell: (r) => <span className={cn("text-xs font-semibold", r.won ? "text-good" : "text-bad")}>{r.won ? "Won" : "Lost"}</span> },
      ]}
    />
  );
}

function Pager({ d, page, pages, onOpen }: { d: Rounds; page: number; pages: number; onOpen: (page: number) => void }) {
  return (
    <nav aria-label="Pages" className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
      <span className="tabular">
        {num(d.offset + 1)}–{num(d.offset + d.items.length)} of {plural(d.matching, "round")}
      </span>
      {pages > 1 && (
        <span className="flex items-center gap-1">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onOpen(page - 1)}>
            <ChevronLeft /> Newer
          </Button>
          <span className="tabular px-2">
            Page {d.offset / PAGE + 1} of {pages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onOpen(page + 1)}>
            Older <ChevronRight />
          </Button>
        </span>
      )}
    </nav>
  );
}

function NoRounds({ d, words, onAll }: { d: Rounds; words: Words; onAll: () => void }) {
  if (d.total.n === 0)
    return <EmptyState title="No such rounds with the current filters">{d.team_name} has no round that counts for this metric here. Widen the filters above, or choose another metric.</EmptyState>;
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
