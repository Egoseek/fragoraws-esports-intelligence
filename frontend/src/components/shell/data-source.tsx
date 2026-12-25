"use client";

import { FlaskConical } from "lucide-react";
import { useStatus } from "@/lib/queries";

/** Stays on every page while the database holds the fictional sample, so nobody can take it for real results. */
export function SampleBanner() {
  const { data } = useStatus();
  if (!data?.sample_data) return null;
  return (
    <div role="note" className="flex items-center justify-center gap-2 border-b border-warn/30 bg-warn/10 px-4 py-1.5 text-center text-xs font-medium text-warn">
      <FlaskConical className="size-3.5 shrink-0" aria-hidden />
      Sample data: fictional teams, players and results. Not GRID data.
    </div>
  );
}

/** Where the numbers come from, in the sidebar. */
export function DataNote() {
  const { data } = useStatus();
  return (
    <>
      {data?.sample_data ? "Data: fictional sample made by this project." : "Data: GRID esports feed (hackathon license, stays on this PC)."} Unofficial project, not affiliated with Riot Games.
    </>
  );
}
