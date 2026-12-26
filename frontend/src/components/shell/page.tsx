import { Suspense, ViewTransition, type ReactNode } from "react";
import { OwnAddress } from "@/lib/address";
import { PageName } from "./page-name";

/**
 * Wraps every page, so that all of them open in the same way: the two halves of the new board close over the old one,
 * and the content below comes up. The motion is in src/app/motion.css. `loading` stands there until the page knows
 * its address.
 */
export function Page({ name = "page", loading, children }: { /** For the styles outside of the page, see useOnRoot. */ name?: string; loading: ReactNode; children: ReactNode }) {
  return (
    <ViewTransition enter="page" exit="page" default="none">
      <PageName name={name} />
      <Suspense fallback={loading}>
        <OwnAddress>{children}</OwnAddress>
      </Suspense>
    </ViewTransition>
  );
}
