"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RunProvider, useRunView } from "@/components/analysis/clock";
import { Emblem } from "@/components/analysis/emblem";
import { FieldCanvas, usePlace } from "@/components/analysis/field-canvas";
import { Progress } from "@/components/analysis/progress";
import { Checklist, Findings } from "@/components/analysis/side-lists";
import { Stage, StageHead } from "@/components/analysis/stage";
import { ScopedLink } from "@/components/domain/links";
import { EmptyState, ErrorState } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { useCalm } from "@/lib/calm";
import { STAGES, type Analysis } from "@/lib/analysis/data";
import { createRun } from "@/lib/analysis/run";
import { land, opening } from "@/lib/flight";
import { plural } from "@/lib/format";
import { loop, REST } from "@/lib/loop";
import { useMatchup } from "@/lib/matchup";
import { usePageTitle } from "@/lib/page-title";
import { useApi } from "@/lib/queries";
import { describeScope, useScope } from "@/lib/scope";
import { circuitName } from "@/lib/teams";

/** The numbers of both teams for one analysis. Every query has its own part of the screen to wait for, so they are loaded side by side. */
function useAnalysis(us: string | undefined, them: string | undefined, ready: boolean) {
  const { params } = useScope();
  const both = { ...params, us, them };
  const prep = useApi<S["PrepOut"]>(ready ? "/prep" : null, both);
  const ours = useApi<S["RoundLog"]>(ready ? `/teams/${encodeURIComponent(us!)}/log` : null, params);
  const theirs = useApi<S["RoundLog"]>(ready ? `/teams/${encodeURIComponent(them!)}/log` : null, params);
  const simulation = useApi<S["SimulationOut"]>(ready ? "/simulation" : null, both);
  const check = useApi<S["SimulationCheck"]>(ready ? "/simulation/check" : null, undefined, { staleTime: Infinity });

  // While the teams change, the hooks still hand out the numbers of the old ones.
  const [p, o, t, s] = [prep, ours, theirs, simulation].map((q) => (q.isPlaceholderData || !ready ? undefined : q.data)) as [S["PrepOut"]?, S["RoundLog"]?, S["RoundLog"]?, S["SimulationOut"]?];
  const a = useMemo<Analysis | undefined>(() => (p && o && t ? { prep: p, logs: [o, t], simulation: s, check: check.data } : undefined), [p, o, t, s, check.data]);
  const failed = [prep, ours, theirs, simulation].find((q) => q.error && !q.data);
  return { a, failed };
}

export function AnalysisView() {
  const { scope, searchParams } = useScope();
  // A click on a link starts the analysis from the beginning. "Back" shows it as it was.
  const { bfcacheId } = useRouter();
  const match = useMatchup();
  const calm = useCalm();
  const { us, them, teams, ready, waiting } = match;
  const { a, failed } = useAnalysis(us, them, ready);
  const [ours, theirs] = [us, them].map((id) => teams.find((t) => t.id === id));
  usePageTitle(ours && theirs ? `AI match analysis: ${ours.name} vs ${theirs.name}` : null);
  const empty = a ? [a.prep.us, a.prep.them].filter((t) => !t.maps) : [];

  return (
    <section className="analysis">
      <header className="analysis-top">
        <h1 className="flex min-w-0 items-center gap-2.5 text-sm font-bold [font-stretch:118%]">
          <i className="analysis-mark" aria-hidden />
          <span className="truncate">
            AI match analysis
            <span className="sr-only print:not-sr-only">{ours && theirs ? `: ${ours.name} against ${theirs.name}` : ""}</span>
          </span>
        </h1>
        <p className="ml-auto truncate text-sm text-faint phone:hidden">Data: {describeScope(scope)}</p>
        <Button asChild variant="ghost" size="sm" className="phone:ml-auto">
          <ScopedLink href={us && them ? `/prep?us=${encodeURIComponent(us)}&them=${encodeURIComponent(them)}` : "/prep"}>
            <X /> Close
          </ScopedLink>
        </Button>
      </header>
      <Screen key={`${bfcacheId} ${us} ${them} ${searchParams} ${calm}`} calm={calm} match={match} a={empty.length ? undefined : a} names={[ours?.name, theirs?.name]} circuits={[ours?.circuit, theirs?.circuit]}>
        {failed ? (
          <ErrorState error={failed.error!} onRetry={() => void failed.refetch()} />
        ) : empty.length ? (
          <EmptyState title={`No maps for ${empty.map((t) => t.name).join(" and ")}`}>The current filters leave nothing to analyze. Close this page and widen the filters, or pick another team.</EmptyState>
        ) : ready || waiting ? null : (
          <EmptyState title={us && us === them ? "Pick two different teams" : "Pick both teams"}>Use the names under the two emblems.</EmptyState>
        )}
      </Screen>
    </section>
  );
}

