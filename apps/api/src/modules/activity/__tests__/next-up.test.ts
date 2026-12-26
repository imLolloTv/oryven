import { describe, expect, it } from "vitest";
import { selectNextAndUpcomingEpisodes } from "../../tv/service.ts";
import { isStatusEligibleForNextUp, NEXT_UP_ELIGIBLE_STATUSES } from "../next-up.ts";

describe("Next Up eligibility (in_progress only)", () => {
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

  it("includes only in_progress TV shows in Next Up and excludes planned/dropped/paused/completed", () => {
    const today = "2026-12-26";

    expect(NEXT_UP_ELIGIBLE_STATUSES).toEqual(["in_progress"]);
    expect(isStatusEligibleForNextUp("in_progress")).toBe(true);
    expect(isStatusEligibleForNextUp("planned")).toBe(false);
    expect(isStatusEligibleForNextUp("dropped")).toBe(false);
    expect(isStatusEligibleForNextUp("paused")).toBe(false);
    expect(isStatusEligibleForNextUp("completed")).toBe(false);

    // Deleting S1E2 when S1E1 is still watched keeps status in_progress and proposes S1E2
    const afterDeletingLatest = selectNextAndUpcomingEpisodes(episodes, new Set(["s1e1"]), today);
    expect(afterDeletingLatest.nextEpisode?.id).toBe("s1e2");
  });

  it("preserves S10E1 -> S10E2 progression anchor (#255) and returns null when caught up at latest episode", () => {
    const res = selectNextAndUpcomingEpisodes(episodes, new Set(["s10e1"]), "2026-12-26");
    expect(res.nextEpisode?.id).toBe("s10e2");

    // Pre-anchor case (#255): watched only the latest episode (S10E2) after earlier gaps -> caught up (next=null)
    const caughtUp = selectNextAndUpcomingEpisodes(episodes, new Set(["s10e2"]), "2026-12-26");
    expect(caughtUp.nextEpisode).toBeNull();
    expect(caughtUp.upcomingEpisode).toBeNull();
  });
});
