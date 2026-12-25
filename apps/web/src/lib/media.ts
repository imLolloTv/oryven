import type { LibraryStatus, MediaType } from "@oryven/shared";
import type { TranslationKey } from "../i18n/I18nContext.tsx";

export const LIBRARY_STATUS_I18N_KEY: Record<LibraryStatus, TranslationKey> = {
  planned: "common.planned",
  in_progress: "common.inProgress",
  completed: "common.completed",
  paused: "common.onHold",
  dropped: "common.dropped",
};

export const TMDB_STATUS_I18N_KEY: Record<string, TranslationKey> = {
  "returning series": "detail.tmdbStatusReturningSeries",
  ended: "detail.tmdbStatusEnded",
  canceled: "detail.tmdbStatusCanceled",
  "in production": "detail.tmdbStatusInProduction",
  planned: "detail.tmdbStatusPlanned",
  pilot: "detail.tmdbStatusPilot",
  released: "detail.tmdbStatusReleased",
  "post production": "detail.tmdbStatusPostProduction",
  rumored: "detail.tmdbStatusRumored",
};

export function formatEpisodeCode(seasonNumber: number, episodeNumber: number): string {
  return `S${String(seasonNumber).padStart(2, "0")}E${String(episodeNumber).padStart(2, "0")}`;
}

export function mediaDetailPath(mediaItemId: string, mediaType?: MediaType | null): string {
  return mediaType === "tv_show" ? `/tv/${mediaItemId}` : `/movies/${mediaItemId}`;
}

export function normalizeDisplayMediaType(mediaType?: MediaType | null): "movie" | "tv_show" {
  return mediaType === "tv_show" ? "tv_show" : "movie";
}

export const LIBRARY_STATUS_OPTIONS: readonly { value: LibraryStatus; label: string }[] = [
  { value: "planned", label: "Planned" },
  { value: "in_progress", label: "Watching" },
  { value: "completed", label: "Completed" },
  { value: "paused", label: "Paused" },
  { value: "dropped", label: "Dropped" },
];

export const LIBRARY_STATUS_LABELS: Record<LibraryStatus, string> = {
  planned: "Planned",
  in_progress: "Watching",
  completed: "Completed",
  paused: "Paused",
  dropped: "Dropped",
};

export const LIBRARY_STATUS_BADGE: Record<
  LibraryStatus,
  "neutral" | "violet" | "success" | "warning" | "danger"
> = {
  planned: "neutral",
  in_progress: "violet",
  completed: "success",
  paused: "warning",
  dropped: "danger",
};

export function formatReleaseYear(releaseDate?: string | null): string | null {
  if (!releaseDate) {
    return null;
  }
  const match = /^(\d{4})/.exec(releaseDate);
  return match?.[1] ?? null;
}

export function formatRuntime(runtimeMinutes?: number | null): string | null {
  if (!runtimeMinutes || runtimeMinutes <= 0) {
    return null;
  }
  const hours = Math.floor(runtimeMinutes / 60);
  const minutes = runtimeMinutes % 60;
  if (hours === 0) {
    return `${minutes}m`;
  }
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

function getActiveDocumentLocale(): string {
  if (typeof document !== "undefined" && document.documentElement?.lang) {
    return document.documentElement.lang;
  }
  return "en";
}

export function formatDisplayDate(value?: string | null, locale?: string): string {
  const activeLocale = locale ?? getActiveDocumentLocale();
  if (!value) {
    return activeLocale.toLowerCase().startsWith("it") ? "Sconosciuta" : "Unknown";
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleDateString(activeLocale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatDisplayDateTime(
  value?: string | null,
  timeKnown = true,
  locale?: string,
): string {
  const activeLocale = locale ?? getActiveDocumentLocale();
  if (!value) {
    return activeLocale.toLowerCase().startsWith("it") ? "Sconosciuta" : "Unknown";
  }
  if (!timeKnown) {
    return formatDisplayDate(value, activeLocale);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  const datePart = parsed.toLocaleDateString(activeLocale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const timePart = parsed.toLocaleTimeString(activeLocale, {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${datePart} · ${timePart}`;
}

export function extractActivitySource(entry: { source?: string | null; notes?: string | null }): {
  source: string | null;
  cleanNotes: string | null;
} {
  const explicit = entry.source?.trim();
  const rawNotes = entry.notes?.trim() ?? "";
  if (explicit) {
    return { source: explicit, cleanNotes: rawNotes || null };
  }
  const match = /^Via ([^·]+?)(?:\s*·\s*(.*))?$/s.exec(rawNotes);
  if (match) {
    const parsedSource = match[1]?.trim() || null;
    const rest = match[2]?.trim() || null;
    return { source: parsedSource, cleanNotes: rest };
  }
  return { source: null, cleanNotes: rawNotes || null };
}

export function toLocalDateInputValue(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function toLocalTimeInputValue(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * Converts a YYYY-MM-DD date string (and optional HH:MM local time) to ISO 8601.
 * When no explicit time is provided, uses 12:00:00Z (neutral noon UTC so the date
 * never shifts across timezones) instead of fabricating the current clock time (#157).
 */
export function localDateInputToIso(dateValue: string, timeValue?: string): string {
  const trimmed = dateValue.trim();
  if (!trimmed) {
    return new Date().toISOString();
  }
  const [year, month, day] = trimmed.split("-").map(Number);
  if (!year || !month || !day) {
    return new Date().toISOString();
  }
  const cleanTime = timeValue?.trim();
  if (cleanTime && /^\d{2}:\d{2}$/.test(cleanTime)) {
    const [hours, minutes] = cleanTime.split(":").map(Number);
    if (
      hours !== undefined &&
      minutes !== undefined &&
      hours >= 0 &&
      hours <= 23 &&
      minutes >= 0 &&
      minutes <= 59
    ) {
      return new Date(year, month - 1, day, hours, minutes, 0).toISOString();
    }
  }
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).toISOString();
}
