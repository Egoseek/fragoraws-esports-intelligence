"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { useState } from "react";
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
  className,
}: {
  value: string | undefined;
  onChange: (id: string) => void;
  placeholder?: string;
  exclude?: string;
  label?: string;
  className?: string;
}) {
  const { data } = useFilters();
  const [open, setOpen] = useState(false);
  const teams = (data?.teams ?? []).filter((t) => t.id !== exclude);
  const selected = data?.teams.find((t) => t.id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} aria-label={selected ? `${label}: ${selected.name}` : label} className={cn("h-8 w-56 justify-between text-xs font-normal", className)}>
          <span className={cn("truncate", !selected && "text-muted-foreground")}>{selected?.name ?? placeholder}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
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
                      <Check className={cn("size-3.5", value === t.id ? "opacity-100" : "opacity-0")} />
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
