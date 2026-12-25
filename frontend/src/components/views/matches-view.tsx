"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef } from "react";
import { MatchRow } from "@/components/domain/match-row";
import { TeamPicker } from "@/components/domain/team-picker";
import { Panel } from "@/components/kit/panel";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { num } from "@/lib/format";
import { useApi, useFilters } from "@/lib/queries";
import { useScope } from "@/lib/scope";

const PAGE = 25;

/** The page number in the address, starting at 1. Anything that is not a page number means page 1. */
function readPage(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 && page < 10_000 ? page : 1;
}

export function MatchesView() {
  const { params, searchParams, setParams } = useScope();
  const filters = useFilters();
  const top = useRef<HTMLDivElement>(null);
  const team = searchParams.get("team") ?? undefined;
  const opponent = searchParams.get("opponent") ?? undefined;
  const page = readPage(searchParams.get("page"));
  const q = useApi<S["MatchPage"]>("/matches", { ...params, team, opponent, limit: PAGE, offset: (page - 1) * PAGE });
  const teamName = filters.data?.teams.find((t) => t.id === team)?.name;

  // An old link can point past the end of the list.
  const last = q.data && !q.isPlaceholderData ? Math.max(1, Math.ceil(q.data.total / PAGE)) : undefined;
  useEffect(() => {
    if (last !== undefined && page > last) setParams({ page: last > 1 ? last : null });
  }, [last, page, setParams]);

  const goTo = (n: number) => {
    setParams({ page: n > 1 ? n : null }, { push: true });
    top.current?.scrollIntoView({ block: "start" });
  };

  return (
    <div ref={top} className="scroll-mt-20">
      <Panel
        title="Series"
        description={`Newest first. Open a row for the whole series, or a map for its rounds.${teamName ? ` W and L are ${teamName}'s results.` : ""}`}
        action={
          <div className="flex w-screen max-w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <TeamPicker value={team} onChange={(v) => setParams({ team: v, page: null })} exclude={opponent} placeholder="Any team" className="w-full sm:w-44" />
            <span className="hidden text-xs text-muted-foreground sm:inline">vs</span>
            <TeamPicker value={opponent} onChange={(v) => setParams({ opponent: v, page: null })} exclude={team} label="Opponent" placeholder="Any opponent" className="w-full sm:w-44" />
            {(team || opponent) && (
              <Button variant="ghost" size="sm" className="h-8 self-start text-xs sm:self-auto" onClick={() => setParams({ team: null, opponent: null, page: null })}>
                Clear teams
              </Button>
            )}
          </div>
        }
        bodyClassName="p-2"
      >
        <QueryView query={q} loading={<LoadingBlock rows={12} className="p-2" />} isEmpty={(d) => d.total === 0} empty={<NoMatches team={team} opponent={opponent} />}>
          {(d) => (d.items.length ? <MatchList d={d} team={team} page={page} goTo={goTo} /> : <LoadingBlock rows={12} className="p-2" />)}
        </QueryView>
      </Panel>
    </div>
  );
}

function MatchList({ d, team, page, goTo }: { d: S["MatchPage"]; team?: string; page: number; goTo: (n: number) => void }) {
  const pages = Math.ceil(d.total / PAGE);
  return (
    <>
      <div className="flex flex-col">
        {d.items.map((m) => (
          <MatchRow key={m.id} m={m} focusTeam={team} />
        ))}
      </div>
      <nav aria-label="Pages" className="tabular flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border/60 px-3 pt-3 pb-1 text-xs text-muted-foreground">
        <span>
          {num(d.offset + 1)}–{num(d.offset + d.items.length)} of {num(d.total)} series
        </span>
        {pages > 1 && (
          <span className="flex items-center gap-1">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => goTo(page - 1)}>
              <ChevronLeft /> Newer
            </Button>
            <span className="px-2">
              Page {d.offset / PAGE + 1} of {pages}
            </span>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => goTo(page + 1)}>
              Older <ChevronRight />
            </Button>
          </span>
        )}
      </nav>
    </>
  );
}

function NoMatches({ team, opponent }: { team?: string; opponent?: string }) {
  const title = team && opponent ? "These two teams have not met" : team || opponent ? "This team has no matches here" : "No matches here";
  return (
    <EmptyState title={title}>
      Nothing fits the current filters. Widen them in the bar above{(team || opponent) && ", or clear the teams"}.
    </EmptyState>
  );
}
