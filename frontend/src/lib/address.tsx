"use client";

import { useParams, usePathname, useSearchParams } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";

const useShown = () => ({ path: usePathname(), search: useSearchParams(), ids: useParams() });
type Address = ReturnType<typeof useShown>;
const Own = createContext<Address | null>(null);

/**
 * Each page keeps its own address. Next.js keeps the last pages hidden in the document, so that "back" shows them as
 * they were, but it tells all of them the address of the page that is shown. With that, a hidden page would load and
 * draw the numbers of another team while the new page opens, and "back" would find it changed.
 */
export function OwnAddress({ children }: { children: ReactNode }) {
  const shown = useShown();
  const [own, setOwn] = useState(shown);
  if (shown.path === own.path && shown.search !== own.search) setOwn(shown);
  return <Own value={own}>{children}</Own>;
}

/** The address of the page that this stands on. Outside of the pages, in the menu bar and the search: of the shown page. */
export function useWhere(): Address {
  const shown = useShown();
  return useContext(Own) ?? shown;
}

/**
 * The id in the address of a page: "79" in /teams/79 (app/teams/[teamId]). Views read it here, in the browser, and not
 * from their page: a page that waits for its address on the server would open with an empty board first.
 */
export function useAddress(part: string): string {
  const value = useWhere().ids[part];
  return decodeURIComponent(typeof value === "string" ? value : "");
}
