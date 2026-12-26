import type {
  StatisticsComparison,
  StatisticsRange,
  StatisticsTimeOfDayBucket,
  StatisticsUnknownDateBucket,
} from "@oryven/shared";

const DAY_MS = 86_400_000;

export interface StatisticsWindow {
  range: string;
  from: Date | null;
  to: Date | null;
  previousFrom: Date | null;
  previousTo: Date | null;
}

export function resolveStatisticsWindow(params: {
  year?: number;
  range?: StatisticsRange;
  from?: string;
  to?: string;
  now?: Date;
}): StatisticsWindow {
  const now = params.now ?? new Date();

  if (params.range === "custom" && params.from && params.to) {
    const start = new Date(`${params.from}T00:00:00.000Z`);
    const end = new Date(`${params.to}T23:59:59.999Z`);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && start <= end) {
      const spanMs = end.getTime() - start.getTime() + 1;
      const previousTo = new Date(start.getTime() - 1);
      const previousFrom = new Date(previousTo.getTime() - spanMs + 1);
      return { range: "custom", from: start, to: end, previousFrom, previousTo };
    }
  }

  const presetDays: Record<string, number> = {
    "7d": 7,
    "30d": 30,
    "90d": 90,
    "365d": 365,
  };
  if (params.range && params.range in presetDays) {
    const days = presetDays[params.range] ?? 30;
    const end = new Date(now);
    const start = new Date(end.getTime() - days * DAY_MS);
    const previousTo = new Date(start.getTime() - 1);
    const previousFrom = new Date(previousTo.getTime() - days * DAY_MS + 1);
    return { range: params.range, from: start, to: end, previousFrom, previousTo };
  }

  if (params.year) {
    const start = new Date(Date.UTC(params.year, 0, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(params.year, 11, 31, 23, 59, 59, 999));
    const previousFrom = new Date(Date.UTC(params.year - 1, 0, 1, 0, 0, 0, 0));
    const previousTo = new Date(Date.UTC(params.year - 1, 11, 31, 23, 59, 59, 999));
    return { range: `year:${params.year}`, from: start, to: end, previousFrom, previousTo };
  }

  return { range: "all", from: null, to: null, previousFrom: null, previousTo: null };
}

export interface AnalyticsActivityEvent {
  mediaItemId: string;
  title: string;
  mediaType: string;
  posterUrl: string | null;
  watchedAt: Date | null;
  isRewatch: boolean;
  minutes: number;
  isEpisode: boolean;
}

export function resolveSafeTimeZone(raw?: string | null): string {
  const candidate = raw?.trim();
  if (!candidate) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate });
    return candidate;
  } catch {
    return "UTC";
  }
}

export function formatDateKeyInTimeZone(date: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fall back to UTC
  }
  return date.toISOString().slice(0, 10);
}

export function formatMonthKeyInTimeZone(date: Date, timeZone: string): string {
  return formatDateKeyInTimeZone(date, timeZone).slice(0, 7);
}

export function getHourInTimeZone(date: Date, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const h = Number.parseInt(parts.find((p) => p.type === "hour")?.value ?? "", 10);
    if (Number.isFinite(h)) return h === 24 ? 0 : h;
  } catch {
    // Fall back to UTC
  }
  return date.getUTCHours();
}

export function computeTimeOfDayDistribution(
  events: readonly AnalyticsActivityEvent[],
  timeZone = "UTC",
): StatisticsTimeOfDayBucket[] {
  const buckets: StatisticsTimeOfDayBucket[] = [
    { bucket: "night", label: "Night", hourRange: "00:00–05:59", watches: 0, minutes: 0 },
    { bucket: "morning", label: "Morning", hourRange: "06:00–11:59", watches: 0, minutes: 0 },
    { bucket: "afternoon", label: "Afternoon", hourRange: "12:00–17:59", watches: 0, minutes: 0 },
    { bucket: "evening", label: "Evening", hourRange: "18:00–23:59", watches: 0, minutes: 0 },
  ];

  for (const ev of events) {
    if (!ev.watchedAt) continue;
    const hour = getHourInTimeZone(ev.watchedAt, timeZone);
    const idx = hour < 6 ? 0 : hour < 12 ? 1 : hour < 18 ? 2 : 3;
    const bucket = buckets[idx];
    if (bucket) {
      bucket.watches += 1;
      bucket.minutes += ev.minutes;
    }
  }

  return buckets;
}

