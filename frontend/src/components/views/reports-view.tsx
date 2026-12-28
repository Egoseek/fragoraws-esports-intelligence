"use client";

import type { ReactNode } from "react";
import { ScopedLink } from "@/components/domain/links";
import { ReportList, useReports } from "@/components/domain/report-list";
import { CircuitBadge, Pill } from "@/components/kit/badges";
import { BarList, type BarRow } from "@/components/kit/bar-list";
import { TitleBoard } from "@/components/kit/board";
import { DataTable } from "@/components/kit/data-table";
import { Rate } from "@/components/kit/figure";
import { Panel } from "@/components/kit/panel";
import { Section, Sections } from "@/components/kit/sections";
import { StatGrid, StatTile } from "@/components/kit/stat-tile";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { SeasonChoices } from "@/components/season/switch";
import { Desk, PageBody } from "@/components/shell/desk";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { useAssistantStatus } from "@/lib/assistant";
import { PUBLIC_DEMO } from "@/lib/demo";
import { DASH, date, localDate, num, pct, plural, points, shortDate } from "@/lib/format";
import { usePageTitle } from "@/lib/page-title";
import { INK } from "@/lib/palette";
import { useApi, useStatus } from "@/lib/queries";
import { writerOf } from "@/lib/report";
import { useScope } from "@/lib/scope";
import { circuitName } from "@/lib/teams";
import { SavedReportView } from "./saved-report-view";

export function ReportsView() {
  const { searchParams, setParams } = useScope();
  const id = searchParams.get("id");
  if (id) return <SavedReportView key={id} id={id} onDeleted={() => setParams({ id: null })} />;
  return <Workspace />;
}

function Workspace() {
  usePageTitle("Reports & Settings");
  return (
    <Sections>
      <TitleBoard title="Reports & Settings">
        <p>{PUBLIC_DEMO ? "Example reports" : "Your saved scouting reports"}, which matches the numbers come from, how the app&apos;s own rules were tested, and how the Scouting Desk is set up.</p>
        <div>
          <Button asChild>
            <ScopedLink href="/assistant">New report</ScopedLink>
          </Button>
        </div>
      </TitleBoard>
      <Desk />
      <PageBody>
        <div>
          <SavedReports />
          <MatchData />
          <FlagTest />
          <SeasonStyle />
          <Settings />
        </div>
      </PageBody>
    </Sections>
  );
}

/* ───────────── saved reports ───────────── */

function SavedReports() {
  const reports = useReports();
  return (
    <Section
      id="reports"
      title="Saved reports"
      aside={<p>{PUBLIC_DEMO ? "Examples, written by the fixed rules from the invented matches. In this public demo, reports cannot be saved or deleted." : "Reports you saved on the Scouting Desk. They stay on this computer."}</p>}
    >
      <QueryView
        query={reports}
        isEmpty={(d) => d.length === 0}
        empty={
          <EmptyState title="No saved reports yet">
            Make a report on the{" "}
            <ScopedLink href="/assistant" className="quiet-link">
              Scouting Desk
            </ScopedLink>{" "}
            and choose “Save to reports”.
          </EmptyState>
        }
      >
        {(rows) => <ReportList rows={rows} limit={10} />}
      </QueryView>
    </Section>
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
    <Section id="matches" label="Match data" title="The matches behind the numbers" aside={<p>{s && s.counts.series > 0 ? `${source} ${circuitPeriods(s.coverage)}` : "Which matches the numbers come from, and what was left out."}</p>}>
      <QueryView
        query={status}
        loading={<LoadingBlock rows={8} />}
        isEmpty={(d) => d.counts.series === 0}
        empty={<EmptyState title="No match data yet">The database is empty. The README explains how to load the match data or the fictional sample.</EmptyState>}
      >
        {(d) => (
          <div className="flex flex-col gap-13">
            <Totals s={d} />
            <Panel title="Events in the data" description="When each event was played, how many maps it has, and how often player positions were recorded.">
              <Events rows={d.coverage} />
            </Panel>
            <Panel title="What was left out, and why">
              <LeftOut s={d} />
            </Panel>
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
        <StatGrid big>
          <StatTile label="Series" value={num(k.series)} sub={extra(s.counts.series - k.series, "without a valid map")} />
          <StatTile label="Maps" value={num(k.games)} sub={extra(s.counts.game - k.games, "marked invalid")} />
          <StatTile label="Rounds" value={num(k.rounds)} sub={extra(s.counts.round - k.rounds, "in invalid maps")} />
          <StatTile label="Kills" value={num(k.kills)} sub={extra(s.counts.kill - k.kills, "in invalid maps")} />
          <StatTile label="Teams" value={num(k.teams)} sub={plural(k.players, "player")} />
          <StatTile label="Data loaded" value={load ? shortDate(localDay(load.finished_at ?? load.started_at)) : DASH} sub={load && `${localDate(load.finished_at ?? load.started_at).slice(-4)}, ${num(load.series_ok)} series, ${load.series_failed ? `${num(load.series_failed)} failed` : "none failed"}`} />
        </StatGrid>
      )}
    </QueryView>
  );
}

