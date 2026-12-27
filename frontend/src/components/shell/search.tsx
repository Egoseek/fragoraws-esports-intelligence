"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Command } from "cmdk";
import { ArrowRight, Search as SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as Key, type ReactNode } from "react";
import { MapShape } from "@/components/charts/map-shape";
import { Dialog, DialogClose, DialogDescription, DialogTitle, PaneContent } from "@/components/ui/dialog";
import { loadAhead } from "@/lib/ahead";
import type { S } from "@/lib/api";
import { takeOff } from "@/lib/flight";
import { mapName, plural } from "@/lib/format";
import { monogram } from "@/lib/monogram";
import { useOutlines } from "@/lib/outlines";
import { searchOverlay, useOverlay } from "@/lib/overlays";
import { useApi, useFilters, useHydrated } from "@/lib/queries";
import { useScope } from "@/lib/scope";
import { matchAt, matches } from "@/lib/search";
import { circuitName, homeTeams, opponentsOf } from "@/lib/teams";
import { cn } from "@/lib/utils";
import { NAV } from "./nav-config";

type Team = S["TeamOption"];
/** `prepare` opens the match plan against this team. `map` is drawn in front of the name. `board` is the big name of the page. */
type Entry = { href: string; title: string; note?: string; prepare?: string; map?: string; board?: string };
/** `of` is how many there are when the list shows only the first ones. */
type Group = { label: string; score: number; entries: Entry[]; of?: number };

const VERSUS = /^(.+?)\s+(?:vs?\.?|against)\s+(.+)$/i;

/** Opens the search. The keyboard does it too: Ctrl or Cmd with K, or a slash. */
export function SearchButton({ className }: { className?: string }) {
  const mac = useHydrated() && /Mac|iPhone|iPad/.test(navigator.userAgent);
  return (
    <button
      type="button"
      onClick={() => searchOverlay.set(true)}
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
      className={cn("flex h-8 shrink-0 items-center gap-2 bg-muted px-2.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground max-xl:h-10 max-xl:px-3 phone:w-10 phone:justify-center phone:bg-transparent phone:px-0 phone:text-foreground", className)}
    >
      <SearchIcon className="size-4 phone:size-5" aria-hidden />
      <span className="xl:max-[1359px]:sr-only phone:sr-only">Search</span>
      <kbd className="hidden border-l border-line pl-2 font-sans text-xs text-faint min-[1800px]:inline" aria-hidden>
        {mac ? "⌘ K" : "Ctrl K"}
      </kbd>
    </button>
  );
}

/** Quick search over the whole app: teams, players, maps and pages. "cloud9 vs nrg" goes straight to the match plan. */
export function SearchPane() {
  const open = useOverlay(searchOverlay);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");
      if ((e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        searchOverlay.set(e.key === "/" || !searchOverlay.get());
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Dialog open={open} onOpenChange={searchOverlay.set}>
      {/* On the side of the opponent, because most searches look for one. */}
      <PaneContent
        side="right"
        onCloseAutoFocus={searchOverlay.restoreFocus}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.querySelector("input")?.focus();
        }}
      >
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">Type a team, a player, a map or a page. Two teams with “vs” between them open their match plan.</DialogDescription>
        <Finder onPick={() => searchOverlay.set(false)} />
      </PaneContent>
    </Dialog>
  );
}

