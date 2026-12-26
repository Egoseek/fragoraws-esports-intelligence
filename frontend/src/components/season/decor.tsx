"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useCalm } from "@/lib/calm";
import { newYear, type NewYear } from "@/lib/season/clock";
import type { Style } from "@/lib/season/names";
import { runSeason, standSeason } from "@/lib/season/run";
import { lastSwitch } from "@/lib/season/store";

/** The board of the first page stands after this time. */
const OPENED = 900;

/** What falls over the page, and what lies on the upper edge of the board. */
export default function Decor({ style }: { style: Style }) {
  const sky = useRef<HTMLCanvasElement>(null);
  const edge = useRef<HTMLCanvasElement>(null);
  const running = useRef<ReturnType<typeof runSeason>>(undefined);
  const calm = useCalm();
  const path = usePathname();

  useEffect(() => {
    if (!sky.current || !edge.current) return;
    if (calm) return standSeason({ style, edge: edge.current }).stop;
    const [air, strip, last] = [sky.current, edge.current, lastSwitch()];
    const switched = last && performance.now() - last.at < 1500 ? last : undefined;
    const start = () => void (running.current = runSeason({ style, sky: air, edge: strip, switched }));
    // When the app opens, the two halves of the board come first.
    const timer = window.setTimeout(start, switched ? 0 : Math.max(0, OPENED - performance.now()));
    return () => {
      window.clearTimeout(timer);
      running.current?.stop();
      running.current = undefined;
    };
  }, [style, calm]);

  // Not on the first page, which was there before.
  const first = useRef(path);
  useEffect(() => {
    if (first.current === path) return;
    first.current = path;
    running.current?.opened();
  }, [path]);

  return (
    <>
      <div className="season-edge">
        {style === "new-year" && (
          <>
            <i className="season-gold" aria-hidden />
            <Clock onMidnight={() => running.current?.show(40)} />
          </>
        )}
        {/* A new canvas for every style: each has its own way to draw. */}
        <canvas key={style} ref={edge} aria-hidden />
      </div>
      <canvas key={`${style} sky`} ref={sky} className="season-sky" aria-hidden />
    </>
  );
}

const two = (v: number) => String(v).padStart(2, "0");

/** The time until the New Year hangs between the two halves, like the clock of a game. */
function Clock({ onMidnight }: { onMidnight: () => void }) {
  const [now, setNow] = useState<NewYear>(() => newYear(new Date()));
  const midnight = useRef(onMidnight);
  useEffect(() => {
    midnight.current = onMidnight;
  });
  useEffect(() => {
    let timer = 0;
    let begun = newYear(new Date()).begun;
    const tick = () => {
      const next = newYear(new Date());
      setNow(next);
      if (next.begun && !begun) midnight.current();
      begun = next.begun;
      // At the change of the second.
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="season-clock" role="timer" aria-label={now.begun ? `Happy New Year ${now.year}` : `${now.days} days until ${now.year}`}>
      <b>{now.year}</b>
      <span>
        {now.begun ? (
          "Happy New Year"
        ) : (
          <>
            {now.days > 0 && <i>{now.days}d</i>} {two(now.hours)}:{two(now.minutes)}:{two(now.seconds)}
          </>
        )}
      </span>
    </div>
  );
}
