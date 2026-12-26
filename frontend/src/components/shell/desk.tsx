import { Suspense, type ReactNode } from "react";
import { Board, type BoardSize, type HalfProps } from "@/components/kit/board";
import { SectionNav } from "@/components/kit/sections";
import { LoadingBlock } from "@/components/kit/states";
import { cn } from "@/lib/utils";
import { ScopeBar, ScopeBarSkeleton } from "./scope-bar";

/** The strip under the board: the parts of the page on the left, which matches are counted on the right. It stays at the top. */
export function Desk() {
  return (
    <div className="no-print sticky top-(--bug) z-29 flex h-[calc(var(--desk)+1px)] border-b border-border bg-card text-sm text-muted-foreground">
      <SectionNav className="flex-1 pl-(--m)" />
      <Suspense fallback={<ScopeBarSkeleton />}>
        <ScopeBar />
      </Suspense>
    </div>
  );
}

/** The content of a page below its board and strip. */
export function PageBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("px-(--m) pb-[clamp(3rem,5vw,5.25rem)] print:p-0", className)}>{children}</div>;
}

/** What stands on the screen until the page knows its address and its first numbers: the empty board and the strip. */
export function PageLoading({ title, size, left, right }: { title: string; size?: BoardSize; left: HalfProps["tone"] | HalfProps; right: HalfProps["tone"] | HalfProps }) {
  const half = (of: HalfProps["tone"] | HalfProps) => (typeof of === "string" ? { tone: of } : of);
  return (
    <>
      <Board loading label="Loading" title={title} size={size} left={half(left)} right={half(right)} />
      <Desk />
      <PageBody className="pt-[clamp(1.5rem,2.5vw,2.75rem)]">
        <LoadingBlock rows={12} />
      </PageBody>
    </>
  );
}
