"use client";

import { useEffect, useRef } from "react";
import { useCalm } from "@/lib/calm";
import { FILM, FILMS, PART } from "@/lib/robot/film";
import type { Robot } from "@/lib/robot/robot";

const percent = (part: number, all: number) => `${(part / all) * 100}%`;
const WORDS = { left: percent(PART.x, FILM.w), top: percent(PART.y, FILM.h), width: percent(PART.w, FILM.w), height: percent(PART.h, FILM.h) };

/**
 * The analyst between the two emblems: its films, two pictures for the time without a film, and a canvas for the words
 * in its eyes and on its chest. All of them have the same size, so the words always lie on the right place. It is only
 * a picture: the page says the same in words.
 */
export function RobotFilm({ robot }: { robot: Robot }) {
  const box = useRef<HTMLDivElement>(null);
  const calm = useCalm();
  useEffect(() => robot.attach(box.current!, calm), [robot, calm]);
  return (
    <div className="robot no-print" aria-hidden>
      <div className="robot-film" ref={box} data-part="robot">
        <i data-robot="rest" />
        <i data-robot="hold" />
        {FILMS.map((film) => (
          <video key={film} data-robot={film} width={FILM.w} height={FILM.h} muted playsInline loop={film !== "performance"} preload="none" tabIndex={-1} disablePictureInPicture disableRemotePlayback />
        ))}
        <canvas data-robot="words" style={WORDS} />
      </div>
    </div>
  );
}
