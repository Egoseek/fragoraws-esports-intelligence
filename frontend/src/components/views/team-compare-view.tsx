"use client";

import { ArrowLeftRight, Bot } from "lucide-react";
import { LegendItem } from "@/components/charts/chart-frame";
import { MapLink, ScopedLink, TeamLink } from "@/components/domain/links";
import { MatchRow } from "@/components/domain/match-row";
import { TeamPicker } from "@/components/domain/team-picker";
import { SampleSize } from "@/components/kit/badges";
import { Panel } from "@/components/kit/panel";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { num, pct, signedPct } from "@/lib/format";
import { ROUND_METRICS, STRENGTH_METHOD } from "@/lib/metrics";
import { SERIES } from "@/lib/palette";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { cn } from "@/lib/utils";

const CA = SERIES[0];
const CB = SERIES[1];

export function TeamCompareView() {
  const { params, searchParams, setParams } = useScope();
  const a = searchParams.get("a") ?? undefined;
  const b = searchParams.get("b") ?? undefined;
  const q = useApi<S["TeamCompareOut"]>(a && b ? "/teams/compare" : null, { ...params, a, b });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-3 ring-1 ring-border">
        <span className="inline-block size-2.5 rounded-[3px]" style={{ background: CA }} aria-hidden />
        <TeamPicker value={a} onChange={(v) => setParams({ a: v })} exclude={b} placeholder="First team" />
        <Button variant="ghost" size="icon-sm" aria-label="Swap teams" onClick={() => setParams({ a: b ?? null, b: a ?? null })} disabled={!a || !b}>
          <ArrowLeftRight />
        </Button>
        <span className="inline-block size-2.5 rounded-[3px]" style={{ background: CB }} aria-hidden />
        <TeamPicker value={b} onChange={(v) => setParams({ b: v })} exclude={a} placeholder="Second team" />
        {a && b && (
          <Button asChild size="sm" className="ml-auto">
            <ScopedLink href={`/assistant?kind=compare&team=${a}&team_b=${b}`}>
              <Bot /> AI matchup report
            </ScopedLink>
          </Button>
        )}
      </div>
      {!a || !b ? (
        <EmptyState title="Pick two teams">Choose both teams above to compare their round metrics, map pools and head-to-head record.</EmptyState>
      ) : (
        <QueryView query={q} loading={<LoadingBlock rows={10} />}>
          {(d) => <Compare d={d} />}
        </QueryView>
      )}
    </div>
  );
}

