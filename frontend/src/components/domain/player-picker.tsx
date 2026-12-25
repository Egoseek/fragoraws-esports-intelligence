"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useFilters } from "@/lib/queries";
import { cn } from "@/lib/utils";

/** Searchable player combobox fed by /filters (every player with at least one map). */
export function PlayerPicker({
  value,
  onChange,
  placeholder = "Select player",
  teamId,
  className,
}: {
  value: string | undefined;
  onChange: (id: string) => void;
  placeholder?: string;
  /** Show this team's players first. */
  teamId?: string;
  className?: string;
}) {
  const { data } = useFilters();
  const [open, setOpen] = useState(false);
  const players = useMemo(() => data?.players ?? [], [data]);
  const selected = players.find((p) => p.id === value);
  const [team, rest] = useMemo(() => {
    if (!teamId) return [[], players];
    return [players.filter((p) => p.team_id === teamId), players.filter((p) => p.team_id !== teamId)];
  }, [players, teamId]);

  const item = (p: (typeof players)[number]) => (
    <CommandItem
      key={p.id}
      value={`${p.name} ${p.team_name ?? ""} ${p.id}`}
      onSelect={() => {
        onChange(p.id);
        setOpen(false);
      }}
    >
      <Check className={cn("size-3.5", value === p.id ? "opacity-100" : "opacity-0")} />
      <span className="truncate">{p.name}</span>
      <span className="ml-auto truncate text-[11px] text-muted-foreground">{p.team_name ?? ""}</span>
    </CommandItem>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} aria-label={selected ? `Player: ${selected.name}` : "Player"} className={cn("h-8 w-56 justify-between text-xs font-normal", className)}>
          <span className={cn("truncate", !selected && "text-muted-foreground")}>{selected ? selected.name : placeholder}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search players or teams…" />
          <CommandList>
            <CommandEmpty>No player found.</CommandEmpty>
            {team.length > 0 && <CommandGroup heading="Selected team">{team.map(item)}</CommandGroup>}
            <CommandGroup heading={team.length ? "All players" : undefined}>{rest.map(item)}</CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
