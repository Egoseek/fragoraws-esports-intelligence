"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { useState, type ReactElement } from "react";
import { BoardField, BoardFieldButton, type FieldTone } from "@/components/kit/board-field";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useFilters } from "@/lib/queries";
import { cn } from "@/lib/utils";

/** Searchable team combobox fed by /filters (all teams with data). */
export function TeamPicker({
  value,
  onChange,
  placeholder = "Select team",
  exclude,
  label = "Team",
  trigger,
  align = "start",
  className,
}: {
  value: string | undefined;
  onChange: (id: string) => void;
  placeholder?: string;
  exclude?: string;
  label?: string;
  /** The button that opens the list. Without it: a field with the chosen team. */
  trigger?: ReactElement;
  align?: "start" | "end";
  className?: string;
}) {
  const { data } = useFilters();
  const [open, setOpen] = useState(false);
  const teams = (data?.teams ?? []).filter((t) => t.id !== exclude);
  const selected = data?.teams.find((t) => t.id === value);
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
      <PopoverContent className="w-72 p-0" align={align} aria-label={label}>
        <Command>
          <CommandInput placeholder="Search teams…" />
          <CommandList>
            <CommandEmpty>No team found.</CommandEmpty>
            {(["vct", "gc"] as const).map((c) => (
              <CommandGroup key={c} heading={c === "vct" ? "VCT" : "Game Changers"}>
                {teams
                  .filter((t) => t.circuit === c)
                  .map((t) => (
                    <CommandItem
                      key={t.id}
                      value={`${t.name} ${t.id}`}
                      onSelect={() => {
                        onChange(t.id);
                        setOpen(false);
                      }}
                    >
                      <Check className={cn("size-4", value !== t.id && "invisible")} strokeWidth={2.4} aria-hidden />
                      {t.name}
                    </CommandItem>
                  ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** A team as a big field, for example on the board of a list. It has the color that the team has in the list below. */
export function BoardTeamField({
  value,
  onChange,
  tone = "open",
  exclude,
  label,
  placeholder,
  required,
}: {
  value: string | undefined;
  /** null: no team any more. */
  onChange: (id: string | null) => void;
  tone?: FieldTone;
  exclude?: string;
  label: string;
  placeholder: string;
  /** There is always a team, so it can be changed but not cleared. */
  required?: boolean;
}) {
  const { data } = useFilters();
  const name = data?.teams.find((t) => t.id === value)?.name;
  return (
    <BoardField tone={value ? tone : "open"} label={label} onClear={value && !required ? () => onChange(null) : undefined}>
      <TeamPicker value={value} onChange={onChange} exclude={exclude} label={label} trigger={<BoardFieldButton label={label} name={name} placeholder={placeholder} />} />
    </BoardField>
  );
}
