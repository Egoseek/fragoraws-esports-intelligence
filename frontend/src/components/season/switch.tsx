"use client";

import { PartyPopper, Snowflake, TreePine } from "lucide-react";
import { useId, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SEASON_TEXT, SEASONS, type Season } from "@/lib/season/names";
import { chooseSeason, useSeason } from "@/lib/season/store";
import { cn } from "@/lib/utils";
import { prepareSeason } from "./season";

const ICON = { off: Snowflake, winter: Snowflake, christmas: TreePine, "new-year": PartyPopper } as const;

/** The switch in the menu bar: it opens the four looks. */
export function SeasonButton({ className }: { className?: string }) {
  const season = useSeason();
  const [open, setOpen] = useState(false);
  const Icon = ICON[season];
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) prepareSeason(true);
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <button type="button" onPointerEnter={() => prepareSeason(false)} aria-label={`Season style: ${SEASON_TEXT[season].name}`} data-tip={open ? undefined : "Season style"} data-season-on={season !== "off" || undefined} className={cn("season-button", className)}>
          <Icon key={season} className="size-4.5 phone:size-5" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={10} collisionPadding={8} className="w-[min(23rem,calc(100vw-1rem))] gap-0 p-0" aria-label="Season style">
        <div className="px-4 pt-3.5 pb-2.5">
          <p className="type-wide text-lg leading-tight">Season style</p>
          <p className="mt-0.5 text-pretty text-muted-foreground">Only the look changes. The numbers and the colors of the teams stay the same.</p>
        </div>
        <SeasonChoices look="list" />
      </PopoverContent>
    </Popover>
  );
}