/** The day in the time zone of the reader. Match dates are in UTC, but the data was loaded on this computer. */
function localDay(v: string): string {
  const d = new Date(v);
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString();
}

const DAY = 86_400_000;

function Events({ rows }: { rows: Coverage[] }) {
  const valid = (r: Coverage) => r.games - (r.invalid_games ?? 0);
  // All events on one line of time, from the start of the first quarter to the end of the last month.
  const first = new Date(Math.min(...rows.map((r) => Date.parse(r.first))));
  const last = new Date(Math.max(...rows.map((r) => Date.parse(r.last))));
  const from = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() - (first.getUTCMonth() % 3), 1);
  const to = Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 1, 1);
  const at = (t: number) => ((t - from) / (to - from)) * 100;
  const quarters: number[] = [];
  for (let t = from; t < to; t = Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth() + 3, 1)) quarters.push(t);
  return (
    <DataTable
      caption="Events in the data"
      rows={rows}
      rowKey={(r) => r.event}
      defaultSort="last"
      limit={12}
      unit="events"
      columns={[
        {
          key: "event",
          header: "Event",
          className: "min-w-48 whitespace-normal",
          sort: (r) => r.event,
          cell: (r) => (
            <span className="flex items-center gap-2.5">
              <CircuitBadge circuit={r.circuit} />
              <span className="leading-tight font-semibold text-pretty">{r.event}</span>
            </span>
          ),
        },
        {
          key: "season",
          header: (
            <span className="relative block h-5 w-full min-w-64" aria-hidden>
              {quarters.map((t) => (
                <span key={t} className="absolute bottom-0 border-l border-line pl-1.5" style={{ left: `${at(t).toFixed(2)}%` }}>
                  {new Date(t).getUTCMonth() === 0 ? new Date(t).getUTCFullYear() : new Date(t).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}
                </span>
              ))}
            </span>
          ),
          className: "w-[34%] phone:hidden",
          headerClassName: "phone:hidden [&>span]:block",
          cell: (r) => (
            <span className="relative block h-3 bg-card" aria-hidden>
              <i className="absolute inset-y-0 min-w-1 bg-mid" style={{ left: `${at(Date.parse(r.first)).toFixed(2)}%`, width: `${Math.max(0, at(Date.parse(r.last) + DAY / 4) - at(Date.parse(r.first))).toFixed(2)}%` }} />
            </span>
          ),
        },
        { key: "last", header: "Dates", align: "right", sort: (r) => r.last, cell: (r) => period(r.first, r.last) },
        { key: "series", header: "Series", align: "right", sort: (r) => r.series, cell: (r) => num(r.series) },
        { key: "valid", header: "Valid maps", align: "right", sort: valid, cell: (r) => <span className="type-figure text-[1.375rem]">{num(valid(r))}</span> },
        { key: "invalid", header: "Invalid maps", align: "right", sort: (r) => r.invalid_games ?? 0, cell: (r) => (r.invalid_games ? num(r.invalid_games) : <span className="text-faint">0</span>) },
        {
          key: "positions",
          header: "Positions",
          align: "right",
          info: "About how often the position of each player was recorded. A number behind it counts the series with the lower rate. Movement between two records is estimated, so positions are less exact at one per second.",
          sort: (r) => (r.has_supplement ? 5 - (4 * r.low_rate_series) / r.series : 0),
          cell: (r) => <Pill>{!r.has_supplement ? "none" : !r.low_rate_series ? "5 per second" : r.low_rate_series < r.series ? `1 per second in ${num(r.low_rate_series)}` : "1 per second"}</Pill>,
        },
      ]}
    />
  );
}

