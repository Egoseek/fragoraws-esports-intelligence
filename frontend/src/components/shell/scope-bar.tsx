"use client";

import { Check, ChevronDown, SlidersHorizontal } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { DateField } from "@/components/kit/draft-field";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { mapName } from "@/lib/format";
import { useFilters } from "@/lib/queries";
import { mergeScope, scopeIsDefault, scopeQuery, useScope } from "@/lib/scope";
import { cn } from "@/lib/utils";

const ALL = "__all";
// Chrome puts a 24px gap before the calendar icon; 4px keeps the whole bar on one row at 1440px.
const DATE_INPUT =
  "w-[100px] min-w-0 grow bg-transparent text-xs text-foreground outline-none sm:grow-0 [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:ml-1 [&::-webkit-calendar-picker-indicator]:cursor-pointer";
const CIRCUITS = [
  { id: "all", label: "All" },
  { id: "vct", label: "VCT" },
  { id: "gc", label: "Game Changers" },
] as const;

/** Pages about one match or saved text, where a filter would change nothing. */
function unfilteredNote(pathname: string): string | null {
  if (/^\/(matches|games)\/./.test(pathname)) return "This page always shows the whole match, so it has no filters.";
  if (pathname.startsWith("/reports")) return "Saved reports keep the filters they were made with.";
  return null;
}

/** Global analysis scope, shared by every analysis page and stored in the URL. */
export function ScopeBar() {
  const pathname = usePathname();
  const note = unfilteredNote(pathname);
  if (note) return <p className="mr-auto min-w-0 flex-1 text-xs text-muted-foreground">{note}</p>;
  return <Filters pathname={pathname} />;
}