/** The four looks with a small picture of each. `list`: one below the other. `cards`: side by side. `row`: only the names. */
export function SeasonChoices({ look }: { look: "list" | "cards" | "row" }) {
  const season = useSeason();
  const name = useId();
  return (
    <fieldset className="season-choices" data-look={look} onPointerEnter={() => prepareSeason(true)}>
      <legend className="sr-only">Season style</legend>
      {SEASONS.map((s) => {
        const Icon = ICON[s];
        return (
          <label key={s} data-row data-on={season === s || undefined}>
            <input type="radio" name={name} checked={season === s} onChange={(e) => chooseSeason(s, e.currentTarget.parentElement?.firstElementChild?.nextElementSibling)} className="sr-only" />
            {look === "row" ? s !== "off" && <Icon className="size-4" aria-hidden /> : <SeasonPicture season={s} />}
            <span>
              <b>{SEASON_TEXT[s].name}</b>
              {look !== "row" && <span className="season-note">{SEASON_TEXT[s].note}</span>}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

const FLAKES = [[14, 34], [38, 20], [60, 44], [83, 27], [101, 52], [124, 22], [141, 39], [26, 62], [72, 66], [112, 70], [148, 64], [50, 57], [91, 41], [133, 56]] as const;
const BULBS = ["#ff483a", "#ffc43e", "#40e080", "#ffeccd"];
const SKY: Record<Season, string> = { off: "#0c0d10", winter: "#0b1c2d", christmas: "#0a1a13", "new-year": "#1a1026" };
const GROUND: Record<Season, string> = { off: "", winter: "#c3d9ec", christmas: "#cfe2e2", "new-year": "#d5c8e6" };

/** The rays of a rocket around a point. */
const rays = (x: number, y: number, from: number, to: number) => Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)].map((v) => [v * from, v * to])).map(([a, b]) => `M${(x + a[0]).toFixed(1)} ${(y + b[0]).toFixed(1)}L${(x + a[1]).toFixed(1)} ${(y + b[1]).toFixed(1)}`).join("");

/** The board in this look, very small. */
function SeasonPicture({ season }: { season: Season }) {
  const snowy = season === "winter" || season === "christmas";
  return (
    <svg viewBox="0 0 160 96" className="season-picture" aria-hidden focusable="false">
      <path d="M0 0h160v96H0Z" fill={SKY[season]} />
      <path d="M0 14h80v40H0Z" fill="var(--us)" />
      <path d="M80 14h80v40H80Z" fill="var(--them)" />
      <path d="M12 30h34v8H12ZM114 30h34v8h-34ZM66 41h9v8h-9ZM85 41h9v8h-9Z" fill="var(--ink)" />
      {season === "off" && <path d="M12 65h52v4H12ZM12 75h40v4H12ZM12 85h46v4H12ZM92 65h56v4H92ZM92 75h44v4H92ZM92 85h50v4H92Z" fill="#2a2e36" />}
      {season === "winter" && (
        <>
          <path d="M0 90 24 66l13 12 24-22 26 25 17-13 21 17 35-26v37H0Z" fill="#24405b" />
          <path d="M24 66 0 90h30l-3-13ZM61 56 34 81l5 9h26l-2-18ZM160 59l-35 26 6 6h29Z" fill="#355a7a" />
          <path d="m24 66-8 8 4-1 3 3 4-3 3 2ZM61 56 49 67l5-1 4 4 4-4 5 3 4-4Z" fill="#dcebf8" />
        </>
      )}
      {season === "christmas" && (
        <>
          <path d="m80 53-11 13h5L64 77h6L58 90h22Z" fill="#278a60" />
          <path d="m80 53 11 13h-5l10 11h-6l12 13H80Z" fill="#166043" />
          <path d="m80 46.5 1.9 4 4.3.5-3.2 3 .9 4.3-3.9-2.2-3.9 2.2.9-4.3-3.2-3 4.3-.5Z" fill="#ffd34d" />
          <path d="M73 69h2.6v2.6H73ZM84 65h2.6v2.6H84ZM69 81h2.6v2.6H69ZM88 82h2.6v2.6H88Z" fill="#ff5a4b" />
          <path d="M83 74h2.6v2.6H83ZM76 82h2.6v2.6H76Z" fill="#ffd76a" />
          <path d="M20 91V78l9-8 9 8v13ZM122 91V77l10-8 10 8v14Z" fill="#7b302b" />
          <path d="m17 79 12-11 12 11-2.5 2L29 72.5 19.5 81ZM119 78l13-11 13 11-2.5 2-10.5-8.5L121.5 80Z" fill="#f3faf8" />
          <path d="M26.5 80h5v5h-5ZM129.5 79h5v5h-5Z" fill="#ffd073" />
        </>
      )}
      {season === "new-year" && (
        <>
          <path d="M0 74h13v-9h13v12h12v-7h13v-9h12v16h34V68h13v-8h13v11h12v-6h13v9h12v22H0Z" fill="#3a2752" />
          <path d="M16 69h3v3.5h-3ZM21 75h3v3.5h-3ZM41 74h3v3.5h-3ZM54 66h3v3.5h-3ZM58 72h3v3.5h-3ZM100 73h3v3.5h-3ZM113 65h3v3.5h-3ZM118 71h3v3.5h-3ZM139 69h3v3.5h-3ZM150 78h3v3.5h-3Z" fill="#ffd073" />
          <g fill="none" strokeWidth="1.6" strokeLinecap="round">
            <path d={rays(34, 19, 4, 11)} stroke="#ffd76a" />
            <path d={rays(128, 23, 3, 9)} stroke="#fff1c9" />
          </g>
          <path d="M0 12h160v2H0ZM60 14h15v8H60Z" fill="#ffd76a" />
          <path d="M75 14h25v8H75Z" fill="var(--ink)" />
          <path d="M79 17h4v2h-4ZM85.5 17h4v2h-4ZM92 17h4v2h-4Z" fill="#ffd76a" />
        </>
      )}
      {GROUND[season] && <path d="M0 89q22-5 46-1.5t52-1 62-1V96H0Z" fill={GROUND[season]} />}
      {season === "winter" && <path d="M0 11.5c12-2.5 22 .5 36 0s22-2 38-.5 26-1.5 42-.5 26-2 44 0v5.5c-10 3-16 .5-26 2s-18-1.5-30 0-20 2.5-32 .5-22 1.5-36 .5-22 2-36-1Z" fill="#fff" />}
      {season === "christmas" && (
        <>
          <path d="M0 11q20 7 40 0 20 7 40 0 20 7 40 0 20 7 40 0" fill="none" stroke="#3a6b50" strokeWidth="1.2" />
          {Array.from({ length: 16 }, (_, i) => (
            <circle key={i} cx={5 + i * 10} cy={i % 4 === 0 || i % 4 === 3 ? 15 : 17} r="2.4" fill={BULBS[i % 4]} />
          ))}
        </>
      )}
      {snowy && FLAKES.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 ? 1 : 1.7} fill="#fff" opacity={i % 3 ? 0.75 : 0.95} />)}
    </svg>
  );
}
