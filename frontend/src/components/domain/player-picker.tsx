"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { useMemo, useState, type ReactElement } from "react";
import { BoardField, BoardFieldButton, type FieldTone } from "@/components/kit/board-field";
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
  label = "Player",
  trigger,
  align = "start",
  className,
}: {
  value: string | undefined;
  onChange: (id: string) => void;
  placeholder?: string;
  /** Show this team's players first. */
  teamId?: string;
  label?: string;
  /** The button that opens the list. Without it: a field with the chosen player. */
  trigger?: ReactElement;
  align?: "start" | "end";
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
      <Check className={cn("size-4", value !== p.id && "invisible")} strokeWidth={2.4} aria-hidden />
      <span className="truncate">{p.name}</span>
      <span className="ml-auto truncate text-xs text-muted-foreground group-data-selected/command-item:text-ink">{p.team_name ?? ""}</span>
    </CommandItem>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger ?? (
          <Button variant="outline" role="combobox" aria-expanded={open} aria-label={selected ? `${label}: ${selected.name}` : label} className={cn("w-56 justify-between", className)}>
            <span className={cn("truncate", !selected && "text-muted-foreground")}>{selected?.name ?? placeholder}</span>
            <ChevronsUpDown className="text-faint" />
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0 [--room:calc(var(--radix-popover-content-available-height)-3.25rem)]" align={align} collisionPadding={8} aria-label={label}>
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

/** A player as a big field, in the color of the player's team. */
export function BoardPlayerField({ value, onChange, tone = "open", label, placeholder }: { value: string | undefined; onChange: (id: string) => void; tone?: FieldTone; label: string; placeholder: string }) {
  const { data } = useFilters();
  const name = data?.players.find((p) => p.id === value)?.name;
  return (
    <BoardField tone={value ? tone : "open"} label={label}>
      <PlayerPicker value={value} onChange={onChange} label={label} trigger={<BoardFieldButton label={label} name={name} placeholder={placeholder} />} />
    </BoardField>
  );
}