function Compare({ d }: { d: S["TeamCompareOut"] }) {
  const [A, B] = d.teams;
  const rows: { label: string; a: number | null; b: number | null; fmt: (v: number | null) => string; higherBetter?: boolean; n?: [number, number] }[] = [
    { label: "Maps played", a: A.summary.maps, b: B.summary.maps, fmt: (v) => num(v) },
    { label: "Map win rate", a: A.summary.map_win_rate, b: B.summary.map_win_rate, fmt: (v) => pct(v), higherBetter: true },
    { label: "Round win rate", a: A.summary.round_win_rate, b: B.summary.round_win_rate, fmt: (v) => pct(v, 1), higherBetter: true },
    { label: "Attack round win", a: A.summary.atk_round_win_rate, b: B.summary.atk_round_win_rate, fmt: (v) => pct(v, 1), higherBetter: true },
    { label: "Defense round win", a: A.summary.def_round_win_rate, b: B.summary.def_round_win_rate, fmt: (v) => pct(v, 1), higherBetter: true },
    { label: "Pistol win rate", a: A.summary.pistol_win_rate, b: B.summary.pistol_win_rate, fmt: (v) => pct(v), higherBetter: true },
    { label: "Opening kill share", a: A.summary.first_kill_rate, b: B.summary.first_kill_rate, fmt: (v) => pct(v, 1), higherBetter: true },
    { label: "K/D", a: A.summary.kd, b: B.summary.kd, fmt: (v) => num(v, 2), higherBetter: true },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 xl:grid-cols-5">
        <Panel className="xl:col-span-2" title="Headline numbers">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-[11px] text-muted-foreground uppercase">
                <th className="pb-2 text-left font-semibold">Metric</th>
                <th className="pb-2 text-right font-semibold">
                  <TeamLink id={A.team_id} name={A.name} />
                </th>
                <th className="pb-2 text-right font-semibold">
                  <TeamLink id={B.team_id} name={B.name} />
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const aBetter = r.higherBetter && r.a !== null && r.b !== null && r.a > r.b;
                const bBetter = r.higherBetter && r.a !== null && r.b !== null && r.b > r.a;
                return (
                  <tr key={r.label} className="border-t border-border/60">
                    <td className="py-2 text-muted-foreground">{r.label}</td>
                    <td className={cn("tabular py-2 text-right", aBetter && "font-semibold text-foreground")}>{r.fmt(r.a)}</td>
                    <td className={cn("tabular py-2 text-right", bBetter && "font-semibold text-foreground")}>{r.fmt(r.b)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 text-[11px] text-muted-foreground">Bold marks the higher value; it is not a significance test. See the metric chart for sample sizes.</p>
        </Panel>

        <Panel
          className="xl:col-span-3"
          title="Round metrics"
          description="Both teams against the league rate for the same scope"
          action={
            <div className="flex gap-3 text-[11px] text-muted-foreground">
              <LegendItem color={CA} label={A.name} />
              <LegendItem color={CB} label={B.name} />
              <LegendItem color="#8d9aa8" label="League" dashed />
            </div>
          }
        >
          <div className="flex flex-col gap-3">
            {ROUND_METRICS.map((rm) => {
              const ma = A.round_metrics[rm.key];
              const mb = B.round_metrics[rm.key];
              const base = d.baseline_metrics[rm.key];
              if (!ma && !mb) return null;
              return (
                <div key={rm.key} className="grid grid-cols-[minmax(0,11rem)_1fr] items-center gap-3" title={rm.def}>
                  <div className="truncate text-xs">{rm.label}</div>
                  <div className="relative flex flex-col gap-1 py-0.5">
                    {[
                      { m: ma, c: CA },
                      { m: mb, c: CB },
                    ].map(({ m, c }, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <div className="relative h-2 flex-1">
                          <div className="absolute top-0 left-0 h-2 rounded-r-[4px]" style={{ width: `${(m?.rate ?? 0) * 100}%`, background: c }} />
                        </div>
                        <span className="tabular w-24 text-right text-[11px]">
                          {pct(m?.rate, 1)} <span className="text-muted-foreground">({m?.n ?? 0})</span>
                        </span>
                      </div>
                    ))}
                    {base?.rate !== null && base?.rate !== undefined && (
                      <div
                        className="pointer-events-none absolute -top-0.5 -bottom-0.5 border-l-[1.5px] border-dashed border-muted-foreground"
                        style={{ left: `calc((100% - 6.5rem) * ${base.rate})` }}
                        aria-hidden
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      <Panel title="Map matrix" description="Where the two map pools overlap" bodyClassName="pt-2">
        <div className="overflow-x-auto rounded-lg ring-1 ring-border">
          <table className="w-full text-[13px]">
            <thead className="bg-panel text-[11px] text-muted-foreground uppercase">
              <tr>
                <th className="px-3 py-2 text-left font-semibold">Map</th>
                {[A, B].map((t, i) => (
                  <th key={t.team_id} colSpan={3} className="border-l border-border px-3 py-2 text-center font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block size-2 rounded-[2px]" style={{ background: i === 0 ? CA : CB }} aria-hidden />
                      {t.name}
                    </span>
                  </th>
                ))}
              </tr>
              <tr>
                <th />
                {[0, 1].map((i) => (
                  <MatrixHead key={i} />
                ))}
              </tr>
            </thead>
            <tbody>
              {d.map_matrix.map((r) => (
                <tr key={r.map} className="border-t border-border/60">
                  <td className="px-3 py-2">
                    <MapLink map={r.map} />
                  </td>
                  <MatrixCells s={r.a} />
                  <MatrixCells s={r.b} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        {[A, B].map((t) => (
          <Panel key={t.team_id} title={`${t.name}: strengths & weaknesses`} info={STRENGTH_METHOD}>
            {t.strengths_weaknesses.length ? (
              <ul className="flex flex-col gap-1.5">
                {t.strengths_weaknesses.map((sw) => (
                  <li key={sw.metric} className="flex items-center gap-2 text-[13px]">
                    <span className={cn("w-20 text-[10.5px] font-bold uppercase", sw.verdict === "strength" ? "text-good" : "text-bad")}>{sw.verdict}</span>
                    <span className="min-w-0 flex-1 truncate">{sw.label}</span>
                    <span className="tabular text-xs text-muted-foreground">
                      {pct(sw.rate, 1)} ({signedPct(sw.delta, 1)})
                    </span>
                    <SampleSize n={sw.n} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">No metric separates from the league at 90% confidence.</p>
            )}
          </Panel>
        ))}
      </div>

      <Panel title="Head-to-head" description={`${d.head_to_head.length} series between these teams in scope`} bodyClassName="p-2">
        {d.head_to_head.length ? (
          d.head_to_head.map((m) => <MatchRow key={m.id} m={m} focusTeam={A.team_id} />)
        ) : (
          <EmptyState title="No meetings in scope">These teams have not played each other within the current filters.</EmptyState>
        )}
      </Panel>
    </div>
  );
}

function MatrixHead() {
  return (
    <>
      <th className="border-l border-border px-3 pb-2 text-right font-medium">Maps</th>
      <th className="px-3 pb-2 text-right font-medium">Win</th>
      <th className="px-3 pb-2 text-right font-medium">Atk / Def</th>
    </>
  );
}

function MatrixCells({ s }: { s: S["TeamStats"] | null }) {
  if (!s)
    return (
      <>
        <td className="border-l border-border px-3 py-2 text-right text-muted-foreground">–</td>
        <td />
        <td />
      </>
    );
  return (
    <>
      <td className="tabular border-l border-border px-3 py-2 text-right">
        {s.maps_won}–{s.maps - s.maps_won}
      </td>
      <td className="tabular px-3 py-2 text-right">{pct(s.map_win_rate)}</td>
      <td className="tabular px-3 py-2 text-right text-muted-foreground">
        {pct(s.atk_round_win_rate)} / {pct(s.def_round_win_rate)}
      </td>
    </>
  );
}
