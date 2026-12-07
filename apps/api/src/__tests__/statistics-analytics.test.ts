import { describe, expect, it } from "vitest";
import {
  type AnalyticsActivityEvent,
  computeMostWatchedRankings,
  computePeriodComparison,
  computeTimeOfDayDistribution,
  resolveStatisticsWindow,
} from "../modules/statistics/analytics.ts";

function makeEvent(overrides: Partial<AnalyticsActivityEvent>): AnalyticsActivityEvent {
  return {
    mediaItemId: "00000000-0000-4000-8000-000000000001",
    title: "Inception",
    mediaType: "movie",
    posterUrl: null,
    watchedAt: new Date("2026-06-15T21:00:00.000Z"),
    isRewatch: false,
    minutes: 148,
    isEpisode: false,
    ...overrides,
  };
}

describe("Advanced statistics analytics engine (#10)", () => {
  it("resolves preset, year, custom, and all-time windows with previous comparison spans", () => {
    const now = new Date("2026-06-15T12:00:00.000Z");

    const w30 = resolveStatisticsWindow({ range: "30d", now });
    expect(w30.range).toBe("30d");
    expect(w30.from).not.toBeNull();
    expect(w30.previousFrom).not.toBeNull();
    expect(w30.previousTo?.getTime()).toBe((w30.from?.getTime() ?? 0) - 1);

    const wCustom = resolveStatisticsWindow({
      range: "custom",
      from: "2026-05-01",
      to: "2026-05-10",
    });
    expect(wCustom.range).toBe("custom");
    expect(wCustom.from?.toISOString().slice(0, 10)).toBe("2026-05-01");
    expect(wCustom.to?.toISOString().slice(0, 10)).toBe("2026-05-10");
    expect(wCustom.previousTo?.toISOString().slice(0, 10)).toBe("2026-04-30");

    const wYear = resolveStatisticsWindow({ year: 2026 });
    expect(wYear.range).toBe("year:2026");
    expect(wYear.previousFrom?.getUTCFullYear()).toBe(2025);

    const wAll = resolveStatisticsWindow({});
    expect(wAll.range).toBe("all");
    expect(wAll.from).toBeNull();
  });

  it("buckets watch events by UTC time of day", () => {
    const events = [
      makeEvent({ watchedAt: new Date("2026-06-15T02:30:00.000Z"), minutes: 45 }),
      makeEvent({ watchedAt: new Date("2026-06-15T09:15:00.000Z"), minutes: 60 }),
      makeEvent({ watchedAt: new Date("2026-06-15T15:00:00.000Z"), minutes: 90 }),
      makeEvent({ watchedAt: new Date("2026-06-15T21:00:00.000Z"), minutes: 120 }),
      makeEvent({ watchedAt: new Date("2026-06-15T22:30:00.000Z"), minutes: 30 }),
    ];

    const dist = computeTimeOfDayDistribution(events);
    expect(dist.map((b) => [b.bucket, b.watches, b.minutes])).toEqual([
      ["night", 1, 45],
      ["morning", 1, 60],
      ["afternoon", 1, 90],
      ["evening", 2, 150],
    ]);
  });

  it("computes comparison deltas and entity rankings accurately", () => {
    const currentEvents = [
      makeEvent({ mediaItemId: "m1", title: "Alpha", minutes: 120 }),
      makeEvent({ mediaItemId: "m1", title: "Alpha", minutes: 120, isRewatch: true }),
      makeEvent({ mediaItemId: "m2", title: "Beta", minutes: 60, isEpisode: true }),
    ];
    const previousEvents = [
      makeEvent({ mediaItemId: "m2", title: "Beta", minutes: 100 }),
      makeEvent({ mediaItemId: "m3", title: "Gamma", minutes: 100 }),
    ];

    const comp = computePeriodComparison({
      currentEvents,
      previousEvents,
      previousFrom: new Date("2026-05-01T00:00:00.000Z"),
      previousTo: new Date("2026-05-31T23:59:59.999Z"),
    });
    expect(comp.totalWatches).toBe(2);
    expect(comp.deltaWatchesPct).toBe(50);
    expect(comp.deltaMinutesPct).toBe(50);

    const rankings = computeMostWatchedRankings(currentEvents);
    expect(rankings[0]).toMatchObject({
      mediaItemId: "m1",
      title: "Alpha",
      watches: 2,
      minutes: 240,
      rewatches: 1,
    });
  });
});
