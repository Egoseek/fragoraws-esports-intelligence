import { Suspense } from "react";
import { ApiStatus } from "./api-status";
import { MobileNav } from "./mobile-nav";
import { ScopeBar, ScopeBarSkeleton } from "./scope-bar";

export function Header() {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur-md">
      <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 lg:px-6">
        <MobileNav />
        <div className="min-w-0 flex-1">
          <Suspense fallback={<ScopeBarSkeleton />}>
            <ScopeBar />
          </Suspense>
        </div>
        <Suspense fallback={<span className="h-8 w-24 rounded-lg ring-1 ring-border" aria-hidden />}>
          <ApiStatus />
        </Suspense>
      </div>
    </header>
  );
}
