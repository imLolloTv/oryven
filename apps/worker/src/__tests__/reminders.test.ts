import { createMediaReminderSchema } from "@oryven/shared";
import { describe, expect, it } from "vitest";
import { formatReminderNotificationContent, formatReminderTargetLabel } from "../reminders.ts";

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
        note: "Don't miss finale",
      }),
    ).toMatchObject({ scope: "episode", tvEpisodeId: epId });
  });
});