function Finder({ onPick }: { onPick: () => void }) {
  const { data } = useFilters();
  const { withScope } = useScope();
  const router = useRouter();
  const outlines = useOutlines();
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState("");
  const us = homeTeams(data?.teams ?? [])[0];
  const played = useApi<S["MatchPage"]>(us ? "/matches" : null, { team: us?.id, limit: 30 });

  const met = useMemo(() => opponentsOf(us?.id, played.data?.items ?? []), [us, played.data]);

  const columns = useMemo(() => (typed.trim() ? find(data, typed) : start(data, us, met)), [data, typed, us, met]);
  const entries = columns.flat().flatMap((g) => g.entries);
  // Enter opens the best match, unless the reader moved to another one that is still in the list.
  const best = [...columns.flat()].sort((a, b) => b.score - a.score)[0];
  const value = entries.some((e) => e.href === chosen) ? chosen : (best?.entries[0]?.href ?? "");

  // Enter opens this one, so its numbers can already come.
  const client = useQueryClient();
  const ahead = value ? withScope(value) : "";
  useEffect(() => {
    const rest = window.setTimeout(() => ahead && loadAhead(client, ahead), 150);
    return () => window.clearTimeout(rest);
  }, [client, ahead]);

  const list = useRef<HTMLDivElement>(null);
  const open = (href: string) => {
    takeOff(list.current?.querySelector("[data-selected=true] [data-fly]") ?? null);
    onPick();
    router.push(withScope(href));
  };
  const onKeyDown = (e: Key) => {
    const prepare = entries.find((x) => x.href === value)?.prepare;
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || !prepare) return;
    e.preventDefault();
    open(prepare);
  };

  return (
    <Command shouldFilter={false} loop value={value} onValueChange={setChosen} onKeyDown={onKeyDown} className="flex min-h-full flex-col">
      <div className="on-color bg-foreground pt-3 pr-(--m) pb-5 pl-(--g) text-ink">
        <div className="flex h-8 items-center justify-between text-sm font-semibold">
          <span>Search teams, players, maps and pages</span>
          <DialogClose className="-mr-2.5 flex h-8 items-center gap-2 px-2.5 hover:bg-black/10">
            Close <Kbd dark>Esc</Kbd>
          </DialogClose>
        </div>
        <Command.Input
          value={typed}
          onValueChange={(v) => {
            setTyped(v);
            setChosen("");
          }}
          placeholder="Type a name"
          // A longer text gets smaller, so that "cloud9 vs nrg" still fits.
          style={{ "--letters": Math.max(9, typed.length) } as CSSProperties}
          className="type-wide mt-2.5 block h-[1.06em] w-full bg-transparent text-[clamp(1.5rem,min(6.1vw,58vw/var(--letters)),7.25rem)] leading-none caret-us outline-none placeholder:text-[0.42em] placeholder:text-[#5f646c] phone:text-[min(3.25rem,116vw/var(--letters))]"
        />
      </div>
      <Command.List ref={list} className="flex-1 pt-4 pr-(--m) pb-6 pl-(--g)">
        {entries.length === 0 && typed.trim() !== "" && data && <p className="py-2 text-base text-muted-foreground">Nothing found for “{typed.trim()}”. Try a shorter part of the name.</p>}
        {/* Two columns need a wide pane. Below that they stand on top of each other, the one with the best match first. */}
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-(--g) gap-y-6.5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {columns.map((groups, i) => (
            <div key={i} className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6.5", i > 0 && groups.includes(best) && "max-xl:order-first")}>
              {groups.map((g) => (
                <Command.Group
                  key={g.label}
                  heading={
                    <span className="flex justify-between border-b border-line pb-2 text-sm font-semibold">
                      {g.label}
                      {g.of !== undefined && g.of > g.entries.length && (
                        <span className="tabular font-normal text-faint">
                          {g.entries.length} of {g.of}
                        </span>
                      )}
                    </span>
                  }
                >
                  {g.entries.map((e) => (
                    <Row key={e.href} e={e} typed={typed} open={open}>
                      {e.map && <span className="h-10 w-13 shrink-0 text-shape group-data-selected/row:text-ink">{outlines.get(e.map) && <MapShape outline={outlines.get(e.map)!} pad={0} className="size-full fill-current" />}</span>}
                    </Row>
                  ))}
                </Command.Group>
              ))}
            </div>
          ))}
        </div>
      </Command.List>
      <p className="mr-(--m) ml-(--g) flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-3.5 pb-6 text-xs text-muted-foreground phone:hidden" aria-hidden>
        <span className="flex items-center gap-1.5">
          <Kbd>Up</Kbd> <Kbd>Down</Kbd> choose
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>Enter</Kbd> open
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>Ctrl Enter</Kbd> prepare a match
        </span>
        {us && met[0] && (
          <span>
            Two teams at once: {us.name.toLowerCase()} vs {met[0].name.toLowerCase()}
          </span>
        )}
      </p>
    </Command>
  );
}

