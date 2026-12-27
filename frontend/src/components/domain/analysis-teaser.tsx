"use client";

import { ArrowRight, ShieldHalf } from "lucide-react";
import { useEffect, useRef } from "react";
import { useCalm } from "@/lib/calm";
import { useOpening } from "@/lib/opening";
import { ScopedLink } from "./links";
import { REPORT_KINDS } from "./report-kinds";

/** A team without a name, and the data that streams from it to the robot. */
const Side = ({ side }: { side: "us" | "them" }) => (
  <span className="teaser-side" data-side={side}>
    <span className="teaser-plate">
      <ShieldHalf strokeWidth={2.4} />
    </span>
    <span className="teaser-stream">
      <i />
      <i />
      <i />
    </span>
  </span>
);

/**
 * The robot of the analysis. It has no work here, so it waits: it weighs the data of both teams in its hands, and looks
 * at the reader. The film plays only while somebody can see it, and its first picture stands there before that.
 */
function WaitingRobot() {
  const film = useRef<HTMLVideoElement>(null);
  const calm = useCalm();
  useEffect(() => {
    const video = film.current;
    if (!video) return;
    const view = new IntersectionObserver((told) => {
      // A browser that plays nothing by itself shows the picture.
      if (told[told.length - 1].isIntersecting) video.play().catch(() => undefined);
      else video.pause();
    });
    view.observe(video);
    return () => view.disconnect();
  }, [calm]);
  return (
    <span className="teaser-robot">
      {!calm && <video ref={film} src="/robot/teaser.mp4" width={840} height={400} muted loop playsInline preload="none" tabIndex={-1} disablePictureInPicture disableRemotePlayback />}
    </span>
  );
}

/**
 * The way to the analysis on the start page: a small picture of what happens there, and the reports that open the same
 * way. No team is filled in: the reader chooses.
 */
export function AnalysisTeaser() {
  const ref = useRef<HTMLElement>(null);
  useOpening(ref);
  return (
    <section ref={ref} className="teaser no-print" aria-label="AI match analysis and AI reports">
      <ScopedLink href="/analysis" className="teaser-main">
        <span className="teaser-picture" aria-hidden>
          <Side side="us" />
          <WaitingRobot />
          <Side side="them" />
        </span>
        <span className="min-w-0">
          <span className="type-wide block text-[clamp(1.125rem,1.5vw,1.625rem)] leading-tight">AI match analysis</span>
          <span className="mt-1 block text-sm text-pretty text-muted-foreground">
            Choose any two teams and watch how they are compared: every round, ten situations, players, maps, form and 10,000 simulated matches. The four AI reports open with a live analysis too.
          </span>
        </span>
        <span className="machine-button">
          Choose teams <ArrowRight className="size-4" strokeWidth={2.6} aria-hidden />
        </span>
      </ScopedLink>
      <ul className="teaser-reports" aria-label="AI reports">
        {REPORT_KINDS.map(({ kind, icon: Icon, name, about }) => (
          <li key={kind}>
            <ScopedLink href={`/assistant?kind=${kind}`}>
              <Icon className="size-4.5" aria-hidden />
              <span className="min-w-0">
                <b>
                  {name} <ArrowRight className="size-3.5" strokeWidth={2.6} aria-hidden />
                </b>
                <span className="teaser-about">{about}</span>
              </span>
            </ScopedLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
