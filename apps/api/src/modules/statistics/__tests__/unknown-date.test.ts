import { describe, expect, it } from "vitest";
import {
  type AnalyticsActivityEvent,
  computeUnknownDateBucket,
  partitionActivitiesByWindow,
  resolveStatisticsWindow,
} from "../analytics.ts";

describe("Statistics unknown-date bucket in year view (Phase 1.3)", () => {
  const sampleEvents: AnalyticsActivityEvent[] = [
    {
      mediaItemId: "m1",
      title: "Movie 2026",
      mediaType: "movie",
      posterUrl: null,
      watchedAt: new Date("2026-03-10T20:00:00.000Z"),
      isRewatch: false,
      minutes: 120,
      isEpisode: false,
    },
    {
      mediaItemId: "m2",
      title: "Movie 2025",
      mediaType: "movie",
      posterUrl: null,
      watchedAt: new Date("2025-07-04T20:00:00.000Z"),
      isRewatch: false,
      minutes: 95,
      isEpisode: false,
    },
    {
      mediaItemId: "tv1",
      title: "Show Unknown 1",
      mediaType: "tv_show",
      posterUrl: null,
      watchedAt: null,
      isRewatch: false,
      minutes: 45,
      isEpisode: true,
    },
    {
      mediaItemId: "tv1",
      title: "Show Unknown 2",
      mediaType: "tv_show",
      posterUrl: null,
      watchedAt: null,
      isRewatch: false,
      minutes: 45,
      isEpisode: true,
    },
    {
      mediaItemId: "tv1",
      title: "Show Unknown 3",
      mediaType: "tv_show",
      posterUrl: null,
      watchedAt: null,
      isRewatch: true,
      minutes: 45,
      isEpisode: true,
    },
  ];

  it("includes unknown-date watches in all-time and exposes them as a separate bucket in year view without attributing them to the year", () => {
    const allTimeWindow = resolveStatisticsWindow({});
    const allTimePartition = partitionActivitiesByWindow(sampleEvents, allTimeWindow);
    expect(allTimePartition.scoped).toHaveLength(5);
    expect(allTimePartition.unknownDate).toHaveLength(3);
    const allTimeUnknown = computeUnknownDateBucket(allTimePartition.unknownDate);
    expect(allTimeUnknown).toEqual({
      watches: 3,
      movieWatches: 0,
      episodeWatches: 3,
      rewatches: 1,
      minutes: 135,
    });

    const year2026Window = resolveStatisticsWindow({ year: 2026 });
    const year2026Partition = partitionActivitiesByWindow(sampleEvents, year2026Window);
    // Only the 2026 dated event is attributed to 2026 — never the unknown-date ones
    expect(year2026Partition.scoped).toHaveLength(1);
    expect(year2026Partition.scoped[0]?.mediaItemId).toBe("m1");
    // Unknown-date watches are still surfaced in the explicit unknown bucket, consistent with all-time
    expect(year2026Partition.unknownDate).toHaveLength(3);
    const year2026Unknown = computeUnknownDateBucket(year2026Partition.unknownDate);
    expect(year2026Unknown).toEqual(allTimeUnknown);

    // A year with zero dated watches still reports the unknown-date bucket, never 0/0
    const year2024Window = resolveStatisticsWindow({ year: 2024 });
    const year2024Partition = partitionActivitiesByWindow(sampleEvents, year2024Window);
    expect(year2024Partition.scoped).toHaveLength(0);
    expect(computeUnknownDateBucket(year2024Partition.unknownDate)).toEqual(allTimeUnknown);
  });
});
