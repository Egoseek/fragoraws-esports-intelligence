"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Ban, Bot, FileText, Loader2, LocateFixed, MicOff, RotateCcw, Scale, TimerOff, Trash2, type LucideIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { ScopedLink } from "@/components/domain/links";
import { GROUNDING_INFO, GroundingSummary, OFFLINE_RULES, ReportActions, ScoutingReportView, SourceBadge } from "@/components/domain/scouting-report";
import { Pill } from "@/components/kit/badges";
import { DataTable } from "@/components/kit/data-table";
import { Panel } from "@/components/kit/panel";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api, type S } from "@/lib/api";
import { KIND_LABEL, useAssistantStatus, type ReportKind } from "@/lib/assistant";
import { DASH, date, num, pct, plural, points, shortDate } from "@/lib/format";
import { usePageTitle } from "@/lib/page-title";
import { useApi, useStatus } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { circuitName } from "@/lib/teams";

export function ReportsView() {
  const { searchParams, setParams } = useScope();
  const id = searchParams.get("id");
  // An open report has the page to itself, so it reads and prints like a document.
  if (id) return <SavedReport key={id} id={id} onDeleted={() => setParams({ id: null })} />;
  return (
    <div className="flex flex-col gap-8">
      <SavedReports />
      <MatchData />
      <Settings />
    </div>
  );
}

