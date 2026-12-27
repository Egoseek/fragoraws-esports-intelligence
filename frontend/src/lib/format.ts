/** Formatting helpers. Every helper renders missing values as an en dash, never as 0. */

export const DASH = "–";

export function pct(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || Number.isNaN(v)) return DASH;
  return `${(v * 100).toFixed(digits)}%`;
}

export function num(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || Number.isNaN(v)) return DASH;
  return v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** A difference between two rates in percentage points, without the unit: 0.107 is "10.7". */
export function points(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return DASH;
  return (v * 100).toFixed(1);
}

export function compact(v: number | null | undefined): string {
  if (v === null || v === undefined) return DASH;
  return Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(v);
}

export function date(v: string | null | undefined): string {
  if (!v) return DASH;
  return new Date(v).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

/** The day on which something was done in this app (a report, a data import), in the time zone of the reader. */
export function localDate(v: string | null | undefined): string {
  if (!v) return DASH;
  return new Date(v).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

export function shortDate(v: string | null | undefined): string {
  if (!v) return DASH;
  return new Date(v).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** "Apr 2025": as short as a day, for a result of an earlier year. */
export function monthYear(v: string | null | undefined): string {
  if (!v) return DASH;
  return new Date(v).toLocaleDateString("en-US", { year: "numeric", month: "short", timeZone: "UTC" });
}

export function seconds(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return DASH;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function duration(s: number | null | undefined): string {
  if (!s) return DASH;
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

export function title(s: string | null | undefined): string {
  if (!s) return DASH;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** GRID map ids are lower-case ("haven"). */
export const mapName = title;

const ABILITY_FIX: Record<string, string> = {};

/** GRID ability / weapon ids: "updraft", "tail-wind", "fakeout" -> readable. */
export function prettyId(s: string | null | undefined): string {
  if (!s) return DASH;
  if (ABILITY_FIX[s]) return ABILITY_FIX[s];
  return s
    .split(/[-_]/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

export function side(s: string | null | undefined): string {
  if (s === "attacker") return "Attack";
  if (s === "defender") return "Defense";
  return DASH;
}

export function winType(s: string | null | undefined): string {
  const m: Record<string, string> = {
    opponentEliminated: "Elimination",
    bombExploded: "Spike detonated",
    bombDefused: "Spike defused",
    timeExpired: "Time expired",
    surrender: "Surrender",
  };
  return s ? (m[s] ?? prettyId(s)) : DASH;
}

export function buyType(s: string | null | undefined): string {
  const m: Record<string, string> = { pistol: "Pistol", eco: "Eco", "semi-eco": "Semi-eco", "semi-buy": "Semi-buy", "full-buy": "Full buy" };
  return s ? (m[s] ?? s) : DASH;
}

export function plural(n: number, word: string, pluralWord = `${word}s`) {
  return `${n.toLocaleString("en-US")} ${n === 1 ? word : pluralWord}`;
}

/** "Haven, Lotus and Split" */
export function listOf(names: readonly string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
}
