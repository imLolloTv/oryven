export const TMDB_ATTRIBUTION_TEXT =
  "This product uses the TMDB API but is not endorsed or certified by TMDB." as const;

/**
 * Returns true if a YYYY-MM-DD (or ISO) date string is strictly in the future
 * relative to today (UTC date). Returns false for null, empty, or invalid dates
 * so unknown release/air dates are never falsely classified as upcoming.
 */
export function isDateInFuture(dateStr: string | null | undefined, todayIso?: string): boolean {
  if (!dateStr) return false;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(dateStr.trim());
  if (!match?.[1]) return false;
  const today = todayIso ?? new Date().toISOString().slice(0, 10);
  return match[1] > today;
}
