"use client";

import { FlaskConical } from "lucide-react";
import { useStatus } from "@/lib/queries";

/** Stays on every page while the database holds the fictional sample, so nobody can take it for real results. */
export function SampleBanner() {
  const { data } = useStatus();
  if (!data?.sample_data) return null;
  return (
    <div role="note" className="flex items-center justify-center gap-2 bg-warn px-4 py-1.5 text-center text-sm font-semibold text-ink">
      <FlaskConical className="size-4 shrink-0" aria-hidden />
      Sample data: fictional teams, players and results. Not GRID data.
    </div>
  );
}

/** Where the numbers come from. */
export function DataNote() {
  const { data } = useStatus();
  return (
    <>
      {data?.sample_data ? "Data: fictional sample made by this project." : "Data: GRID esports feed (hackathon license, stays on this PC)."} Unofficial project, not affiliated with Riot Games.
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
    </footer>
  );
}
