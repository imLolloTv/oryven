import { validateLanguagePackDictionary } from "@oryven/shared";
import { describe, expect, it } from "vitest";
import { renderLocalizedNotificationTitle } from "../../notifications/inbox.ts";
import {
  computeTimeOfDayDistribution,
  formatDateKeyInTimeZone,
  getHourInTimeZone,
} from "../../statistics/analytics.ts";

describe("validateLanguagePackDictionary (#5)", () => {
  it("accepts a valid partial pack with matching placeholders", () => {
    const res = validateLanguagePackDictionary({
      app: { name: "Oryven" },
      calendar: {
        releaseCountOne: "1 estreno",
        releaseCountOther: "{{count}} estrenos",
      },
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.keyCount).toBe(3);
    }
  });

  it("rejects unknown/extra keys", () => {
    const res = validateLanguagePackDictionary({
      app: { name: "Oryven", totallyUnknownKey: "Oops" },
    });
    expect(res.ok).toBe(false);
  });

  it("rejects missing or mismatched placeholders", () => {
    const res = validateLanguagePackDictionary({
      calendar: {
        releaseCountOther: "estrenos sin placeholder",
      },
    });
    expect(res.ok).toBe(false);
  });

  it("rejects non-string leaf values and empty dictionaries", () => {
    expect(validateLanguagePackDictionary({}).ok).toBe(false);
    expect(validateLanguagePackDictionary({ app: { name: 123 } }).ok).toBe(false);
  });
});

describe("renderLocalizedNotificationTitle (#6)", () => {
  it("renders the same notification dynamically in IT and EN", () => {
    expect(renderLocalizedNotificationTitle("review_comment", "alice", "fallback", "it")).toBe(
      "@alice ha commentato la tua recensione",
    );
    expect(renderLocalizedNotificationTitle("review_comment", "alice", "fallback", "en")).toBe(
      "@alice commented on your review",
    );
    expect(renderLocalizedNotificationTitle("review_reaction", "bob", "fallback", "it")).toBe(
      "@bob ha reagito alla tua recensione",
    );
  });
});

describe("statistics timezone helpers (#13)", () => {
  it("maps late-night UTC timestamps to next day in Europe/Rome", () => {
    // 2026-06-15T22:30:00Z is 2026-06-16 00:30 in Europe/Rome (UTC+2 in summer)
    const dt = new Date("2026-06-15T22:30:00.000Z");
    expect(formatDateKeyInTimeZone(dt, "UTC")).toBe("2026-06-15");
    expect(formatDateKeyInTimeZone(dt, "Europe/Rome")).toBe("2026-06-16");
    expect(getHourInTimeZone(dt, "UTC")).toBe(22);
    expect(getHourInTimeZone(dt, "Europe/Rome")).toBe(0);

    const dist = computeTimeOfDayDistribution(
      [
        {
          mediaItemId: "m1",
          title: "Movie",
          mediaType: "movie",
          posterUrl: null,
          watchedAt: dt,
          isRewatch: false,
          minutes: 100,
          isEpisode: false,
        },
      ],
      "Europe/Rome",
    );
    expect(dist.find((b) => b.bucket === "night")?.watches).toBe(1);
    expect(dist.find((b) => b.bucket === "evening")?.watches).toBe(0);
  });
});