function computeDeltaPct(current: number, previous: number): number | null {
  if (previous === 0) {
    return current === 0 ? 0 : null;
  }
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function computePeriodComparison(params: {
  currentEvents: readonly AnalyticsActivityEvent[];
  previousEvents: readonly AnalyticsActivityEvent[];
  previousFrom: Date;
  previousTo: Date;
}): StatisticsComparison {
  const currentWatches = params.currentEvents.length;
  const currentMinutes = params.currentEvents.reduce((sum, e) => sum + e.minutes, 0);

  let prevWatches = 0;
  let prevMinutes = 0;
  let prevMovieWatches = 0;
  let prevEpisodeWatches = 0;
  let prevRewatches = 0;

  for (const ev of params.previousEvents) {
    prevWatches += 1;
    prevMinutes += ev.minutes;
    if (ev.isEpisode) {
      prevEpisodeWatches += 1;
    } else {
      prevMovieWatches += 1;
    }
    if (ev.isRewatch) {
      prevRewatches += 1;
    }
  }

  return {
    previousFrom: params.previousFrom.toISOString().slice(0, 10),
    previousTo: params.previousTo.toISOString().slice(0, 10),
    totalWatches: prevWatches,
    totalMinutes: prevMinutes,
    movieWatches: prevMovieWatches,
    episodeWatches: prevEpisodeWatches,
    rewatches: prevRewatches,
    deltaWatchesPct: computeDeltaPct(currentWatches, prevWatches),
    deltaMinutesPct: computeDeltaPct(currentMinutes, prevMinutes),
  };
}

export function partitionActivitiesByWindow<T extends { watchedAt: Date | null }>(
  activities: readonly T[],
  window: Pick<StatisticsWindow, "from" | "to">,
): { scoped: T[]; unknownDate: T[] } {
  const unknownDate = activities.filter((row) => row.watchedAt === null);
  const { from, to } = window;
  const scoped =
    from && to
      ? activities.filter(
          (row) => row.watchedAt !== null && row.watchedAt >= from && row.watchedAt <= to,
        )
      : [...activities];
  return { scoped, unknownDate };
}

export function computeUnknownDateBucket(
  unknownEvents: readonly Pick<AnalyticsActivityEvent, "isEpisode" | "isRewatch" | "minutes">[],
): StatisticsUnknownDateBucket {
  let movieWatches = 0;
  let episodeWatches = 0;
  let rewatches = 0;
  let minutes = 0;

  for (const ev of unknownEvents) {
    minutes += ev.minutes;
    if (ev.isRewatch) rewatches += 1;
    if (ev.isEpisode) {
      episodeWatches += 1;
    } else {
      movieWatches += 1;
    }
  }

  return {
    watches: unknownEvents.length,
    movieWatches,
    episodeWatches,
    rewatches,
    minutes,
  };
}

export function computeMostWatchedRankings(events: readonly AnalyticsActivityEvent[], limit = 8) {
  const map = new Map<
    string,
    {
      mediaItemId: string;
      title: string;
      mediaType: string;
      posterUrl: string | null;
      watches: number;
      minutes: number;
      rewatches: number;
    }
  >();

  for (const ev of events) {
    const existing = map.get(ev.mediaItemId) ?? {
      mediaItemId: ev.mediaItemId,
      title: ev.title,
      mediaType: ev.mediaType,
      posterUrl: ev.posterUrl,
      watches: 0,
      minutes: 0,
      rewatches: 0,
    };
    existing.watches += 1;
    existing.minutes += ev.minutes;
    if (ev.isRewatch) existing.rewatches += 1;
    map.set(ev.mediaItemId, existing);
  }

  return Array.from(map.values())
    .sort((a, b) => b.watches - a.watches || b.minutes - a.minutes)
    .slice(0, limit);
}
