import { markSeasonWatchedInputSchema } from "@oryven/shared";
import { describe, expect, it } from "vitest";
import { type RegularEpisodeCandidate, selectNextAndUpcomingEpisodes } from "./service.ts";

function makeEp(
  seasonNumber: number,
  episodeNumber: number,
  airDate: string | null = "2020-01-01",
): RegularEpisodeCandidate {
  return {
    id: `s${seasonNumber}e${episodeNumber}`,
    seasonNumber,
    episodeNumber,
    name: `S${seasonNumber}E${episodeNumber}`,
    airDate,
    stillUrl: null,
  };
}

describe("selectNextAndUpcomingEpisodes (#255)", () => {
  const today = "2026-12-25";

  it("proposes S1E1 when no episodes have been watched", () => {
    const episodes = [makeEp(1, 1), makeEp(1, 2), makeEp(2, 1)];
    const result = selectNextAndUpcomingEpisodes(episodes, new Set(), today);
    expect(result.nextEpisode?.id).toBe("s1e1");
    expect(result.upcomingEpisode).toBeNull();
  });

  it("proposes S10E2 when starting directly at S10E1 (skipping S1-S9)", () => {
    const episodes = [
      makeEp(1, 1),
      makeEp(1, 2),
      makeEp(9, 10),
      makeEp(10, 1),
      makeEp(10, 2),
      makeEp(10, 3),
    ];
    const result = selectNextAndUpcomingEpisodes(episodes, new Set(["s10e1"]), today);
    expect(result.nextEpisode?.id).toBe("s10e2");
    expect(result.upcomingEpisode).toBeNull();
  });

  it("proposes first episode of next season when last watched is a season finale", () => {
    const episodes = [makeEp(1, 1), makeEp(10, 1), makeEp(10, 2), makeEp(11, 1), makeEp(11, 2)];
    const result = selectNextAndUpcomingEpisodes(episodes, new Set(["s10e2"]), today);
    expect(result.nextEpisode?.id).toBe("s11e1");
    expect(result.upcomingEpisode).toBeNull();
  });

  it("ignores earlier skipped gaps and stays on furthest watched position even with older rewatches", () => {
    const episodes = [
      makeEp(1, 1),
      makeEp(1, 2),
      makeEp(2, 1),
      makeEp(10, 1),
      makeEp(10, 2),
      makeEp(10, 3),
    ];
    const result = selectNextAndUpcomingEpisodes(episodes, new Set(["s2e1", "s10e2"]), today);
    expect(result.nextEpisode?.id).toBe("s10e3");
    expect(result.upcomingEpisode).toBeNull();
  });

  it("returns null nextEpisode and sets upcomingEpisode when only future episodes remain after anchor", () => {
    const episodes = [
      makeEp(1, 1, "2020-01-01"),
      makeEp(10, 1, "2026-12-01"),
      makeEp(10, 2, "2027-01-15"),
    ];
    const result = selectNextAndUpcomingEpisodes(episodes, new Set(["s10e1"]), today);
    expect(result.nextEpisode).toBeNull();
    expect(result.upcomingEpisode?.id).toBe("s10e2");
  });

  it("returns null for both nextEpisode and upcomingEpisode when caught up to the latest episode", () => {
    const episodes = [makeEp(1, 1), makeEp(10, 1), makeEp(10, 2)];
    const result = selectNextAndUpcomingEpisodes(episodes, new Set(["s10e2"]), today);
    expect(result.nextEpisode).toBeNull();
    expect(result.upcomingEpisode).toBeNull();
  });

  it("skips individually ignored episodes when selecting nextEpisode", () => {
    const episodes = [makeEp(1, 1), makeEp(1, 2), makeEp(1, 3)];
    const result = selectNextAndUpcomingEpisodes(
      episodes,
      new Set(["s1e1"]),
      today,
      new Set(["s1e2"]),
    );
    expect(result.nextEpisode?.id).toBe("s1e3");
    expect(result.upcomingEpisode).toBeNull();
  });

  it("skips entire ignored seasons and lands on the first episode of the next non-ignored season", () => {
    const episodes = [makeEp(1, 1), makeEp(2, 1), makeEp(2, 2), makeEp(3, 1)];
    const result = selectNextAndUpcomingEpisodes(
      episodes,
      new Set(["s1e1"]),
      today,
      new Set(),
      new Set([2]),
    );
    expect(result.nextEpisode?.id).toBe("s3e1");
    expect(result.upcomingEpisode).toBeNull();
  });

  it("returns null when all remaining episodes are ignored", () => {
    const episodes = [makeEp(1, 1), makeEp(1, 2), makeEp(2, 1)];
    const result = selectNextAndUpcomingEpisodes(
      episodes,
      new Set(["s1e1"]),
      today,
      new Set(["s1e2"]),
      new Set([2]),
    );
    expect(result.nextEpisode).toBeNull();
    expect(result.upcomingEpisode).toBeNull();
  });
});

describe("markSeasonWatchedInputSchema (#252)", () => {
  it("normalizes dateUnknown=true to watchedAt=null and watchedTimeKnown=false", () => {
    const parsed = markSeasonWatchedInputSchema.parse({ dateUnknown: true });
    expect(parsed.watchedAt).toBeNull();
    expect(parsed.dateUnknown).toBe(true);
    expect(parsed.watchedTimeKnown).toBe(false);
    expect(parsed.forceRewatch).toBe(false);
  });

  it("normalizes watchedAt=null to dateUnknown=true and watchedTimeKnown=false", () => {
    const parsed = markSeasonWatchedInputSchema.parse({ watchedAt: null });
    expect(parsed.watchedAt).toBeNull();
    expect(parsed.dateUnknown).toBe(true);
    expect(parsed.watchedTimeKnown).toBe(false);
  });

  it("defaults to current timestamp when omitted", () => {
    const parsed = markSeasonWatchedInputSchema.parse({});
    expect(typeof parsed.watchedAt).toBe("string");
    expect(parsed.dateUnknown).toBe(false);
    expect(parsed.watchedTimeKnown).toBe(true);
  });
});
