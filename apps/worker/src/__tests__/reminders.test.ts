import { createMediaReminderSchema } from "@oryven/shared";
import { describe, expect, it } from "vitest";
import {
  computeReminderTriggerTimestamp,
  formatReminderNotificationContent,
  formatReminderTargetLabel,
  resolveReminderTriggerTimestamp,
} from "../reminders.ts";

describe("Media reminders formatting & scope validation", () => {
  it("formats movie, whole series, season, and single episode reminder labels in EN and IT", () => {
    expect(
      formatReminderTargetLabel({
        mediaTitle: "Dune: Part Two",
        mediaType: "movie",
        scope: "media",
        locale: "en",
      }),
    ).toBe("Dune: Part Two");

    expect(
      formatReminderTargetLabel({
        mediaTitle: "Severance",
        mediaType: "tv_show",
        scope: "season",
        seasonNumber: 2,
        locale: "en",
      }),
    ).toBe("Severance · Season 2");

    expect(
      formatReminderTargetLabel({
        mediaTitle: "Severance",
        mediaType: "tv_show",
        scope: "season",
        seasonNumber: 2,
        locale: "it",
      }),
    ).toBe("Severance · Stagione 2");

    const epContent = formatReminderNotificationContent({
      mediaTitle: "Severance",
      mediaType: "tv_show",
      scope: "episode",
      seasonNumber: 2,
      episode: { seasonNumber: 2, episodeNumber: 5, name: "Trojan's Horse" },
      note: "Watch tonight!",
      locale: "it",
    });

    expect(epContent.targetLabel).toBe("Severance · S02E05 — Trojan's Horse");
    expect(epContent.title).toBe("Promemoria: Severance · S02E05 — Trojan's Horse");
    expect(epContent.message).toBe("Watch tonight!");
  });

  it("validates createMediaReminderSchema for media, season, and episode scopes", () => {
    const mediaId = "11111111-1111-4111-8111-111111111111";
    const epId = "22222222-2222-4222-8222-222222222222";

    expect(
      createMediaReminderSchema.parse({
        mediaItemId: mediaId,
        remindAt: "2026-12-30T19:00:00.000Z",
      }).scope,
    ).toBe("media");

    expect(
      createMediaReminderSchema.parse({
        mediaItemId: mediaId,
        scope: "season",
        seasonNumber: 3,
      }),
    ).toMatchObject({ scope: "season", seasonNumber: 3 });

    expect(
      createMediaReminderSchema.parse({
        mediaItemId: mediaId,
        scope: "episode",
        tvEpisodeId: epId,
        offsetDays: -1,
        notifyTime: "20:30",
        note: "Don't miss finale",
      }),
    ).toMatchObject({ scope: "episode", tvEpisodeId: epId, offsetDays: -1, notifyTime: "20:30" });
  });

  it("computes release-driven trigger timestamps with day offsets and custom notification time", () => {
    expect(computeReminderTriggerTimestamp("2027-01-15", 0, "09:00")?.toISOString()).toBe(
      "2027-01-15T09:00:00.000Z",
    );
    expect(computeReminderTriggerTimestamp("2027-01-15", -1, "20:30")?.toISOString()).toBe(
      "2027-01-14T20:30:00.000Z",
    );
    expect(computeReminderTriggerTimestamp("2027-01-15", 1, "18:00")?.toISOString()).toBe(
      "2027-01-16T18:00:00.000Z",
    );
    expect(computeReminderTriggerTimestamp(null, 0, "09:00")).toBeNull();
  });

  it("honors explicit remindAt over releaseDate for already-released movies (D1 regression)", () => {
    const futureRemindAt = new Date("2027-06-01T18:00:00.000Z");
    const resolvedFuture = resolveReminderTriggerTimestamp({
      remindAt: futureRemindAt,
      releaseDate: "2020-07-17",
      offsetDays: 0,
      notifyTime: "09:00",
    });
    expect(resolvedFuture?.toISOString()).toBe("2027-06-01T18:00:00.000Z");

    const now = new Date("2026-12-26T12:00:00.000Z");
    expect(resolvedFuture !== null && resolvedFuture <= now).toBe(false);

    const pastRemindAt = new Date("2026-12-26T10:00:00.000Z");
    const resolvedPast = resolveReminderTriggerTimestamp({
      remindAt: pastRemindAt,
      releaseDate: "2027-01-15",
      offsetDays: 0,
      notifyTime: "09:00",
    });
    expect(resolvedPast?.toISOString()).toBe("2026-12-26T10:00:00.000Z");
    expect(resolvedPast !== null && resolvedPast <= now).toBe(true);

    // Falls back to release-date calculation when remindAt is null
    const resolvedReleaseDriven = resolveReminderTriggerTimestamp({
      remindAt: null,
      releaseDate: "2027-01-15",
      offsetDays: -1,
      notifyTime: "20:00",
    });
    expect(resolvedReleaseDriven?.toISOString()).toBe("2027-01-14T20:00:00.000Z");
  });
});
