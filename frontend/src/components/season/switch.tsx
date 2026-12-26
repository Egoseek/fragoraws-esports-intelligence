"use client";

import { Snowflake } from "lucide-react";
import { useId } from "react";
import { SEASON_TEXT } from "@/lib/season/names";
import { turnSeason, useSeason } from "@/lib/season/store";
import { cn } from "@/lib/utils";
import { prepareSeason } from "./season";

/** The switch in the menu bar: one click turns the season on, the next one turns it off. */
export function SeasonButton({ className }: { className?: string }) {
  const on = useSeason();
  return (
    <button
      type="button"
      onPointerEnter={prepareSeason}
      onFocus={prepareSeason}
      onClick={(e) => turnSeason(!on, e.currentTarget)}
      aria-pressed={on}
      aria-label="Season style"
      data-tip={on ? "Season style: on" : "Season style: off"}
      className={cn("season-button", className)}
    >
      <Snowflake className="size-4.5 phone:size-5" aria-hidden />
    </button>
  );
}

/** Off and on. `cards`: with a small picture of each. `row`: only the words. */
export function SeasonChoices({ look }: { look: "cards" | "row" }) {
  const on = useSeason();
  const name = useId();
  return (
    <fieldset className="season-choices" data-look={look} onPointerEnter={prepareSeason}>
      <legend className="sr-only">Season style</legend>
      {([false, true] as const).map((choice) => {
        const text = SEASON_TEXT[choice ? "on" : "off"];
        return (
          <label key={text.name} data-row data-on={on === choice || undefined}>
            <input type="radio" name={name} checked={on === choice} onChange={(e) => turnSeason(choice, e.currentTarget.parentElement)} className="sr-only" />
            {look === "row" ? choice && <Snowflake className="size-4" aria-hidden /> : <SeasonPicture on={choice} />}
            <span>
              <b>{text.name}</b>
              {look !== "row" && <span className="season-note">{text.note}</span>}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

const FLAKES = [[14, 34], [40, 22], [60, 45], [101, 52], [121, 38], [143, 30], [26, 58], [112, 64], [150, 58], [50, 60], [91, 45], [133, 56]] as const;
const BULBS = ["#ff483a", "#ffc43e", "#40e080", "#ffeccd"];

/** The rays of a rocket around a point. */
const rays = (x: number, y: number, from: number, to: number) => Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)].map((v) => [v * from, v * to])).map(([a, b]) => `M${(x + a[0]).toFixed(1)} ${(y + b[0]).toFixed(1)}L${(x + a[1]).toFixed(1)} ${(y + b[1]).toFixed(1)}`).join("");

/** The board in both looks, very small. */
function SeasonPicture({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 160 96" className="season-picture" aria-hidden focusable="false">
      <path d="M0 0h160v96H0Z" fill={on ? "#0b1c2d" : "#0c0d10"} />
      <path d="M0 14h80v40H0Z" fill="var(--us)" />
      <path d="M80 14h80v40H80Z" fill="var(--them)" />
      <path d="M12 30h34v8H12ZM114 30h34v8h-34ZM66 41h9v8h-9ZM85 41h9v8h-9Z" fill="var(--ink)" />
      {on ? <Night /> : <path d="M12 65h52v4H12ZM12 75h40v4H12ZM12 85h46v4H12ZM92 65h56v4H92ZM92 75h44v4H92ZM92 85h50v4H92Z" fill="#2a2e36" />}
    </svg>
  );
}

const Night = () => (
  <>
    <path d="M0 90 22 66l13 12 20-18 24 22 26-22 17 17 14-13 24 20v14H0Z" fill="#24405b" />
    <path d="m22 66-7 7.6 4-1 3 3 4-3 3 1.6ZM55 60l-9 8 4-1 4 3 4-3 5 2.4ZM105 60l-9 7.6 5-1 4 3.4 4-3 4 .6ZM136 64l-6 5.6 4-1 3 2.4 4-2 2 .6Z" fill="#dcebf8" />
    <path d="m80 53-11 13h5L64 77h6L58 90h22Z" fill="#2a7a66" />
    <path d="m80 53 11 13h-5l10 11h-6l12 13H80Z" fill="#18524a" />
    <path d="m80 46.5 1.9 4 4.3.5-3.2 3 .9 4.3-3.9-2.2-3.9 2.2.9-4.3-3.2-3 4.3-.5Z" fill="#ffd34d" />
    <path d="M73 69h2.6v2.6H73ZM84 65h2.6v2.6H84ZM69 81h2.6v2.6H69ZM88 82h2.6v2.6H88Z" fill="#ff5a4b" />
    <path d="M83 74h2.6v2.6H83ZM76 82h2.6v2.6H76Z" fill="#ffd76a" />
    <path d="M20 91V79l9-8 9 8v12ZM122 91V79l10-8 10 8v12Z" fill="#7b302b" />
    <path d="m17 80 12-11 12 11-2.5 2L29 73.5 19.5 82ZM119 80l13-11 13 11-2.5 2-10.5-8.5L121.5 82Z" fill="#f1f7fd" />
    <path d="M26.5 82h5v5h-5ZM129.5 82h5v5h-5Z" fill="#ffd073" />
    <path d="M0 89q22-5 46-1.5t52-1 62-1V96H0Z" fill="#c3d9ec" />
    <g fill="none" strokeWidth="1.6" strokeLinecap="round">
      <path d={rays(29, 46, 2.6, 6.4)} stroke="#ffd76a" />
      <path d={rays(131, 46, 2.4, 5.6)} stroke="#fff1c9" />
    </g>
    <path d="M0 12c12-2.5 22 .5 36 0s22-2 38-.5 26-1.5 42-.5 26-2 44 0v4c-10 2.4-16 .4-26 1.6s-18-1.2-30 0-20 2-32 .4-22 1.2-36 .4-22 1.6-36-.8Z" fill="#fff" />
    <path d="M0 12q14 6 30 0 14 6 30 0M100 12q14 6 30 0 14 6 30 0" fill="none" stroke="#3a6b50" strokeWidth="1.2" />
    {[4, 13, 22, 34, 43, 52, 108, 117, 126, 138, 147, 156].map((x, i) => (
      <circle key={x} cx={x} cy={i % 3 === 1 ? 18.5 : 17} r="2.4" fill={BULBS[i % 4]} />
    ))}
    <path d="M62 14h14v8H62Z" fill="#ffd76a" />
    <path d="M76 14h22v8H76Z" fill="var(--ink)" />
    <path d="M79.5 17h3.6v2h-3.6ZM85.2 17h3.6v2h-3.6ZM90.9 17h3.6v2h-3.6Z" fill="#ffd76a" />
    {FLAKES.map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r={i % 3 ? 1 : 1.7} fill="#fff" opacity={i % 3 ? 0.75 : 0.95} />
    ))}
  </>
);
