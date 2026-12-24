"use client";

import { Check, ChevronDown, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { mapName } from "@/lib/format";
import { useFilters } from "@/lib/queries";
import { scopeIsDefault, useScope } from "@/lib/scope";
import { cn } from "@/lib/utils";

const ALL = "__all";
// Chrome puts a 24px gap before the calendar icon; 4px keeps the whole bar on one row at 1440px.
const DATE_INPUT =
  "w-[100px] bg-transparent text-xs text-foreground outline-none [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:ml-1 [&::-webkit-calendar-picker-indicator]:cursor-pointer";
const CIRCUITS = [
  { id: "all", label: "All" },
  { id: "vct", label: "VCT" },
  { id: "gc", label: "Game Changers" },
] as const;

/** Global analysis scope. Applies to every page; stored in the URL. */
export function ScopeBar() {
  const { scope, setParams } = useScope();
  const filters = useFilters();
  const events = (filters.data?.events ?? []).filter((e) => scope.circuit === "all" || e.circuit === scope.circuit);
  const range = filters.data?.date_range;

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Analysis scope">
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
        <SelectTrigger size="sm" className="h-8 w-[180px] text-xs" aria-label="Event">
          <SelectValue placeholder="All events" />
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

      <Select value={scope.map ?? ALL} onValueChange={(v) => setParams({ map: v === ALL ? null : v })}>
        <SelectTrigger size="sm" className="h-8 w-[130px] text-xs" aria-label="Map">
          <SelectValue placeholder="All maps" />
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

      <div className="flex h-8 items-center gap-1 rounded-lg pr-1.5 pl-0.5 ring-1 ring-border">
        <DatePresets
          from={scope.date_from}
          to={scope.date_to}
          first={range?.first ?? null}
          last={range?.last ?? null}
          onPick={(from, to) => setParams({ date_from: from, date_to: to })}
        />
        <span className="mx-0.5 h-4 w-px bg-border" aria-hidden />
        <input
          type="date"
          aria-label="From date"
          value={scope.date_from ?? ""}
          min={range?.first ?? undefined}
          max={scope.date_to ?? range?.last ?? undefined}
          onChange={(e) => setParams({ date_from: e.target.value || null })}
          className={DATE_INPUT}
        />
        <span className="text-xs text-muted-foreground">to</span>
        <input
          type="date"
          aria-label="To date"
          value={scope.date_to ?? ""}
          min={scope.date_from ?? range?.first ?? undefined}
          max={range?.last ?? undefined}
          onChange={(e) => setParams({ date_to: e.target.value || null })}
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
          className="h-8 text-xs"
          onClick={() => setParams({ circuit: null, event: null, map: null, date_from: null, date_to: null, include_invalid: null })}
        >
          <RotateCcw /> Reset
        </Button>
      )}
    </div>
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
    <div className="flex items-center gap-2" aria-hidden>
      {[190, 180, 130, 340, 130].map((w, i) => (
        <div key={i} className="h-8 animate-pulse rounded-lg bg-muted/60" style={{ width: w }} />
      ))}
    </div>
  );
}