function Filters({ pathname }: { pathname: string }) {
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
  // Phones: the filters fold behind one button, so the header leaves room for the page.
  const [open, setOpen] = useState(false);
  const active = [scope.circuit !== "all", scope.event, scope.map && mapPage === null, scope.date_from || scope.date_to, scope.include_invalid].filter(Boolean).length;

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="scope-filters"
        onClick={() => setOpen((v) => !v)}
        className="mr-auto flex h-8 items-center gap-2 rounded-lg px-2.5 text-xs ring-1 ring-border md:hidden"
      >
        <SlidersHorizontal className="size-3.5 text-muted-foreground" aria-hidden />
        Filters
        {active > 0 && <span className="tabular rounded bg-primary/15 px-1.5 text-[11px] font-semibold text-primary">{active}</span>}
        <ChevronDown className={cn("size-3 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <div
        id="scope-filters"
        role="group"
        aria-label="Filters"
        className={cn("order-last min-w-0 basis-full flex-wrap items-center gap-2 md:order-none md:flex md:flex-1 md:basis-0 md:gap-1.5", open ? "flex" : "hidden")}
      >
        <div className="flex h-8 items-center rounded-lg bg-muted/60 p-0.5 ring-1 ring-border" role="radiogroup" aria-label="Circuit">
          {CIRCUITS.map((c) => (
            <button
              key={c.id}
              role="radio"
              aria-checked={scope.circuit === c.id}
              onClick={() => setParams({ circuit: c.id === "all" ? null : c.id, event: null })}
              className={cn(
                "h-7 rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground",
                scope.circuit === c.id && "bg-card text-foreground shadow-sm ring-1 ring-border",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>

        <Select value={scope.event ?? ALL} onValueChange={(v) => setParams({ event: v === ALL ? null : v })}>
          <SelectTrigger size="sm" className="h-8 w-[160px] text-xs" aria-label="Event" title={scope.event}>
            <SelectValue>{scope.event ?? "All events"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All events</SelectItem>
            {(["vct", "gc"] as const).map((c) => {
              const list = events.filter((e) => e.circuit === c);
              if (!list.length) return null;
              return (
                <SelectGroup key={c}>
                  <SelectLabel>{c === "vct" ? "VCT" : "Game Changers"}</SelectLabel>
                  {list.map((e) => (
                    <SelectItem key={e.name} value={e.name}>
                      {e.name} <span className="text-muted-foreground">· {e.series}</span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              );
            })}
          </SelectContent>
        </Select>

        <Select value={mapPage ?? scope.map ?? ALL} onValueChange={(v) => pickMap(v === ALL ? null : v)}>
          <SelectTrigger size="sm" className="h-8 w-[106px] text-xs" aria-label="Map">
            <SelectValue>{mapPage || scope.map ? mapName(mapPage ?? scope.map ?? "") : "All maps"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All maps</SelectItem>
            {(filters.data?.maps ?? []).map((m) => (
              <SelectItem key={m.name} value={m.name}>
                {mapName(m.name)} <span className="text-muted-foreground">· {m.games}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="flex h-8 w-full items-center gap-1 rounded-lg pr-1.5 pl-0.5 ring-1 ring-border sm:w-auto">
          <DatePresets
            from={scope.date_from}
            to={scope.date_to}
            first={range?.first ?? null}
            last={range?.last ?? null}
            onPick={(from, to) => setParams({ date_from: from, date_to: to })}
          />
          <span className="mx-0.5 h-4 w-px bg-border" aria-hidden />
          <DateField
            label="From date"
            value={scope.date_from}
            min={range?.first ?? undefined}
            max={scope.date_to ?? range?.last ?? undefined}
            onCommit={(v) => setParams({ date_from: v })}
            className={DATE_INPUT}
          />
          <span className="text-xs text-muted-foreground">to</span>
          <DateField
            label="To date"
            value={scope.date_to}
            min={scope.date_from ?? range?.first ?? undefined}
            max={range?.last ?? undefined}
            onCommit={(v) => setParams({ date_to: v })}
            className={DATE_INPUT}
          />
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <label className="flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 text-xs text-muted-foreground ring-1 ring-border">
              <Switch
                checked={!!scope.include_invalid}
                onCheckedChange={(v) => setParams({ include_invalid: v || null })}
                aria-label="Include games GRID marked invalid"
                className="scale-90"
              />
              Invalid games
            </label>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">
            GRID flags some games as invalid (incomplete or unreliable sessions). They are excluded by default.
          </TooltipContent>
        </Tooltip>

        {!scopeIsDefault(scope) && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-xs"
            title="Remove all filters"
            onClick={() => setParams({ circuit: null, event: null, map: null, date_from: null, date_to: null, include_invalid: null })}
          >
            Reset
          </Button>
        )}
      </div>
    </>
  );
}

/** `short` is the button text when the full label would not fit. */
type Preset = { label: string; short?: string; hint?: string; from: string | null; to: string | null };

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
  out.push({ label: "Latest 90 days", short: "Latest 90d", hint: `to ${last}`, from: shiftDays(last, -89), to: last });
  for (let y = Number(last.slice(0, 4)); y >= Number(first.slice(0, 4)); y--) {
    out.push({ label: `${y} season`, from: `${y}-01-01`, to: `${y}-12-31` });
  }
  return out;
}

function DatePresets({
  from,
  to,
  first,
  last,
  onPick,
}: {
  from: string | undefined;
  to: string | undefined;
  first: string | null;
  last: string | null;
  onPick: (from: string | null, to: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const presets = datePresets(first, last);
  const isActive = (p: Preset) => (from ?? null) === p.from && (to ?? null) === p.to;
  // Named like the active preset, so it reads as a range picker and not as a third calendar.
  const active = presets.find(isActive);
  const current = active ? (active.short ?? active.label) : "Custom";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Date range presets: ${active?.label ?? "custom range"}`}
          title="Quick date ranges"
          className="flex h-7 w-[104px] items-center justify-between gap-1 rounded-md pr-1.5 pl-2 text-xs text-foreground transition-colors hover:bg-muted data-[state=open]:bg-muted"
        >
          <span className="truncate">{current}</span>
          <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 gap-1 p-1.5">
        <p className="px-2 pt-1 pb-1.5 text-[11px] text-muted-foreground">
          Quick ranges{first && last ? ` · matches from ${first} to ${last}` : ""}
        </p>
        {presets.map((p) => {
          const on = p === active;
          return (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                onPick(p.from, p.to);
                setOpen(false);
              }}
              className={cn(
                "flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted",
                on && "text-primary",
              )}
            >
              <Check className={cn("size-3.5 shrink-0", on ? "opacity-100" : "opacity-0")} />
              <span className="flex-1">{p.label}</span>
              {p.hint && <span className="text-[11px] text-muted-foreground">{p.hint}</span>}
            </button>
          );
        })}
        <p className="px-2 pt-1.5 pb-1 text-[11px] text-muted-foreground">
          For other dates, use the calendars in the date boxes.
        </p>
      </PopoverContent>
    </Popover>
  );
}

export function ScopeBarSkeleton() {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden" aria-hidden>
      {[190, 160, 106, 344, 132].map((w, i) => (
        <div key={i} className="h-8 shrink-0 animate-pulse rounded-lg bg-muted/60" style={{ width: w }} />
      ))}
    </div>
  );
}
