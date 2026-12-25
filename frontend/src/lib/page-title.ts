"use client";

import { useEffect } from "react";

/**
 * Puts the loaded subject (a team, player, map or match) into the browser title. Its name comes
 * from the API, so the server can only send the page's general title.
 */
export function usePageTitle(name: string | null | undefined) {
  useEffect(() => {
    if (name) document.title = `${name} · Cloud9 Esports Intelligence`;
  }, [name]);
}
