"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { MatchRow } from "@/components/domain/match-row";
import { TeamPicker } from "@/components/domain/team-picker";
import { Panel } from "@/components/kit/panel";
import { QueryView } from "@/components/kit/states";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { num } from "@/lib/format";
import { useApi } from "@/lib/queries";
import { useScope } from "@/lib/scope";

const PAGE = 25;

export function MatchesView() {
  const { params, searchParams, setParams } = useScope();
  const team = searchParams.get("team") ?? undefined;
  const opponent = searchParams.get("opponent") ?? undefined;
  const page = Math.max(0, Number(searchParams.get("page") ?? 0));
  const q = useApi<S["MatchPage"]>("/matches", { ...params, team, opponent, limit: PAGE, offset: page * PAGE });

  return (
    <Panel
      title="Series"
      description="Newest first. Map chips open the map's round-by-round analysis; the score opens the series."
      action={
        <div className="flex flex-wrap items-center gap-2">
          <TeamPicker value={team} onChange={(v) => setParams({ team: v, page: null })} placeholder="Any team" className="w-44" />
          <span className="text-xs text-muted-foreground">vs</span>
          <TeamPicker value={opponent} onChange={(v) => setParams({ opponent: v, page: null })} exclude={team} placeholder="Any opponent" className="w-44" />
          {(team || opponent) && (
            <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setParams({ team: null, opponent: null, page: null })}>
              Clear
            </Button>
          )}
        </div>
      }
      bodyClassName="p-2"
    >
      <QueryView query={q} isEmpty={(d) => d.total === 0}>
        {(d) => {
          const pages = Math.ceil(d.total / PAGE);
          return (
            <>
              <div className="flex flex-col">
                {d.items.map((m) => (
                  <MatchRow key={m.id} m={m} focusTeam={team} />
                ))}
              </div>
              <div className="flex items-center justify-between gap-3 px-3 pt-3 pb-1 text-xs text-muted-foreground">
                <span>
                  {num(d.offset + 1)}–{num(d.offset + d.items.length)} of {num(d.total)} series
                </span>
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="icon-sm" aria-label="Previous page" disabled={page === 0} onClick={() => setParams({ page: page - 1 || null }, { push: true })}>
                    <ChevronLeft />
                  </Button>
                  <span className="tabular px-2">
                    {page + 1} / {pages}
                  </span>
                  <Button variant="outline" size="icon-sm" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => setParams({ page: page + 1 }, { push: true })}>
                    <ChevronRight />
                  </Button>
                </div>
              </div>
            </>
          );
        }}
      </QueryView>
    </Panel>
  );
}