const LAST = STAGES.length - 1;
const SIMULATION = STAGES.findIndex((s) => s.key === "simulation");

/** One analysis of two teams, from the first round to the result. */
function Screen({ calm, match, a, names, circuits, children }: { calm: boolean; match: ReturnType<typeof useMatchup>; a: Analysis | undefined; names: (string | undefined)[]; circuits: (string | null | undefined)[]; children: ReactNode }) {
  const [run] = useState(() => createRun(calm));
  const view = useRunView(run);
  const frame = useRef<HTMLDivElement>(null);
  const { place, rem } = usePlace(frame);

  // The clock waits until the page stands, and until the numbers of a stage are there.
  const isReady = useEffectEvent(() => !!a && !!place && (view.stage < SIMULATION || !!a.simulation) && !opening());
  useEffect(() => {
    let last = performance.now();
    return loop(
      (now) => {
        run.tick(now - last, isReady());
        last = now;
      },
      () => (run.get().state === "hold" ? REST : 0),
    );
  }, [run]);
  useEffect(() => {
    if (a?.simulation && !a.simulation.available) run.shorten(SIMULATION, 2600);
  }, [run, a?.simulation]);

  // The names fly here from the page before, and the halves of its board become the two emblems.
  useLayoutEffect(() => {
    if (frame.current) land(frame.current.querySelectorAll<HTMLElement>(".half-name-small"));
  }, []);

  const chart = a && place ? { a, w: place.chart.w, h: place.chart.h, rem } : undefined;
  const note = (side: 0 | 1) => [circuits[side] && circuitName(circuits[side]), a && plural(a.logs[side].maps.length, "map")].filter(Boolean).join(", ");
  return (
    <RunProvider value={run}>
      <div className="analysis-field" ref={frame} data-state={view.state} data-still={view.still || undefined} data-stage={STAGES[view.stage].key}>
        <div className="analysis-band">
          <Emblem side="us" id={match.us} name={names[0]} waiting={match.waiting} note={note(0)} exclude={match.them} onPick={match.pickUs} />
          <div data-part="core" />
          <Emblem side="them" id={match.them} name={names[1]} waiting={match.waiting} note={note(1)} exclude={match.us} onPick={match.pickThem} />
        </div>
        <Checklist a={a} run={run} view={view} lengthOf={run.lengthOf} />
        <div className="analysis-stage">
          <StageHead view={view} chart={children ? undefined : chart} stuck={!!children} />
          <div className="stage-chart" data-part="chart">
            {children ?? (chart && <Stage {...chart} view={view} />)}
          </div>
        </div>
        <Findings a={a} finished={view.finished} />
        <div className="analysis-lights" data-part="light">
          <FieldCanvas a={a} run={run} place={place} rem={rem} lengthOf={run.lengthOf} />
        </div>
      </div>
      <Progress run={run} view={view} started={!!chart} />
      <p className="sr-only" role="status">
        {!a ? "" : view.finished > LAST ? "The analysis is finished." : `Stage ${view.stage + 1} of ${STAGES.length}: ${STAGES[view.stage].title}`}
      </p>
    </RunProvider>
  );
}
