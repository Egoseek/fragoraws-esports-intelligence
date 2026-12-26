"use client";

import { Bomb, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { MapPlot, type Bounds, type CalloutMark, type PlotPoint, type Scale, type SiteMark } from "@/components/charts/map-plot";
import { Segmented } from "@/components/kit/segmented";
import { Button } from "@/components/ui/button";
import type { S } from "@/lib/api";
import { plural, seconds } from "@/lib/format";
import type { Outline } from "@/lib/outlines";
import { INK } from "@/lib/palette";
import { usePlayback } from "@/lib/playback";
import { cn } from "@/lib/utils";

type Kill = S["KillOut"];
type Round = S["RoundOut"];
type Moment = { key: string; at: number; color: string; number?: number; content: ReactNode; notes?: string };

const SPEEDS = ["4", "8", "16"] as const;
export type Speed = (typeof SPEEDS)[number];
const LEAD = 1200; // it starts this long before the first event, on the watch of the reader: nothing is logged before
const TAIL = 2500; // the clock runs on a little after the last event
const NEXT = 900; // the pause before the next round, on the watch of the reader

/**
 * One round as a film: the kills and the plant appear on the map and in the list in the order in which they
 * happened, from shortly before the first one. At rest it shows the whole round. The numbers link the list to the
 * map. With `film` it starts by itself and `onDone` opens the next round.
 */
export function RoundReplay({
  round,
  kills,
  color,
  name,
  notes,
  intro,
  end,
  bounds,
  outline,
  sites,
  callouts,
  speed,
  onSpeed,
  film,
  onFilm,
  onDone,
}: {
  round: Round;
  /** The kills of this round in the order of time. */
  kills: Kill[];
  color: (teamId: string | null) => string;
  name: (playerId: string) => string;
  notes: (k: Kill) => string[];
  /** What to know about the round, above the list. */
  intro?: ReactNode;
  /** How the round ended, below the last event. */
  end: ReactNode;
  bounds: Bounds;
  outline: Outline | null;
  sites: SiteMark[];
  callouts: CalloutMark[];
  speed: Speed;
  onSpeed: (speed: Speed) => void;
  film: boolean;
  onFilm: (on: boolean) => void;
  /** Opens the next round. Without it this is the last one. */
  onDone?: () => void;
}) {
  const times = [...kills.map((k) => k.t_ms ?? 0), ...(round.plant_ms === null ? [] : [round.plant_ms])];
  const last = Math.max(0, ...times);
  const clock = usePlayback(last + TAIL, Number(speed), { start: times.length ? Math.max(0, Math.min(...times) - LEAD * Number(speed)) : 0, autoPlay: film });
  const [marked, setMarked] = useState<string | null>(null);
  const shown = kills.filter((k) => (k.t_ms ?? 0) <= clock.time);
  const running = clock.time < last;
  const newest = running ? shown.at(-1)?.id : undefined;
  const planted = round.planted && (round.plant_ms === null || round.plant_ms <= clock.time);

  // The film goes on to the next round, and stops by itself after the last one.
  const over = film && !clock.playing && clock.time >= last + TAIL;
  useEffect(() => {
    if (!over) return;
    const timer = window.setTimeout(() => (onDone ? onDone() : onFilm(false)), NEXT);
    return () => window.clearTimeout(timer);
    // The callbacks are new in every render; only the end of the round matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
  const seek = (t: number) => {
    onFilm(false);
    clock.seek(t);
  };

  const points = useMemo<PlotPoint[]>(
    () =>
      kills.slice(0, shown.length).flatMap((k) =>
        k.killer_x === null || k.killer_y === null
          ? []
          : [
              {
                x: k.killer_x,
                y: k.killer_y,
                x2: k.victim_x,
                y2: k.victim_y,
                color: color(k.killer_team_id),
                r: 4,
                tip: (
                  <>
                    <div className="font-semibold">
                      {name(k.killer_id)} → {name(k.victim_id)}
                    </div>
                    <div className="tabular text-muted-foreground">{[seconds(k.t_ms), k.killer_zone && `from ${k.killer_zone}`, ...notes(k)].filter(Boolean).join(", ")}</div>
                  </>
                ),
              },
            ],
      ),
    // The names and colors come with the kills of the same match.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kills, shown.length],
  );

  const overlay = ({ sx, sy, px }: Scale) => {
    // Kills from the same spot: a later number moves aside until it can be read. Its dot stays at the exact place.
    const places: { x: number; y: number }[] = [];
    for (const k of shown) {
      const place = { x: k.killer_x === null ? -1e6 : sx(k.killer_x), y: k.killer_y === null ? -1e6 : sy(k.killer_y) };
      for (let i = 0; i < 12; i++) {
        const near = places.find((p) => Math.hypot(p.x - place.x, p.y - place.y) < 17 * px);
        if (!near) break;
        const angle = Math.hypot(place.y - near.y, place.x - near.x) < px ? i : Math.atan2(place.y - near.y, place.x - near.x);
        place.x = near.x + Math.cos(angle) * 18.5 * px;
        place.y = near.y + Math.sin(angle) * 18.5 * px;
      }
      places.push(place);
    }
    return (
      <>
        {planted && round.plant_x !== null && round.plant_y !== null && (
          <g transform={`translate(${sx(round.plant_x)} ${sy(round.plant_y)}) scale(${px})`}>
            <rect x={-10} y={-10} width={20} height={20} transform="rotate(45)" fill={INK.primary} stroke={INK.surface} strokeWidth={1.5} />
            <Bomb x={-6.5} y={-6.5} width={13} height={13} stroke={INK.on} strokeWidth={2.4} />
          </g>
        )}
        {shown.map((k, i) => {
          const strong = k.id === (marked ?? newest);
          return (
            <g key={k.id} opacity={marked && !strong ? 0.35 : 1}>
              {k.victim_x !== null && k.victim_y !== null && (
                <path d="M-4.5 -4.5 4.5 4.5M4.5 -4.5 -4.5 4.5" transform={`translate(${sx(k.victim_x)} ${sy(k.victim_y)}) scale(${px})`} stroke={INK.primary} strokeWidth={strong ? 3.4 : 2.2} />
              )}
              {k.killer_x !== null && k.killer_y !== null && (
                <g transform={`translate(${places[i].x} ${places[i].y}) scale(${px})`}>
                  <circle r={9} fill={color(k.killer_team_id)} stroke={INK.surface} strokeWidth={1} />
                  {strong && <circle r={13.5} fill="none" stroke={INK.primary} strokeWidth={2} />}
                  <text y={4} textAnchor="middle" fontSize={11.5} fontWeight={700} fill={INK.on}>
                    {i + 1}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </>
    );
  };

  const moments: Moment[] = kills.map((k, i) => ({
    key: k.id,
    at: k.t_ms ?? 0,
    color: color(k.killer_team_id),
    number: i + 1,
    content: (
      <>
        <b>{name(k.killer_id)}</b>{" "}
        <span className="text-muted-foreground">
          <span className="sr-only">killed</span>
          <span aria-hidden>→</span> {name(k.victim_id)}
        </span>
      </>
    ),
    notes: notes(k).join(", "),
  }));
  if (round.planted && round.plant_ms !== null) moments.push({ key: "plant", at: round.plant_ms, color: INK.primary, content: <b>Spike planted{round.site && ` on ${round.site}`}</b> });
  moments.sort((a, b) => a.at - b.at);

  const share = (at: number) => `${(at / (last + TAIL)) * 100}%`;
  return (
    // On a phone the map stands between the buttons and the list, so that both are in sight while the round plays.
    <div className="halves items-start gap-y-4 wide:grid-rows-[auto_1fr] wide:gap-y-0">
      <div className="min-w-0 print:mb-4">
        {intro}
        {last > 0 && (
          <div className="no-print mt-6 wide:mb-4">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-2.5">
              <Button size="lg" onClick={clock.toggle} className="w-37 justify-start px-4 text-sm">
                {clock.playing ? <Pause className="fill-current" aria-hidden /> : <Play className="fill-current" aria-hidden />}
                {clock.playing ? "Pause" : running && clock.time > 0 ? "Continue" : "Play round"}
              </Button>
              <Button
                variant={film ? "secondary" : "outline"}
                size="lg"
                className="px-4 text-sm"
                aria-pressed={film}
                onClick={() => {
                  onFilm(!film);
                  if (!film && !clock.playing) clock.toggle();
                }}
              >
                {film ? "Stop after this round" : "Play from here to the end"}
              </Button>
              <Segmented label="Speed" value={speed} onChange={onSpeed} options={SPEEDS.map((s) => [s, `${s}×`])} className="ml-auto phone:ml-0" />
            </div>
            {/* The thumb is 10px wide, so its middle runs from 5px to the end minus 5px. */}
            <div className="relative mt-4">
              <div className="pointer-events-none absolute inset-x-[0.3125rem] inset-y-0" aria-hidden>
                <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 bg-muted" />
                <span className="absolute top-1/2 left-0 h-1.5 -translate-y-1/2 bg-line" style={{ width: share(clock.time) }} />
                {moments.map((m) => (
                  <span key={m.key} className={cn("absolute top-1/2 -translate-x-1/2 -translate-y-1/2", m.number ? "h-4.5 w-1" : "size-3 rotate-45")} style={{ left: share(m.at), background: m.color }} />
                ))}
              </div>
              <input
                type="range"
                min={0}
                max={last + TAIL}
                step={500}
                value={clock.time}
                onChange={(e) => seek(Number(e.target.value))}
                aria-label="Time in the round"
                aria-valuetext={`${seconds(clock.time)}, ${plural(shown.length, "kill")} so far`}
                className="scrub relative block w-full"
              />
            </div>
            <div className="tabular flex justify-between text-xs text-muted-foreground">
              <span>
                {seconds(Math.min(clock.time, last))} of {seconds(last)} after the buy phase
              </span>
            </div>
          </div>
        )}
      </div>
      <MapPlot
        bare
        className="[--map-height:clamp(22rem,41vw,38rem)] phone:[--map-height:min(96vw,38rem)] wide:col-start-2 wide:row-span-2 wide:row-start-1"
        ariaLabel={`Map of round ${round.round_number}: ${plural(kills.length, "kill")}${round.planted ? " and the plant" : ""}. The list has the same events.`}
        points={points}
        bounds={bounds}
        outline={outline}
        sites={sites}
        callouts={callouts}
        showLines
        overlay={overlay}
      />
      <div className="min-w-0">
        {moments.length ? (
          <ol className="border-b border-border">
            {moments.map((m) => (
              <li key={m.key} className="border-t border-border">
                <button
                  type="button"
                  onClick={() => seek(m.at)}
                  onMouseEnter={() => m.number && setMarked(m.key)}
                  onMouseLeave={() => setMarked(null)}
                  onFocus={() => m.number && setMarked(m.key)}
                  onBlur={() => setMarked(null)}
                  className={cn(
                    "grid min-h-10 w-full grid-cols-[3.25rem_1.5rem_minmax(0,1fr)] items-center gap-x-3 px-1 py-1.5 text-left text-[0.9375rem] leading-tight hover:bg-card focus-visible:-outline-offset-3 min-[600px]:grid-cols-[3.25rem_1.5rem_auto_minmax(0,1fr)]",
                    m.at > clock.time && "opacity-35",
                    m.key === newest && "bg-card",
                  )}
                >
                  <span className="tabular text-sm text-muted-foreground">{seconds(m.at)}</span>
                  <span className="type-figure grid size-6 place-items-center text-base text-ink" style={{ background: m.color }} aria-hidden>
                    {m.number ?? <Bomb className="size-4" strokeWidth={2.4} />}
                  </span>
                  <span>{m.content}</span>
                  {m.notes && <span className="text-xs text-muted-foreground max-[599px]:col-start-3 min-[600px]:text-right">{m.notes}</span>}
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-6 text-sm text-muted-foreground">No kill is logged for this round.</p>
        )}
        <div className={cn("px-1 py-3 text-[0.9375rem]", running && "opacity-35")}>{end}</div>
      </div>
    </div>
  );
}