function Section({ title, text, children }: { title: string; text: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className="mb-3">
        <h2 id={id} className="text-base font-semibold tracking-tight">
          {title}
        </h2>
        <p className="mt-0.5 max-w-3xl text-xs text-pretty text-muted-foreground">{text}</p>
      </div>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}

/* ───────────── saved reports ───────────── */

function SavedReports() {
  const { withScope } = useScope();
  const reports = useApi<S["ReportSummary"][]>("/reports", undefined, { staleTime: 0 });
  usePageTitle("Reports & Settings");
  return (
    <Panel
      title="Saved reports"
      description="Reports you saved in the AI Scouting Assistant. They stay on this computer."
      action={
        <Button asChild size="sm" variant="outline">
          <ScopedLink href="/assistant">
            <Bot /> New report
          </ScopedLink>
        </Button>
      }
    >
      <QueryView
        query={reports}
        isEmpty={(d) => d.length === 0}
        empty={
          <EmptyState title="No saved reports yet">
            Make a report in the{" "}
            <ScopedLink href="/assistant" className="text-primary underline-offset-2 hover:underline">
              AI Scouting Assistant
            </ScopedLink>{" "}
            and choose “Save to reports”.
          </EmptyState>
        }
      >
        {(rows) => (
          <DataTable
            dense
            maxHeight={360}
            caption="Saved reports"
            rows={rows}
            rowKey={(r) => String(r.id)}
            rowHref={(r) => withScope(`/reports?id=${r.id}`)}
            defaultSort="created"
            columns={[
              {
                key: "title",
                header: "Report",
                className: "max-w-44 whitespace-normal sm:max-w-80",
                cell: (r) => (
                  <ScopedLink href={`/reports?id=${r.id}`} className="font-medium underline-offset-2 hover:text-primary hover:underline">
                    {r.title}
                  </ScopedLink>
                ),
                sort: (r) => r.title,
              },
              { key: "kind", header: "Type", cell: (r) => KIND_LABEL[r.kind as ReportKind] ?? r.kind, sort: (r) => r.kind },
              { key: "source", header: "Written by", cell: (r) => <SourceBadge source={r.source} model={r.model} />, sort: (r) => r.source },
              {
                key: "check",
                header: "Figure check",
                align: "right",
                info: GROUNDING_INFO,
                cell: (r) => (r.figures_checked ? <span className={r.figures_matched === r.figures_checked ? undefined : "text-warn"}>{`${num(r.figures_matched)} of ${num(r.figures_checked)}`}</span> : DASH),
                sort: (r) => (r.figures_checked ? (r.figures_matched ?? 0) / r.figures_checked : null),
              },
              { key: "created", header: "Saved", align: "right", cell: (r) => date(r.created_at), sort: (r) => r.created_at },
            ]}
          />
        )}
      </QueryView>
    </Panel>
  );
}

const text = (v: unknown) => (typeof v === "string" && v ? v : null);

function SavedReport({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const q = useApi<S["ReportOut"]>(`/reports/${encodeURIComponent(id)}`, undefined, { staleTime: 60_000 });
  usePageTitle(q.data?.title);
  return (
    <div className="flex flex-col gap-4 print:block">
      <Button asChild variant="ghost" size="sm" className="no-print w-fit">
        <ScopedLink href="/reports">
          <ArrowLeft /> All reports
        </ScopedLink>
      </Button>
      <QueryView query={q} loading={<LoadingBlock rows={12} />}>
        {(r) => (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start print:block">
            <Panel
              className="print:ring-0"
              action={
                <ReportActions title={r.title} markdown={r.content_md}>
                  <DeleteReport id={r.id} title={r.title} onDeleted={onDeleted} />
                </ReportActions>
              }
            >
              {r.report ? (
                <ScoutingReportView
                  report={r.report}
                  grounding={r.grounding}
                  meta={{ source: r.source, model: r.model, createdAt: r.created_at, scopeText: text(r.params.scope_text), question: text(r.params.question) }}
                />
              ) : (
                <pre className="text-xs whitespace-pre-wrap">{r.content_md}</pre>
              )}
            </Panel>
            {r.grounding && (
              <Panel className="no-print" title="Figure check" info={GROUNDING_INFO}>
                <GroundingSummary g={r.grounding} />
              </Panel>
            )}
          </div>
        )}
      </QueryView>
    </div>
  );
}

function DeleteReport({ id, title, onDeleted }: { id: number; title: string; onDeleted: () => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(next: boolean) {
    setOpen(next);
    setError(null);
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api.del(`/reports/${id}`);
      qc.invalidateQueries({ queryKey: ["/reports"] });
      qc.removeQueries({ queryKey: [`/reports/${id}`] });
      onDeleted();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={toggle}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="text-bad hover:text-bad">
          <Trash2 /> Delete
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this report?</DialogTitle>
          <DialogDescription>“{title}” will be removed from this computer. This cannot be undone.</DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-xs text-bad">
            The report was not deleted: {error}
          </p>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button variant="destructive" onClick={remove} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── the matches behind the numbers ───────────── */

type Coverage = S["CoverageRow"];

/** "Jan 16 to Aug 31, 2025"; with both years when they differ. */
function period(first: string, last: string): string {
  const [from, to] = [date(first), date(last)];
  if (from === to) return to;
  return from.slice(-4) === to.slice(-4) ? `${shortDate(first)} to ${to}` : `${from} to ${to}`;
}

function circuitPeriods(coverage: Coverage[]): string {
  return (["vct", "gc"] as const)
    .map((c) => coverage.filter((r) => r.circuit === c))
    .filter((rows) => rows.length)
    .map((rows) => {
      const first = rows.map((r) => r.first).sort()[0];
      const last = rows.map((r) => r.last).sort().at(-1)!;
      return `${circuitName(rows[0].circuit)}: ${period(first, last)}, ${plural(rows.length, "event")}.`;
    })
    .join(" ");
}

function MatchData() {
  const status = useStatus();
  const s = status.data;
  const source = s?.sample_data ? "Fictional sample data made by this project: no real teams, players or results." : "Match data from GRID.";
  return (
    <Section title="The matches behind the numbers" text={s && s.counts.series > 0 ? `${source} ${circuitPeriods(s.coverage)}` : "Which matches the numbers come from, and what was left out."}>
      <QueryView
        query={status}
        loading={<LoadingBlock rows={8} />}
        isEmpty={(d) => d.counts.series === 0}
        empty={<EmptyState title="No match data yet">The database is empty. The README explains how to load the match data or the fictional sample.</EmptyState>}
      >
        {(d) => (
          <div className="flex flex-col gap-4">
            <Totals s={d} />
            <FlagTest />
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-5">
              <Events rows={d.coverage} />
              <LeftOut s={d} />
            </div>
          </div>
        )}
      </QueryView>
    </Section>
  );
}

/** The same totals as on the start page without filters, and what the invalid games would add. */
function Totals({ s }: { s: S["StatusOut"] }) {
  const overview = useApi<S["OverviewOut"]>("/overview");
  const load = s.ingest_runs.find((r) => r.status === "ok" || r.status === "partial");
  const extra = (n: number, what: string) => (n > 0 ? `${num(n)} more ${what}` : "none left out");
  return (
    <QueryView query={overview} loading={<LoadingBlock rows={3} />}>
      {({ kpis: k }) => (
        <StatGrid>
          <StatTile accent label="Series" value={num(k.series)} sub={extra(s.counts.series - k.series, "without a valid map")} />
          <StatTile label="Maps" value={num(k.games)} sub={extra(s.counts.game - k.games, "marked invalid")} />
          <StatTile label="Rounds" value={num(k.rounds)} sub={extra(s.counts.round - k.rounds, "in invalid maps")} />
          <StatTile label="Kills" value={num(k.kills)} sub={extra(s.counts.kill - k.kills, "in invalid maps")} />
          <StatTile label="Teams" value={num(k.teams)} sub={plural(k.players, "player")} />
          <StatTile
            label="Data loaded"
            value={<span className="text-lg">{load ? date(load.finished_at ?? load.started_at) : DASH}</span>}
            sub={load && `${num(load.series_ok)} series, ${load.series_failed ? `${num(load.series_failed)} failed` : "none failed"}`}
          />
        </StatGrid>
      )}
    </QueryView>
  );
}

function Events({ rows }: { rows: Coverage[] }) {
  const valid = (r: Coverage) => r.games - (r.invalid_games ?? 0);
  return (
    <Panel className="xl:col-span-3" title="Events in the data" description="Maps per event, and how often player positions were recorded.">
      <DataTable
        dense
        maxHeight={400}
        caption="Events in the data"
        rows={rows}
        rowKey={(r) => r.event}
        defaultSort="last"
        columns={[
          { key: "event", header: "Event", className: "max-w-44 whitespace-normal sm:max-w-none", cell: (r) => <span className="font-medium">{r.event}</span>, sort: (r) => r.event },
          { key: "series", header: "Series", align: "right", cell: (r) => num(r.series), sort: (r) => r.series },
          { key: "valid", header: "Valid maps", align: "right", cell: (r) => num(valid(r)), sort: valid },
          { key: "invalid", header: "Invalid maps", align: "right", cell: (r) => num(r.invalid_games ?? 0), sort: (r) => r.invalid_games ?? 0 },
          { key: "last", header: "Dates", align: "right", cell: (r) => period(r.first, r.last), sort: (r) => r.last },
          {
            key: "positions",
            header: "Positions",
            align: "right",
            info: "About how often the position of each player was recorded. A number behind it counts the series with the lower rate. Movement between two records is estimated, so positions are less exact at one per second.",
            cell: (r) => <Pill>{!r.has_supplement ? "none" : !r.low_rate_series ? "5 per second" : r.low_rate_series < r.series ? `1 per second in ${num(r.low_rate_series)}` : "1 per second"}</Pill>,
            sort: (r) => (r.has_supplement ? 5 - (4 * r.low_rate_series) / r.series : 0),
          },
        ]}
      />
    </Panel>
  );
}

function LeftOut({ s }: { s: S["StatusOut"] }) {
  const invalid = s.coverage.reduce((sum, r) => sum + (r.invalid_games ?? 0), 0);
  const coarse = s.coverage.reduce((sum, r) => sum + r.low_rate_series, 0);
  const items: { icon: LucideIcon; title: string; body: string }[] = [
    {
      icon: Ban,
      title: `${plural(invalid, "map")} marked invalid${s.sample_data ? "" : " by GRID"}`,
      body: "Incomplete or unreliable games. They count only when “Invalid games” is switched on in the filters.",
    },
    {
      icon: RotateCcw,
      title: "Restarted games and rounds without a winner",
      body: "After a technical stop, a game or a round is usually played again. Only the version that counted is used.",
    },
    {
      icon: TimerOff,
      title: "What happens after a round is won",
      body: "Players keep shooting and planting for a few seconds. First kills, plants and abilities count only until the round is decided.",
    },
    ...(coarse
      ? [
          {
            icon: LocateFixed,
            title: `Exact positions in ${plural(coarse, "series", "series")}`,
            body: "Player positions were recorded about once per second there, and about five times per second in all other series.",
          },
        ]
      : []),
    {
      icon: MicOff,
      title: "Not in the data at all",
      body: "Voice communication, map picks and bans, crosshair data, and where thrown abilities land.",
    },
  ];
  return (
    <Panel className="xl:col-span-2" title="What was left out, and why">
      <ul className="flex flex-col gap-3">
        {items.map((it) => (
          <li key={it.title} className="flex gap-2.5 text-xs">
            <it.icon className="mt-px size-3.5 shrink-0 text-primary" aria-hidden />
            <div>
              <div className="font-medium">{it.title}</div>
              <p className="mt-0.5 text-pretty text-muted-foreground">{it.body}</p>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/* ───────────── how often the flags hold ───────────── */

/** The five results in words. A part without any case says so instead of showing "0 of 0". */
function testResults({ teams, players }: S["ReliabilityOut"]): { label: string; value: string; text: string }[] {
  const check = teams.interval_check;
  const { flagged, not_flagged: rest } = teams.backtest;
  const nothing = "There was nothing to test.";
  const held = (f: S["FlagSummary"], words: string) => (f.n ? `${num(f.same_direction)} of ${num(f.n)} ${words}` : nothing);
  return [
    {
      label: "False alarms",
      value: pct(check.adjusted, 1),
      text: check.checks
        ? `Two random halves of the same team's maps were called different this often, in ${num(check.checks)} tests. The target is ${pct(check.target)}. Without the correction for rounds on the same map it would be ${pct(check.plain, 1)}.`
        : nothing,
    },
    {
      label: "Team flags that held",
      value: pct(flagged.rate),
      text: held(flagged, "flags from the first half of a team's maps pointed the same way in the second half."),
    },
    {
      label: "The same without a flag",
      value: pct(rest.rate),
      text: held(rest, "numbers that were not flagged pointed the same way later. A coin toss would give 50%."),
    },
    {
      label: "Gap to the average later",
      value: flagged.n ? `${points(flagged.gap_after)} points` : DASH,
      text: flagged.n ? `Flagged numbers were ${points(flagged.gap_before)} percentage points away from the average at first. Plan with the smaller of the two gaps.` : nothing,
    },
    {
      label: "Player tendencies that held",
      value: pct(players.backtest.flagged.rate),
      text: held(players.backtest.flagged, `flagged tendencies pointed the same way later, against ${pct(players.backtest.not_flagged.rate)} without a flag.`),
    },
  ];
}

/** The app's own rules, tested on its own matches. The first answer takes the server a few seconds. */
function FlagTest() {
  const q = useApi<S["ReliabilityOut"]>("/reliability", undefined, { staleTime: 60 * 60_000 });
  const minMaps = q.data?.teams.backtest.min_maps ?? 20;
  return (
    <Panel
      title="How far can you trust the flags?"
      description="The app calls something a strength, a weakness or a tendency only when it is clearly different from average. This is how well that worked on the matches in this app."
      info={`False alarms: the maps of each team are split at random into two halves. Both halves are the same team, so every difference that the rule calls clear is a false alarm. Flags that held: the flags are set on the first half of a team's maps, in playing order, and compared with the second half. Only teams and players with at least ${minMaps} maps are tested. The averages include the later maps as well, so this checks the method. It is not a forecast for a match.`}
    >
      <QueryView
        query={q}
        loading={
          <div>
            <p className="mb-3 text-xs text-muted-foreground">Testing the rules on all matches. The first time this takes a few seconds.</p>
            <LoadingBlock rows={3} />
          </div>
        }
        isEmpty={(r) => r.teams.interval_check.checks === 0 && r.teams.backtest.flagged.n === 0}
        empty={<EmptyState title="Not enough matches for this test">It needs teams with at least {minMaps} maps.</EmptyState>}
      >
        {(r) => (
          <dl className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {testResults(r).map((x) => (
              <div key={x.label} className="border-l-2 border-primary/40 pl-3">
                <dt className="text-xs text-muted-foreground">{x.label}</dt>
                <dd>
                  <div className="mt-0.5 text-2xl font-semibold tracking-tight">{x.value}</div>
                  <p className="mt-1 text-xs text-pretty text-muted-foreground">{x.text}</p>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </QueryView>
    </Panel>
  );
}

/* ───────────── settings ───────────── */

const code = "rounded bg-muted px-1 py-px text-[11px]";

function Settings() {
  return (
    <Section title="Assistant and data rules" text="Who writes the reports, and how the match data is handled.">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
        <AssistantSettings />
        <DataRules />
      </div>
    </Section>
  );
}

function AssistantSettings() {
  const st = useAssistantStatus();
  return (
    <Panel title="AI assistant">
      <QueryView query={st} loading={<LoadingBlock rows={4} />}>
        {(a) => {
          const claude = a.mode === "claude";
          return (
            <div className="flex flex-col gap-3 text-xs">
              <dl className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5">
                <dt className="text-muted-foreground">Reports written by</dt>
                <dd>{claude ? "Claude" : OFFLINE_RULES}</dd>
                <dt className="text-muted-foreground">Connection</dt>
                <dd>{a.credential_source === "api_key" ? "Anthropic API key" : a.credential_source === "profile" ? "Anthropic login (ant auth login)" : "Claude is not connected"}</dd>
                <dt className="text-muted-foreground">Claude model</dt>
                <dd>
                  <code className={code}>{a.model}</code>, effort {a.effort}
                </dd>
                <dt className="text-muted-foreground">If Claude declines</dt>
                <dd>{a.refusal_fallbacks ? "Another Claude model may answer. The report then names that model." : "The run ends with a message."}</dd>
              </dl>
              <p className="rounded-lg bg-muted/40 px-3 py-2 text-pretty text-muted-foreground ring-1 ring-border">
                {!claude && (
                  <>
                    To connect Claude, run <code className={code}>ant auth login</code> or set <code className={code}>ANTHROPIC_API_KEY</code>.{" "}
                  </>
                )}
                Model and effort are set with <code className={code}>ASSISTANT_MODEL</code> and <code className={code}>ASSISTANT_EFFORT</code> in <code className={code}>.env</code>. Restart the API after a change.
              </p>
            </div>
          );
        }}
      </QueryView>
    </Panel>
  );
}

const RULES: { icon: LucideIcon; body: string }[] = [
  {
    icon: Scale,
    body: "The GRID data is licensed for this hackathon only. It stays in its own folder outside the project. The database and the saved reports stay on this computer.",
  },
  {
    icon: FileText,
    body: "Reports contain figures from that data. Keep them inside the team and do not publish them.",
  },
  {
    icon: Bot,
    body: "Claude gets only statistics (rates, counts, names) and your question, and only when you start a run. Raw match files are never sent. Anthropic does not train on API inputs by default. Check your organization's data retention settings in the Claude Console.",
  },
];

function DataRules() {
  const sample = useStatus().data?.sample_data;
  return (
    <Panel title="Rules for the match data">
      {sample && <p className="mb-2.5 text-xs">This database holds fictional sample data. The rules apply when real GRID data is loaded.</p>}
      <ul className="flex flex-col gap-2.5 text-xs text-muted-foreground">
        {RULES.map((r) => (
          <li key={r.body} className="flex gap-2.5">
            <r.icon className="mt-px size-3.5 shrink-0 text-primary" aria-hidden />
            <span className="text-pretty">{r.body}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
