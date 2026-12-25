import Link from "next/link";
import { Suspense } from "react";

import { ScopedLink } from "@/components/domain/links";

const LINK = { href: "/", className: "flex items-center gap-2.5", "aria-label": "Cloud9 Esports Intelligence, home" };

/** Wordmark. A simple cloud glyph in the accent color; not an official Cloud9 logo. */
export function Logo({ onNavigate }: { onNavigate?: () => void }) {
  // The scoped link reads the filters from the address, which is unknown while the page is prerendered.
  return (
    <Suspense fallback={<Link {...LINK}><Wordmark /></Link>}>
      <ScopedLink {...LINK} onClick={onNavigate}><Wordmark /></ScopedLink>
    </Suspense>
  );
}

function Wordmark() {
  return (
    <>
      <span className="grid size-8 place-items-center rounded-lg bg-primary/12 ring-1 ring-primary/30">
        <svg viewBox="0 0 24 24" className="size-[18px] text-primary" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 9.3 4.5 4.5 0 0 0 7 18Z" />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span className="text-[13px] font-semibold tracking-tight text-sidebar-foreground">Cloud9 Esports</span>
        <span className="mt-1 text-[10px] font-medium tracking-[0.2em] text-sidebar-foreground/70 uppercase">Intelligence</span>
      </span>
    </>
  );
}
