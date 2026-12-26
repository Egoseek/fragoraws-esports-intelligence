/** Until the New Year in the time zone of the reader. In January it has just begun, and nothing is counted. */
export type NewYear = { year: number; begun: true } | { year: number; begun: false; days: number; hours: number; minutes: number; seconds: number };

export function newYear(now: Date): NewYear {
  if (now.getMonth() === 0) return { year: now.getFullYear(), begun: true };
  const year = now.getFullYear() + 1;
  const left = Math.max(0, Math.ceil((new Date(year, 0, 1).getTime() - now.getTime()) / 1000));
  return { year, begun: false, days: Math.floor(left / 86400), hours: Math.floor(left / 3600) % 24, minutes: Math.floor(left / 60) % 60, seconds: left % 60 };
}
