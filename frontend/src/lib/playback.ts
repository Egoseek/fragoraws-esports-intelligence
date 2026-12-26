"use client";

import { useEffect, useState } from "react";

/**
 * A clock from 0 to `end` (milliseconds) that can be played, stopped and moved. At rest it stands at the end, where
 * everything is visible. It plays from `start`, and with `autoPlay` it does so by itself. `speed` is how much faster
 * than real time it runs.
 */
export function usePlayback(end: number, speed: number, { start = 0, autoPlay = false }: { start?: number; autoPlay?: boolean } = {}) {
  const [time, setTime] = useState(autoPlay ? start : end);
  const [playing, setPlaying] = useState(autoPlay);
  if (playing && time >= end) setPlaying(false);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      // After a pause of the browser, such as another tab in front, go on from where it was.
      const step = Math.min(100, now - last) * speed;
      last = now;
      setTime((t) => Math.min(end, t + step));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, end, speed]);

  return {
    time,
    playing,
    toggle: () => {
      if (!playing && time >= end) setTime(start);
      setPlaying(!playing);
    },
    seek: (t: number) => {
      setPlaying(false);
      setTime(Math.max(0, Math.min(end, t)));
    },
  };
}