function LeftOut({ s }: { s: S["StatusOut"] }) {
  const invalid = s.coverage.reduce((sum, r) => sum + (r.invalid_games ?? 0), 0);
  const coarse = s.coverage.reduce((sum, r) => sum + r.low_rate_series, 0);
  const items: { title: string; body: string }[] = [
    {
      title: `${plural(invalid, "map")} marked invalid${s.sample_data ? "" : " by GRID"}`,
      body: "Incomplete or unreliable games. They count only when the filter “With invalid games” is chosen.",
    },
    {
      title: "Restarted games and rounds without a winner",
      body: "After a technical stop, a game or a round is usually played again. Only the version that counted is used.",
    },
    {
      title: "What happens after a round is won",
      body: "Players keep shooting and planting for a few seconds. First kills, plants and abilities count only until the round is decided.",
    },
    ...(coarse
      ? [
          {
            title: `Exact positions in ${plural(coarse, "series", "series")}`,
            body: "Player positions were recorded about once per second there, and about five times per second in all other series.",
          },
        ]
      : []),
    {
      title: "Not in the data at all",
      body: "Voice communication, map picks and bans, crosshair data, and where thrown abilities land.",
    },
  ];
  return (
    <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14.5rem),1fr))] gap-x-(--g) gap-y-6">
      {items.map((it) => (
        <li key={it.title}>
          <h4 className="leading-snug font-semibold">{it.title}</h4>
          <p className="mt-1 text-sm text-pretty text-muted-foreground">{it.body}</p>
        </li>
      ))}
    </ul>
  );
}

/* ───────────── how often the flags hold ───────────── */

const FLAGGED = "#aab0ba";

/** Of the numbers of one kind, how many pointed the same way in the later half. */
const heldRow = (key: string, label: string, f: S["FlagSummary"], flagged: boolean): BarRow => ({
  key,
  label,
  value: f.rate,
  display: <Rate value={f.rate} digits={0} />,
  sub: f.n ? `${num(f.same_direction)} of ${num(f.n)}` : "nothing to test",
  color: flagged ? FLAGGED : INK.bar,
});

/** The app's own rules, tested on its own matches. The first answer takes the server a few seconds. */
function FlagTest() {
  const q = useApi<S["ReliabilityOut"]>("/reliability", undefined, { staleTime: 60 * 60_000 });
  const minMaps = q.data?.teams.backtest.min_maps ?? 20;
  return (
    <Section
      id="flags"
      label="Test of the flags"
      title="How far can you trust the flags?"
      aside={<p>The app calls something a strength, a weakness or a tendency only when it is clearly different from average. This is how well that worked on the matches in this app.</p>}
    >
      <QueryView
        query={q}
        loading={
          <div>
            <p className="mb-3 text-sm text-muted-foreground">Testing the rules on all matches. The first time this takes a few seconds.</p>
            <LoadingBlock rows={6} />
          </div>
        }
        isEmpty={(r) => r.teams.interval_check.checks === 0 && r.teams.backtest.flagged.n === 0}
        empty={<EmptyState title="Not enough matches for this test">It needs teams with at least {minMaps} maps.</EmptyState>}
      >
        {(r) => <FlagResults r={r} />}
      </QueryView>
    </Section>
  );
}

