export type SeasonalTheme = "christmas" | "new_year" | "halloween" | "spring" | "none";

export const PREVIEWABLE_SEASONS = ["christmas", "new_year", "halloween", "spring"] as const;
export type PreviewableSeason = (typeof PREVIEWABLE_SEASONS)[number];

export function parseSeasonalPreview(raw: string | null | undefined): PreviewableSeason | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase().replace(/-/g, "_");
  if (
    normalized === "christmas" ||
    normalized === "new_year" ||
    normalized === "halloween" ||
    normalized === "spring"
  ) {
    return normalized;
  }
  return null;
}

/**
 * Resolves the active seasonal decoration theme for a given calendar date.
 *
 * Periods:
 * - Christmas: Dec 1 – Dec 29
 * - New Year:  Dec 30 – Jan 6
 * - Spring:    Mar 20 – Apr 10
 * - Halloween: Oct 24 – Nov 2
 */
export function getActiveSeason(date: Date = new Date()): SeasonalTheme {
  const month = date.getMonth(); // 0-indexed: 0 = Jan, 11 = Dec
  const day = date.getDate();

  if (month === 11 && day >= 1 && day <= 29) {
    return "christmas";
  }

  if ((month === 11 && day >= 30) || (month === 0 && day <= 6)) {
    return "new_year";
  }

  if ((month === 2 && day >= 20) || (month === 3 && day <= 10)) {
    return "spring";
  }

  if ((month === 9 && day >= 24) || (month === 10 && day <= 2)) {
    return "halloween";
  }

  return "none";
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
