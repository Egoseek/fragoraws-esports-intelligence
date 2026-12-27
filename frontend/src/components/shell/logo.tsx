import Link from "next/link";
import { Suspense } from "react";
import { ScopedLink } from "@/components/domain/links";
import { BLUE_WING, GREEN_WINGS, MARK, WHITE_WING } from "@/lib/brand";
import { cn } from "@/lib/utils";

/** The mark and the name of the app. */
export function Logo({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  const link = { href: "/", className: "brand flex shrink-0 items-center gap-2.5", "aria-label": "Cloud9 Esports Intelligence, home" };
  const name = (
    <>
      <span className="brand-mark" aria-hidden>
        <svg viewBox={`0 0 ${MARK.w} ${MARK.h}`}>
          <path d={BLUE_WING} fill="var(--us)" />
          <path d={WHITE_WING} fill="currentcolor" />
          <path d={GREEN_WINGS} fill="var(--lime)" />
        </svg>
      </span>
      <span className={cn("leading-none", className)}>
        <span className="block text-sm leading-[1.05] font-bold [font-stretch:118%]">Cloud9 Esports</span>
        <span className="mt-0.5 block text-xs leading-[1.1] text-muted-foreground">Intelligence</span>
      </span>
    </>
  );
  // The scoped link reads the filters from the address, which is unknown while the page is built ahead of time.
  return (
    <Suspense fallback={<Link {...link}>{name}</Link>}>
      <ScopedLink {...link} onClick={onNavigate}>
        {name}
      </ScopedLink>
    </Suspense>
  );
}