function FlagResults({ r }: { r: S["ReliabilityOut"] }) {
  const teams = r.teams.backtest;
  const players = r.players.backtest;
  const gap = teams.flagged;
  const alarm = (key: string, label: string, check: S["IntervalCheck"], rate: number | null, lit: boolean): BarRow => ({
    key,
    label,
    value: rate,
    display: <Rate value={rate} />,
    sub: check.checks ? `of ${num(check.checks)} tests` : "nothing to test",
    color: lit ? FLAGGED : INK.bar,
  });
  return (
    <div className="halves items-start gap-y-10">
      <Panel title="Did it stay that way?" description="Set in the first half of the maps, compared with the second half. This share still pointed the same way.">
        <BarList
          wide
          max={1}
          reference={0.5}
          referenceLabel="A coin toss would give 50%."
          rows={[
            heldRow("teams", "Team flags", teams.flagged, true),
            heldRow("teams-rest", "Team numbers without a flag", teams.not_flagged, false),
            heldRow("players", "Player tendencies", players.flagged, true),
            heldRow("players-rest", "Player numbers without a flag", players.not_flagged, false),
          ]}
        />
      </Panel>
      <Panel title="How often is it a false alarm?" description="Two random halves of the same maps were called different this often. They should be the same.">
        <BarList
          wide
          max={0.5}
          reference={r.teams.interval_check.target}
          referenceLabel={`The target is ${pct(r.teams.interval_check.target)}. Bars run from 0 to 50%.`}
          rows={[
            alarm("teams", "Teams, as in this app", r.teams.interval_check, r.teams.interval_check.adjusted, true),
            alarm("teams-plain", "Teams, without the correction", r.teams.interval_check, r.teams.interval_check.plain, false),
            alarm("players", "Players, as in this app", r.players.interval_check, r.players.interval_check.adjusted, true),
            alarm("players-plain", "Players, without the correction", r.players.interval_check, r.players.interval_check.plain, false),
          ]}
        />
        <p className="mt-2 text-xs text-pretty text-muted-foreground">Rounds on the same map are alike, so they count for less than separate rounds. This is the correction.</p>
      </Panel>
      <Panel title="How much of the gap is left?" description="How far flagged team numbers were from the average, in percentage points. Plan with the smaller of the two gaps.">
        {gap.n ? (
          <BarList
            wide
            max={0.15}
            rows={[
              { key: "before", label: "When the flag was set", value: gap.gap_before, display: points(gap.gap_before), sub: "first half of the maps", color: INK.bar },
              { key: "after", label: "Later", value: gap.gap_after, display: points(gap.gap_after), sub: "second half of the maps", color: FLAGGED },
            ]}
          />
        ) : (
          <p className="text-sm text-muted-foreground">There was nothing to test.</p>
        )}
      </Panel>
      <Panel title="How this was tested">
        <div className="flex max-w-172 flex-col gap-2.5 text-sm text-pretty text-muted-foreground">
          <p>
            <b className="text-foreground">Flags that stayed:</b> the flags are set on the first half of a team&apos;s maps, in playing order, and compared with the second half.
          </p>
          <p>
            <b className="text-foreground">False alarms:</b> the maps of each team are split at random into two halves. Both halves are the same team, so every difference that the rule calls clear is a false alarm.
          </p>
          <p>Only teams and players with at least {teams.min_maps} maps are tested. The averages include the later maps as well, so this checks the method. It is not a forecast for a match.</p>
        </div>
      </Panel>
    </div>
  );
}

/* ───────────── settings ───────────── */

