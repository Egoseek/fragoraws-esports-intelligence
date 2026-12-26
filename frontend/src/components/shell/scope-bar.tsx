"use client";

import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { DateField } from "@/components/kit/draft-field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useWhere } from "@/lib/address";
import { date, mapName, shortDate } from "@/lib/format";
import { useFilters } from "@/lib/queries";
import { mergeScope, scopeIsDefault, scopeQuery, useScope } from "@/lib/scope";
import { circuitName } from "@/lib/teams";
import { tip } from "@/lib/tip";
import { cn } from "@/lib/utils";
import { ApiStatus } from "./api-status";

const ALL = "__all";
/** A filter is quiet text until it is set: then it stands out, because it changes every number on the page. */
const FILTER =
  "flex items-center gap-1 border-0 bg-transparent text-sm whitespace-nowrap transition-colors duration-150 text-muted-foreground hover:text-foreground dark:bg-transparent dark:hover:bg-transparent data-[state=open]:bg-accent data-[state=open]:text-foreground [&_svg:not([class*='size-'])]:size-3.5 [&>svg]:size-3.5 [&>svg]:text-current [&>svg]:opacity-60";
const FILTER_ON = "bg-foreground font-semibold text-ink hover:text-ink dark:bg-foreground dark:hover:bg-foreground data-[state=open]:bg-foreground data-[state=open]:text-ink";
/** In the strip, and as a row of the list that opens in narrow windows. */
const LOOK = { bar: "h-7.5 w-fit px-2", list: "h-9 w-full justify-between bg-card px-3 dark:bg-card dark:hover:bg-card" } as const;
type Look = keyof typeof LOOK;

const CIRCUITS = { all: "All circuits", vct: "VCT", gc: "Game Changers" } as const;
const VALIDITY = { valid: "Valid games only", all: "With invalid games" } as const;

/** Pages about one match or saved text, where a filter would change nothing. */
function unfilteredNote(pathname: string): [short: string, full: string] | null {
  if (/^\/(matches|games)\/./.test(pathname)) return ["No filters", "This page always shows the whole match, so it has no filters."];
  if (pathname.startsWith("/reports")) return ["No filters", "Saved reports keep the filters they were made with."];
  return null;
}

/** Which matches are counted. The choice is shared by every analysis page and stored in the address. */
export function ScopeBar() {
  const { path: pathname } = useWhere();
  const note = unfilteredNote(pathname);
  // The parts of a report have long names: their menu needs the room.
  const brief = pathname.startsWith("/reports");
  return (
    <div className="ml-auto flex shrink-0 items-center pr-(--m) pl-3 max-xl:border-l max-xl:border-border max-xl:pr-[calc(var(--m)-0.5rem)] max-xl:pl-2">
      <ApiStatus />
      {note ? (
        <p className="px-2 text-xs xl:pr-0">
          {!brief && <span className="max-xl:hidden">{note[1]}</span>}
          <span className={brief ? undefined : "xl:hidden"} tabIndex={0} {...tip(note[1])}>
            {note[0]}
          </span>
        </p>
      ) : (
        <>
          <div role="group" aria-label="Filters" className="-mr-2 flex items-center gap-px max-xl:hidden">
            <Filters pathname={pathname} look="bar" />
          </div>
          <Folded pathname={pathname} />
        </>
      )}
    </div>
  );
}

/** Narrow windows: the filters open as a list from one button. */
function Folded({ pathname }: { pathname: string }) {
  const { scope } = useScope();
  const active = [scope.circuit !== "all", scope.event, scope.map && !pathname.startsWith("/maps/"), scope.date_from || scope.date_to, scope.include_invalid].filter(Boolean).length;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={cn(FILTER, LOOK.bar, "font-semibold text-foreground xl:hidden", active > 0 && FILTER_ON)}>
          {active > 0 ? `Filters: ${active}` : "Filters"}
          <ChevronDown aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={8} aria-label="Filters" className="grid w-88 max-w-[calc(100vw-1rem)] gap-2 p-3">
        <Filters pathname={pathname} look="list" />
      </PopoverContent>
    </Popover>
  );
}

