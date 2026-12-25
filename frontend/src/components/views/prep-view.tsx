"use client";

import { Bot, GitCompareArrows, Printer } from "lucide-react";
import { useMemo } from "react";
import { ScopedLink } from "@/components/domain/links";
import { Lineups, MapBoard, Meetings, Setups, ShortVersion, Sites, Situations, VersusHeader } from "@/components/domain/prep-sections";
import { TeamPicker } from "@/components/domain/team-picker";
import { Segmented } from "@/components/kit/segmented";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { date, mapName, shortDate } from "@/lib/format";
import { usePageTitle } from "@/lib/page-title";
import { useApi, useFilters } from "@/lib/queries";
import { useScope, type Scope } from "@/lib/scope";
import { circuitName, homeTeams } from "@/lib/teams";
import { cn } from "@/lib/utils";

type Opponent = { id: string; name: string; last: string };

/** Teams that `us` met, latest first. */
function opponentsOf(us: string | undefined, matches: S["MatchItem"][]): Opponent[] {
  const found = new Map<string, Opponent>();
  for (const m of matches) {
    const [id, name] = m.team1_id === us ? [m.team2_id, m.team2_name] : [m.team1_id, m.team1_name];
    if (id && name && !found.has(id)) found.set(id, { id, name, last: m.scheduled_start });
  }
  return [...found.values()];
}

/** The current filters in words, because the filter bar is not printed. */
function describe(scope: Scope): string {
  const parts = [scope.circuit === "all" ? null : circuitName(scope.circuit), scope.event ?? null, scope.map ? `${mapName(scope.map)} only` : null];
  if (scope.date_from || scope.date_to) parts.push(`${scope.date_from ? `from ${date(scope.date_from)}` : ""}${scope.date_from && scope.date_to ? " " : ""}${scope.date_to ? `to ${date(scope.date_to)}` : ""}`);
  if (scope.include_invalid) parts.push("including maps that GRID marks invalid");
  const text = parts.filter(Boolean).join(", ");
  return text || "all matches of both teams in the data";
}

export function PrepView() {
  const { scope, params, searchParams, setParams } = useScope();
  const filters = useFilters();
  const teams = useMemo(() => filters.data?.teams ?? [], [filters.data]);
  const homes = useMemo(() => homeTeams(teams), [teams]);
  const chosen = searchParams.get("them") ?? undefined;
  // Without a choice: our team that plays in the opponent's circuit, otherwise our first team.
  const circuit = teams.find((t) => t.id === chosen)?.circuit;
  const others = homes.filter((t) => t.id !== chosen);
  const us = searchParams.get("us") ?? (others.find((t) => t.circuit === circuit) ?? others[0])?.id;

  const played = useApi<S["MatchPage"]>(us ? "/matches" : null, { ...params, team: us, limit: 100 });
  const opponents = useMemo(() => opponentsOf(us, played.isPlaceholderData ? [] : (played.data?.items ?? [])), [us, played.data, played.isPlaceholderData]);
  const them = chosen ?? opponents[0]?.id;
  const ready = !!us && !!them && us !== them;
  const prep = useApi<S["PrepOut"]>(ready ? "/prep" : null, { ...params, us, them });
  const reliability = useApi<S["ReliabilityOut"]>("/reliability", undefined, { staleTime: 60 * 60_000 });
  usePageTitle(ready && prep.data ? `${prep.data.us.name} vs ${prep.data.them.name}` : null);

  const pickUs = (id: string) => {
    // An opponent from the other circuit makes no sense for the new team.
    const same = teams.find((t) => t.id === id)?.circuit === teams.find((t) => t.id === them)?.circuit;
    setParams({ us: id, them: same && them !== id ? (chosen ?? null) : null });
  };

  return (
    <div className="flex flex-col gap-4 print:block">
      <div className="no-print flex flex-col gap-3 rounded-xl bg-card p-3 ring-1 ring-border">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <Field label="Our team">
            {homes.length > 1 && <Segmented label="Our team" value={us ?? ""} onChange={pickUs} options={homes.map((t) => [t.id, t.name])} className="h-8 items-center" />}
            <TeamPicker value={us} onChange={pickUs} exclude={them} label="Our team" placeholder="Our team" className={cn(homes.length > 1 && "w-44")} />
          </Field>
          <Field label="Opponent">
            <TeamPicker value={them} onChange={(id) => setParams({ them: id })} exclude={us} label="Opponent" placeholder="Pick the opponent" />
          </Field>
          {ready && (
            <div className="flex flex-wrap gap-2 sm:ml-auto">
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer /> Print or save as PDF
              </Button>
              <Button asChild variant="outline" size="sm">
                <ScopedLink href={`/teams/compare?a=${us}&b=${them}`}>
                  <GitCompareArrows /> All numbers
                </ScopedLink>
              </Button>
              <Button asChild size="sm">
                <ScopedLink href={`/assistant?kind=compare&team=${us}&team_b=${them}`}>
                  <Bot /> AI matchup report
                </ScopedLink>
              </Button>
            </div>
          )}
        </div>
        {opponents.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span className="mr-1">{chosen ? "Recent opponents:" : "Showing the latest opponent. Others:"}</span>
            {opponents.slice(0, 7).map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={o.id === them}
                onClick={() => setParams({ them: o.id })}
                className={cn("rounded-md px-2 py-1 ring-1 ring-border hover:text-foreground hover:ring-primary/50", o.id === them && "bg-primary/10 text-foreground ring-primary/40")}
              >
                {o.name} <span className="tabular text-[11px] text-muted-foreground">{shortDate(o.last)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {ready ? (
        <QueryView query={prep} loading={<LoadingBlock rows={14} />}>
          {(d) => <Prep d={d} filters={describe(scope)} narrowed={!!(scope.event || scope.map || scope.date_from || scope.date_to)} reliability={reliability.data} />}
        </QueryView>
      ) : filters.isPending || (us && !them && played.isFetching) ? (
        <LoadingBlock rows={14} />
      ) : us && us === them ? (
        <EmptyState title="Pick two different teams">Our team and the opponent are the same.</EmptyState>
      ) : (
        <EmptyState title="Pick the opponent">{us ? "Our team has no matches in the current filters, so there is no latest opponent to start with. Choose one above, or widen the filters." : "Choose our team and the opponent above."}</EmptyState>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-[11px] text-muted-foreground" aria-hidden>
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function Prep({ d, filters, narrowed, reliability }: { d: S["PrepOut"]; filters: string; narrowed: boolean; reliability: S["ReliabilityOut"] | undefined }) {
  const missing = [d.us, d.them].filter((t) => t.maps === 0);
  return (
    <div className="flex flex-col gap-5 print:block print:space-y-4">
      <VersusHeader d={d} filters={filters} narrowed={narrowed} />
      {missing.length ? (
        <EmptyState title={`No maps for ${missing.map((t) => t.name).join(" and ")}`}>The current filters leave nothing to compare. Reset or widen the filters in the bar above.</EmptyState>
      ) : (
        <>
          <ShortVersion d={d} />
          <Situations d={d} reliability={reliability} />
          <MapBoard d={d} />
          <Sites d={d} />
          <Lineups d={d} />
          <Setups d={d} />
          <Meetings d={d} />
        </>
      )}
    </div>
  );
}