/** The look of the app for the cold months. It is kept in this browser. */
function SeasonStyle() {
  return (
    <Section id="season" label="Season style" title="Season style" aside={<p>Winter, Christmas and New Year in one look. Turn it on and off at any time, here or with the snowflake in the menu bar. The numbers and the colors of the teams stay the same. This browser remembers your choice.</p>}>
      <SeasonChoices look="cards" />
    </Section>
  );
}

function Settings() {
  return (
    <Section id="settings" label="Settings" title="AI and data rules" aside={<p>Who writes the reports, and how the match data is handled.</p>}>
      <div className="halves items-start gap-y-10">
        <AssistantSettings />
        <DataRules />
      </div>
    </Section>
  );
}

const code = "bg-muted px-1.5 py-0.5 text-[0.9em] text-foreground";

function AssistantSettings() {
  const st = useAssistantStatus();
  return (
    <Panel title="AI connection">
      <QueryView query={st} loading={<LoadingBlock rows={4} />}>
        {(a) => {
          const ai = a.mode === "claude";
          const rows: [string, ReactNode][] = [
            ["Reports written by", a.needs_code ? `${writerOf("template")}, or ${writerOf("ai")}` : writerOf(ai ? "ai" : "template")],
            ["Connection", a.needs_code ? "Opens with an access code" : a.credential_source === "api_key" ? "API key" : a.credential_source === "profile" ? "Signed in on this computer" : "No AI is connected"],
          ];
          if (!PUBLIC_DEMO) rows.push(["AI effort", a.effort], ["If the AI declines", a.refusal_fallbacks ? "Another model of the same service may answer." : "The run ends with a message."]);
          return (
            <>
              <dl className="border-b border-border text-sm">
                {rows.map(([name, value]) => (
                  <div key={name} className="grid min-h-11 grid-cols-[10rem_minmax(0,1fr)] items-center gap-x-4 border-t border-border py-2 first:border-t-0">
                    <dt className="text-muted-foreground">{name}</dt>
                    <dd className="font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-sm leading-relaxed text-pretty text-muted-foreground">
                {a.needs_code ? (
                  "Every AI report costs money, so the AI of this demo needs an access code, and the number of its reports is limited. Judges find the code in the testing instructions."
                ) : PUBLIC_DEMO ? (
                  "This public demo is not connected to the AI service, because every AI report costs money. The README explains how to run the app with it."
                ) : (
                  <>
                    {!ai && "The README explains how to connect an AI. "}
                    Model and effort are set with <code className={code}>ASSISTANT_MODEL</code> and <code className={code}>ASSISTANT_EFFORT</code> in <code className={code}>.env</code>. Restart the API after a change.
                  </>
                )}
              </p>
            </>
          );
        }}
      </QueryView>
    </Panel>
  );
}

const RULES: { title: string; body: string }[] = [
  {
    title: "The match data stays here",
    body: "The GRID data is licensed for this hackathon only. It stays in its own folder outside the project. The database and the saved reports stay on the computer that runs the app.",
  },
  {
    title: "Reports are for the team",
    body: "Reports contain figures from that data. Keep them inside the team and do not publish them.",
  },
  {
    title: "What the AI gets",
    body: "The AI is an outside service. The README names it. It gets only statistics (rates, counts, names) and your question, and only when you start a run. Raw match files are never sent. If the service has a switch against training on your inputs or keeping them, the data license requires you to use it.",
  },
];

function DataRules() {
  const sample = useStatus().data?.sample_data;
  return (
    <Panel title="Rules for the match data">
      {sample && <p className="mb-3 text-sm">This database holds fictional sample data. The rules apply when real GRID data is loaded.</p>}
      <ul>
        {RULES.map((r) => (
          <li key={r.title} className="border-t border-border py-3 text-sm first:border-t-0 first:pt-1">
            <h4 className="font-semibold">{r.title}</h4>
            <p className="mt-0.5 text-pretty text-muted-foreground">{r.body}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
