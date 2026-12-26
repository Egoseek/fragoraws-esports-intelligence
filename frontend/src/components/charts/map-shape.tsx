"use client";

import type { ReactNode, SVGProps } from "react";
import { useOutlines, type Outline } from "@/lib/outlines";
import { cn } from "@/lib/utils";

/** Room around the outline, in drawing units, so that lines and marks at the edge are not cut off. */
const PAD = 24;

/**
 * The outline of a map from above, drawn from logged positions. `children` are drawn on top of it in the
 * units of the outline, e.g. marks on its sites. Without a `label` it is decoration for screen readers.
 */
export function MapShape({
  outline,
  label,
  children,
  className,
  pathProps,
  pad = PAD,
}: {
  outline: Outline;
  label?: string;
  children?: ReactNode;
  className?: string;
  pathProps?: SVGProps<SVGPathElement>;
  pad?: number;
}) {
  return (
    <svg
      viewBox={`${-pad} ${-pad} ${outline.width + 2 * pad} ${outline.height + 2 * pad}`}
      className={cn("map-shape block", className)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <path d={outline.path} fillRule="evenodd" strokeLinejoin="round" vectorEffect="non-scaling-stroke" {...pathProps} />
      {children}
    </svg>
  );
}

/**
 * A map by its name, as a quiet picture next to it: `<MapSilhouette map="haven" className="h-10 w-13" />`. It has the
 * color "shape", another text color in `className` replaces it. The place stays empty for a map without an outline.
 */
export function MapSilhouette({ map, className }: { map: string; className?: string }) {
  const outline = useOutlines().get(map);
  return (
    <span className={cn("block shrink-0 text-shape", className)} aria-hidden>
      {outline && <MapShape outline={outline} pad={0} className="size-full fill-current" />}
    </span>
  );
}
