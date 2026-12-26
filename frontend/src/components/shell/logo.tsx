import Link from "next/link";
import { Suspense } from "react";
import { ScopedLink } from "@/components/domain/links";
import { cn } from "@/lib/utils";

/** The name of the app. Its mark is a small board, not an official Cloud9 logo. */
export function Logo({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  const link = { href: "/", className: "flex shrink-0 items-center gap-2.5", "aria-label": "Cloud9 Esports Intelligence, home" };
  const name = (
    <>
      <span className="brand-mark" aria-hidden>
        <i />
        <i />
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