function Kbd({ children, dark }: { children: ReactNode; dark?: boolean }) {
  return <kbd className={cn("px-1.5 font-sans text-xs leading-5 font-semibold", dark ? "bg-ink text-foreground phone:hidden" : "bg-muted text-foreground")}>{children}</kbd>;
}

/** A long name gets narrower letters before it is cut off, as on the board. */
const narrower = (name: string) => (name.length > 22 ? "78%" : name.length > 18 ? "90%" : name.length > 14 ? "106%" : undefined);

function Row({ e, typed, open, children }: { e: Entry; typed: string; open: (href: string) => void; children?: ReactNode }) {
  const at = matchAt(e.title, typed);
  return (
    <Command.Item
      value={e.href}
      onSelect={() => open(e.href)}
      className="group/row relative -mx-3 flex min-h-13 cursor-pointer items-center gap-3 px-3 py-1.5 text-muted-foreground outline-none before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-border first:before:hidden data-selected:bg-foreground data-selected:text-ink data-selected:before:hidden"
    >
      {children}
      <span className="min-w-0 flex-1">
        <span data-fly={e.board ?? ""} style={{ fontStretch: narrower(e.title) }} className={cn("type-wide block w-fit max-w-full truncate text-lg leading-tight", !typed.trim() && "text-foreground group-data-selected/row:text-ink")}>
          {at ? (
            <>
              {e.title.slice(0, at[0])}
              <mark className="bg-transparent text-foreground underline decoration-2 underline-offset-4 group-data-selected/row:text-ink">{e.title.slice(at[0], at[1])}</mark>
              {e.title.slice(at[1])}
            </>
          ) : (
            e.title
          )}
        </span>
        {e.note && <span className="mt-0.5 block truncate text-xs">{e.note}</span>}
      </span>
      {e.prepare ? (
        <button
          type="button"
          tabIndex={-1}
          onClick={(click) => {
            click.stopPropagation();
            open(e.prepare!);
          }}
          className="flex h-8 items-center gap-2 px-2.5 text-sm font-semibold group-data-selected/row:bg-them group-data-selected/row:text-ink hover:bg-them hover:text-ink"
        >
          Prepare <ArrowRight className="size-4" strokeWidth={2.4} aria-hidden />
        </button>
      ) : (
        <ArrowRight className="size-4 shrink-0 text-faint group-data-selected/row:text-ink" strokeWidth={2.4} aria-hidden />
      )}
    </Command.Item>
  );
}

/* ───────────── what is found ───────────── */

const PAGES: (Entry & { also?: string })[] = NAV.map((n) => ({ href: n.href, title: n.label, board: n.board, also: n.also }));
const pairHref = (page: "prep" | "analysis", us: { id: string }, them: { id: string }) => `/${page}?us=${encodeURIComponent(us.id)}&them=${encodeURIComponent(them.id)}`;
const prepHref = (us: { id: string }, them: { id: string }) => pairHref("prep", us, them);
const player = (p: S["PlayerOption"]): Entry => ({ href: `/players/${encodeURIComponent(p.id)}`, title: p.name, note: p.team_name ?? undefined });
const map = (m: { name: string; games: number }): Entry => ({ href: `/maps/${encodeURIComponent(m.name)}`, title: mapName(m.name), note: `played ${plural(m.games, "time")}`, map: m.name });

