"use client";

import { useEffect, useRef } from "react";
import { MoreLink } from "@/components/domain/links";
import { MatchList, MatchRow } from "@/components/domain/match-row";
import { compareHref } from "@/components/domain/team-board";
import { BoardTeamField } from "@/components/domain/team-picker";
import { TitleBoard } from "@/components/kit/board";
import { Pager } from "@/components/kit/pager";
import { Section, Sections } from "@/components/kit/sections";
import { EmptyState, LoadingBlock, QueryView } from "@/components/kit/states";
import { Desk, PageBody } from "@/components/shell/desk";
import { Button } from "@/components/ui/button";
import { FIRST } from "@/lib/ahead";
import type { S } from "@/lib/api";
import { useApi, useFilters, useOurs } from "@/lib/queries";
import { useScope } from "@/lib/scope";

type Match = S["MatchItem"];

const PAGE = FIRST.matches.limit;

/** The page number in the address, starting at 1. Anything that is not a page number means page 1. */
function readPage(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 && page < 10_000 ? page : 1;
}

export function MatchesView() {
  const { params, searchParams, setParams } = useScope();
  const teams = useFilters().data?.teams;
  const ours = useOurs();
  const list = useRef<HTMLDivElement>(null);
  const team = searchParams.get("team") ?? undefined;
  const opponent = searchParams.get("opponent") ?? undefined;
  const page = readPage(searchParams.get("page"));
  const q = useApi<S["MatchPage"]>("/matches", { ...params, team, opponent, limit: PAGE, offset: (page - 1) * PAGE });

  // An old link can point past the end of the list.
  const last = q.data && !q.isPlaceholderData ? Math.max(1, Math.ceil(q.data.total / PAGE)) : undefined;
  useEffect(() => {
    if (last !== undefined && page > last) setParams({ page: last > 1 ? last : null });
  }, [last, page, setParams]);

  const openPage = (n: number) => {
    setParams({ page: n > 1 ? n : null }, { push: true });
    list.current?.closest("section")?.scrollIntoView({ block: "start" });
  };

  const name = (id: string | undefined) => teams?.find((t) => t.id === id)?.name;
  // The list is about the chosen team. With two of them, ours or the first one is blue and the other one orange, like on the compare page.
  const [first, second] = opponent && ours.has(opponent) && !(team && ours.has(team)) ? [opponent, team] : [team, opponent];
  const focus = first ?? second;
  const rival = first ? second : undefined;
  const tone = (id: string | undefined) => (id && id === focus && (rival || ours.has(id)) ? "us" : "them");
  const title = rival ? `${name(focus) ?? "One team"} against ${name(rival) ?? "the other"}` : focus ? `Matches of ${name(focus) ?? "one team"}` : "All matches";
  return (
    <Sections>
      <TitleBoard title="Matches" slim={focus && title}>
        <p>Every series in the data. Open a match, then one of its maps, to go through the rounds: buys, first kills, plants, and every kill on the map.</p>
        <div className="flex items-center gap-3 text-foreground phone:flex-col phone:items-stretch phone:gap-1.5">
          <BoardTeamField label="Team" placeholder="Any team" value={team} exclude={opponent} tone={tone(team)} onChange={(v) => setParams({ team: v, page: null })} />
          <span className="text-sm font-semibold phone:sr-only">vs</span>
          <BoardTeamField label="Opponent" placeholder="Any opponent" value={opponent} exclude={team} tone={tone(opponent)} onChange={(v) => setParams({ opponent: v, page: null })} />
        </div>
      </TitleBoard>
      <Desk />
      <PageBody>
        <Section
          id="matches"
          title={title}
          aside={
            <>
              <p>
                Newest first. Open a row for the whole match, or one of its maps for the rounds.
                {focus && name(focus) && ` W and L are the results of ${name(focus)}.`}
              </p>
              {focus && rival && <MoreLink href={compareHref(focus, rival)}>Compare these teams</MoreLink>}
            </>
          }
        >
          <div ref={list}>
            <QueryView query={q} loading={<LoadingBlock rows={12} />} isEmpty={(d) => d.total === 0} empty={<NoMatches both={!!rival} one={!!focus} onClear={() => setParams({ team: null, opponent: null, page: null })} />}>
              {(d) =>
                d.items.length ? (
                  <>
                    <Months items={d.items} focus={focus} rival={rival} />
                    <Pager from={d.offset + 1} to={d.offset + d.items.length} of={d.total} unit="series" page={d.offset / PAGE + 1} pages={Math.ceil(d.total / PAGE)} onOpen={openPage} />
                  </>
                ) : (
                  // Past the end of the list: the last page is on its way.
                  <LoadingBlock rows={12} />
                )
              }
            </QueryView>
          </div>
        </Section>
      </PageBody>
    </Sections>
  );
}

const month = (m: Match) => (m.scheduled_start ? new Date(m.scheduled_start).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }) : "No date");
const year = (m: Match) => (m.scheduled_start ? new Date(m.scheduled_start).getUTCFullYear() : "");

/** The list like a calendar: the month stays next to its matches while they scroll. */
function Months({ items, focus, rival }: { items: Match[]; focus?: string; rival?: string }) {
  const groups: { key: string; month: string; year: string | number; items: Match[] }[] = [];
  for (const m of items) {
    const key = `${month(m)} ${year(m)}`;
    const open = groups.at(-1);
    if (open?.key === key) open.items.push(m);
    else groups.push({ key, month: month(m), year: year(m), items: [m] });
  }
  return (
    <div className="grid gap-y-8">
      {groups.map((g) => (
        <section key={g.key} aria-label={g.key} className="grid gap-x-(--g) gap-y-2.5 wide:grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)]">
          <h3 className="flex items-baseline gap-2 self-start pt-2.5 leading-none wide:sticky wide:top-(--below-header) wide:flex-col wide:gap-1.5">
            <span className="type-wide text-xl leading-none">{g.month}</span> <span className="text-sm leading-none text-muted-foreground">{g.year}</span>
          </h3>
          <MatchList>
            {g.items.map((m) => (
              <MatchRow key={m.id} m={m} focusTeam={focus} rival={rival} />
            ))}
          </MatchList>
        </section>
      ))}
    </div>
  );
}

function NoMatches({ both, one, onClear }: { both: boolean; one: boolean; onClear: () => void }) {
  return (
    <EmptyState title={both ? "These two teams have not met" : one ? "This team has no matches here" : "No matches here"}>
      <p>Nothing fits the current filters. Widen them in the strip above{one && ", or clear the teams"}.</p>
      {one && (
        <Button variant="outline" size="sm" className="mt-3" onClick={onClear}>
          Clear the teams
        </Button>
      )}
    </EmptyState>
  );
}
