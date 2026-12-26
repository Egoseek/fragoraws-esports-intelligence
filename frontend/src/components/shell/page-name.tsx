"use client";

import { useOnRoot } from "@/lib/on-root";

/** Tells the styles outside of a page which one is shown. */
export function PageName({ name }: { name: string }) {
  useOnRoot("page", name);
  return null;
}
