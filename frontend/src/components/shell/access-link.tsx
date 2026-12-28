"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { rememberCode } from "@/lib/access";

/**
 * A link with ?access=… opens the AI of the public demo. The code leaves the address at once, so that nobody passes it
 * on with the link of a page.
 */
export function AccessLink() {
  const code = useSearchParams().get("access")?.trim();
  useEffect(() => {
    if (!code) return;
    rememberCode(code);
    const address = new URL(window.location.href);
    address.searchParams.delete("access");
    window.history.replaceState(null, "", address);
  }, [code]);
  return null;
}