function Filters({ pathname, look }: { pathname: string; look: Look }) {
  const { scope, setParams, searchParams } = useScope();
  const router = useRouter();
  // On a map's own page the map comes from the address, so choosing another one opens that page.
  const mapPage = pathname.startsWith("/maps/") ? decodeURIComponent(pathname.slice("/maps/".length)) : null;
  const pickMap = (map: string | null) => {
    if (mapPage === null) return setParams({ map });
    const rest = new URLSearchParams(searchParams.toString());
    rest.delete("map");
    router.push(mergeScope(map ? `/maps/${encodeURIComponent(map)}` : "/maps", scopeQuery(rest)));
  };
  const filters = useFilters();
  const events = (filters.data?.events ?? []).filter((e) => scope.circuit === "all" || e.circuit === scope.circuit);
  const range = filters.data?.date_range;
  const dates = scope.date_from || scope.date_to;
  const style = (on: unknown, more?: string) => cn(FILTER, LOOK[look], more, !!on && FILTER_ON);
  const field = (name: string, control: ReactNode) =>
    look === "bar" ? (
      control
    ) : (
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2 text-sm text-muted-foreground">
        {name}
        {control}
      </div>
    );

  return (
    <>
      {field(
        "Circuit",
        <Select value={scope.circuit} onValueChange={(v) => setParams({ circuit: v === "all" ? null : v, event: null })}>
          <SelectTrigger size="sm" className={style(scope.circuit !== "all")} aria-label="Circuit">
            <SelectValue>{CIRCUITS[scope.circuit]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(CIRCUITS).map(([id, label]) => (
              <SelectItem key={id} value={id}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>,
      )}

      {field(
        "Event",
        <Select value={scope.event ?? ALL} onValueChange={(v) => setParams({ event: v === ALL ? null : v })}>
          <SelectTrigger size="sm" className={style(scope.event, look === "bar" ? "max-w-52" : undefined)} aria-label="Event" title={scope.event}>
            <SelectValue>
              <span className="truncate">{scope.event ?? "All events"}</span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All events</SelectItem>
            {(["vct", "gc"] as const).map((c) => {
              const list = events.filter((e) => e.circuit === c);
              if (!list.length) return null;
              return (
                <SelectGroup key={c}>
                  <SelectLabel>{circuitName(c)}</SelectLabel>
                  {list.map((e) => (
                    <SelectItem key={e.name} value={e.name} note={e.series}>
                      {e.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              );
            })}
          </SelectContent>
        </Select>,
      )}

      {field(
        "Map",
        <Select value={mapPage ?? scope.map ?? ALL} onValueChange={(v) => pickMap(v === ALL ? null : v)}>
          <SelectTrigger size="sm" className={style(mapPage || scope.map)} aria-label="Map">
            <SelectValue>{mapPage || scope.map ? mapName(mapPage ?? scope.map ?? "") : "All maps"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All maps</SelectItem>
            {(filters.data?.maps ?? []).map((m) => (
              <SelectItem key={m.name} value={m.name} note={m.games}>
                {mapName(m.name)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>,
      )}

      {field(
        "Dates",
        <DateRange
          from={scope.date_from}
          to={scope.date_to}
          first={range?.first ?? null}
          last={range?.last ?? null}
          onPick={(from, to) => setParams({ date_from: from, date_to: to })}
          className={style(dates)}
        />,
      )}

      {field(
        "Games",
        <Select value={scope.include_invalid ? "all" : "valid"} onValueChange={(v) => setParams({ include_invalid: v === "all" || null })}>
          <SelectTrigger size="sm" className={style(scope.include_invalid)} aria-label="Games that GRID marked invalid">
            <SelectValue>{VALIDITY[scope.include_invalid ? "all" : "valid"]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(VALIDITY).map(([id, label]) => (
              <SelectItem key={id} value={id}>
                {label}
              </SelectItem>
            ))}
            <p className="max-w-64 px-2.5 pt-1.5 pb-2 text-xs text-pretty text-muted-foreground">GRID flags some games as invalid: incomplete or unreliable sessions. They are left out unless you choose otherwise.</p>
          </SelectContent>
        </Select>,
      )}

      {!scopeIsDefault(scope) && (
        <button
          type="button"
          className={cn(FILTER, "h-7.5 w-fit px-2 font-semibold text-foreground underline underline-offset-3", look === "list" && "ml-18")}
          {...tip("Remove all filters")}
          onClick={() => setParams({ circuit: null, event: null, map: null, date_from: null, date_to: null, include_invalid: null })}
        >
          Reset
        </button>
      )}
    </>
  );
}

type Preset = { label: string; hint?: string; from: string | null; to: string | null };

function shiftDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Quick date ranges. Built from the data's own first and last match dates, because the corpus
 * is historical: "last 90 days" relative to today could be empty.
 */
function datePresets(first: string | null, last: string | null): Preset[] {
  const out: Preset[] = [{ label: "All dates", from: null, to: null }];
  if (!first || !last) return out;
  out[0].hint = `${date(first)} to ${date(last)}`;
  const from = shiftDays(last, -89);
  out.push({ label: "Latest 90 days", hint: `from ${shortDate(from)}`, from, to: last });
  for (let y = Number(last.slice(0, 4)); y >= Number(first.slice(0, 4)); y--) {
    out.push({ label: `${y} season`, from: `${y}-01-01`, to: `${y}-12-31` });
  }
  return out;
}

/** One button for the date range: quick ranges, and two calendars for any other one. */
function DateRange({
  from,
  to,
  first,
  last,
  onPick,
  className,
}: {
  from: string | undefined;
  to: string | undefined;
  first: string | null;
  last: string | null;
  onPick: (from: string | null, to: string | null) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const presets = datePresets(first, last);
  const active = presets.find((p) => (from ?? null) === p.from && (to ?? null) === p.to);
  const text = active?.label ?? (from && to ? `${date(from)} – ${date(to)}` : from ? `From ${date(from)}` : `Until ${date(to)}`);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`Dates: ${text}`} className={className}>
          <span className="truncate">{text}</span>
          <ChevronDown aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={8} className="w-84 gap-0 p-2">
        {presets.map((p) => {
          const on = p === active;
          return (
            <button
              key={p.label}
              data-row
              type="button"
              aria-pressed={on}
              onClick={() => {
                onPick(p.from, p.to);
                setOpen(false);
              }}
              className={cn("flex min-h-8.5 items-center justify-between gap-3 px-2.5 py-1 text-left text-sm font-medium", on ? "bg-foreground font-semibold text-ink" : "hover:bg-accent")}
            >
              {p.label}
              {p.hint && <span className={cn("tabular text-xs", on ? "text-ink" : "text-muted-foreground")}>{p.hint}</span>}
            </button>
          );
        })}
        <fieldset className="mt-2 grid grid-cols-2 gap-2 border-t border-line px-2.5 pt-2.5 pb-1.5 text-xs text-muted-foreground">
          <legend className="sr-only">Own range</legend>
          <label className="grid gap-1">
            From
            <DateField label="From date" value={from} min={first ?? undefined} max={to ?? last ?? undefined} onCommit={(v) => onPick(v, to ?? null)} />
          </label>
          <label className="grid gap-1">
            To
            <DateField label="To date" value={to} min={from ?? first ?? undefined} max={last ?? undefined} onCommit={(v) => onPick(from ?? null, v)} />
          </label>
          <p className="col-span-2">Counted from the last day in the data, not from today.</p>
        </fieldset>
      </PopoverContent>
    </Popover>
  );
}

export function ScopeBarSkeleton() {
  return (
    <div className="ml-auto flex shrink-0 items-center gap-4 overflow-hidden pr-(--m)" aria-hidden>
      {[76, 70, 64, 64, 112].map((w, i) => (
        <span key={i} className="h-3 shrink-0 animate-pulse bg-muted max-xl:nth-[n+2]:hidden" style={{ width: w }} />
      ))}
    </div>
  );
}