/** Before anything is typed: the latest opponents, and every page. */
function start(data: S["FiltersOut"] | undefined, us: Team | undefined, opponents: { id: string; name: string }[]): Group[][] {
  const maps = [...(data?.maps ?? [])].sort((a, b) => b.games - a.games);
  const own = (data?.players ?? []).filter((p) => us && p.team_id === us.id);
  const left: Group[] = [
    {
      label: us ? `Teams ${us.name} played last` : "Teams",
      score: 1,
      of: opponents.length,
      entries: us ? opponents.slice(0, 5).map((t) => ({ href: `/teams/${encodeURIComponent(t.id)}`, title: t.name, note: circuitName(data?.teams.find((x) => x.id === t.id)?.circuit), prepare: prepHref(us, t) })) : [],
    },
    { label: "Most played maps", score: 0, of: maps.length, entries: maps.slice(0, 4).map(map) },
  ];
  const right: Group[] = [
    { label: "Pages", score: 0, entries: PAGES },
    { label: us ? `Players of ${us.name}` : "Players", score: 0, entries: own.slice(0, 6).map(player) },
  ];
  return [left, right].map((c) => c.filter((g) => g.entries.length > 0));
}

function find(data: S["FiltersOut"] | undefined, typed: string): Group[][] {
  const all = data?.teams ?? [];
  const short = (t: Team) => monogram(t.name);

  const sides = typed.match(VERSUS);
  if (sides) {
    const us = matches(all, sides[1], (t) => t.name, short)[0]?.item;
    const them = matches(all, sides[2], (t) => t.name, short).find((m) => m.item.id !== us?.id)?.item;
    if (us && them)
      return [
        [
          {
            label: `${us.name} vs ${them.name}`,
            score: 9,
            entries: [
              { href: prepHref(us, them), title: "Match plan", note: "Match Prep" },
              { href: pairHref("analysis", us, them), title: "AI match analysis", note: "AI Matchup" },
              { href: `/teams/compare?a=${encodeURIComponent(us.id)}&b=${encodeURIComponent(them.id)}`, title: "All numbers", note: "Team comparison" },
              { href: `/assistant?kind=compare&team=${encodeURIComponent(us.id)}&team_b=${encodeURIComponent(them.id)}`, title: "AI matchup report", note: "AI Scouting Assistant" },
            ],
          },
        ],
      ];
  }

  const teams = matches(all, typed, (t) => t.name, short);
  const players = matches(data?.players ?? [], typed, (p) => p.name);
  const maps = matches(data?.maps ?? [], typed, (m) => m.name);
  const pages = matches(PAGES, typed, (p) => p.title, (p) => p.also);
  // The match plan is from the point of view of Cloud9's team in the same circuit.
  const own = homeTeams(all);
  const prepare = (t: Team) => {
    const us = own.find((o) => o.circuit === t.circuit) ?? own[0];
    return us && !own.some((o) => o.id === t.id) ? prepHref(us, t) : undefined;
  };
  const left: Group[] = [
    { label: "Teams", score: teams[0]?.score ?? 0, of: teams.length, entries: teams.slice(0, 5).map(({ item: t }) => ({ href: `/teams/${encodeURIComponent(t.id)}`, title: t.name, note: t.circuit ? circuitName(t.circuit) : undefined, prepare: prepare(t) })) },
    { label: "Maps", score: maps[0]?.score ?? 0, of: maps.length, entries: maps.slice(0, 4).map((m) => map(m.item)) },
    { label: "Pages", score: pages[0]?.score ?? 0, entries: pages.map((p) => p.item) },
  ].filter((g) => g.entries.length > 0);
  const right: Group[] = players.length ? [{ label: "Players", score: players[0].score, of: players.length, entries: players.slice(0, 8).map((p) => player(p.item)) }] : [];
  left.sort((a, b) => b.score - a.score);
  return [left, right].filter((c) => c.length > 0);
}
