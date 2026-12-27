"use client";

import { FlaskConical } from "lucide-react";
import { APP } from "@/lib/brand";
import { PUBLIC_DEMO } from "@/lib/demo";
import { useStatus } from "@/lib/queries";

/** The demo knows it before the first answer of the API. */
const useIsSample = () => useStatus().data?.sample_data || PUBLIC_DEMO;

/** Stays on every page while the matches are fictional, so nobody can take them for real results. */
export function SampleBanner() {
  if (!useIsSample()) return null;
  return (
    <div role="note" className="flex items-center justify-center gap-2 bg-warn px-4 py-1.5 text-center text-sm font-semibold text-ink">
      <FlaskConical className="size-4 shrink-0" aria-hidden />
      {PUBLIC_DEMO ? "Public demo: all teams, players and results are invented. The real match data may not be published." : "Sample data: fictional teams, players and results. Not GRID data."}
    </div>
  );
}

/** Where the numbers come from. */
export function DataNote() {
  return (
    <>
      {useIsSample() ? "Data: fictional sample made by this project." : "Data: GRID esports feed (hackathon license, stays on this PC)."} Independent hackathon entry, not affiliated with Cloud9, GRID or Riot Games.
    </>
  );
}

export function Footer() {
  return (
    <footer className="site-footer no-print mt-auto grid gap-x-(--g) gap-y-2 border-t border-border px-(--m) pt-5 pb-9 text-xs text-pretty text-faint wide:grid-cols-2">
      <p>
        <DataNote />
      </p>
      <p>Map outlines are drawn from logged positions, not game art. Rates count rounds or maps, and the count stands next to every rate.</p>
      {/* The words are given by Riot Games, for every project that uses its games. */}
      <p className="wide:col-span-2">
        {APP} isn&apos;t endorsed by Riot Games and doesn&apos;t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated
        properties are trademarks or registered trademarks of Riot Games, Inc.
      </p>
    </footer>
  );
}
