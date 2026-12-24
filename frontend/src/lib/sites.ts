/** Copy explaining where bomb-site and zone labels come from. GRID labels neither. */

export type LabelSource = "callout" | "positional" | null | undefined;

export function siteNote(source: LabelSource) {
  return source === "callout"
    ? "GRID does not label bomb sites. Sites are clusters of plant positions, each named after the nearest public site callout (valorant-api.com). On every map the clusters matched the official sites one-to-one."
    : "GRID does not label bomb sites. Sites are clusters of plant positions; labels S1–S3 are positional, not official A/B/C names.";
}

export const ZONE_NOTE =
  "Zone = the nearest public map callout (valorant-api.com) to the position. Callouts are points, not drawn areas, so a position near a boundary can land in the neighbouring zone.";

export function siteShort(source: LabelSource) {
  return source === "callout" ? "site named from nearest public callout" : "inferred site (positional label)";
}
