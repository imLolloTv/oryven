import { describe, expect, it } from "vitest";
import { selectNextAndUpcomingEpisodes } from "../../tv/service.ts";
import { isStatusEligibleForNextUp, NEXT_UP_ELIGIBLE_STATUSES } from "../next-up.ts";

describe("Next Up eligibility after watch deletion (Phase 1.4)", () => {
  const episodes = [
    {
      id: "s1e1",
      seasonNumber: 1,
      episodeNumber: 1,
      name: "Pilot",
      airDate: "2024-01-01",
      stillUrl: null,
    },
    {
      id: "s1e2",
      seasonNumber: 1,
      episodeNumber: 2,
      name: "Second",
      airDate: "2024-01-08",
      stillUrl: null,
    },
    {
      id: "s10e1",
      seasonNumber: 10,
      episodeNumber: 1,
      name: "Late Start",
      airDate: "2025-01-01",
      stillUrl: null,
    },
    {
      id: "s10e2",
      seasonNumber: 10,
      episodeNumber: 2,
      name: "Late Next",
      airDate: "2025-01-08",
      stillUrl: null,
    },
  ];

  it("keeps a TV show in Next Up with S1E1 after deleting its only watch (status -> planned)", () => {
    const today = "2026-12-26";

    // 1. User watches S1E1 -> status is in_progress, Next Up is S1E2
    const afterWatch = selectNextAndUpcomingEpisodes(episodes, new Set(["s1e1"]), today);
    expect(isStatusEligibleForNextUp("in_progress")).toBe(true);
    expect(afterWatch.nextEpisode?.id).toBe("s1e2");

    // 2. User deletes S1E1 -> status downgrades to planned, watchedSet is empty
    const afterDelete = selectNextAndUpcomingEpisodes(episodes, new Set(), today);
    expect(NEXT_UP_ELIGIBLE_STATUSES).toContain("planned");
    expect(isStatusEligibleForNextUp("planned")).toBe(true);
    expect(afterDelete.nextEpisode?.id).toBe("s1e1");

    // 3. Equivalent never-started planned show proposes the exact same episode
    const neverStarted = selectNextAndUpcomingEpisodes(episodes, new Set(), today);
    expect(afterDelete.nextEpisode).toEqual(neverStarted.nextEpisode);

    // 4. Dropped, paused, and completed shows remain excluded from Next Up
    expect(isStatusEligibleForNextUp("dropped")).toBe(false);
    expect(isStatusEligibleForNextUp("paused")).toBe(false);
    expect(isStatusEligibleForNextUp("completed")).toBe(false);
  });

  it("preserves S10E1 -> S10E2 progression anchor (#255)", () => {
    const res = selectNextAndUpcomingEpisodes(episodes, new Set(["s10e1"]), "2026-12-26");
    expect(res.nextEpisode?.id).toBe("s10e2");
  });
});
