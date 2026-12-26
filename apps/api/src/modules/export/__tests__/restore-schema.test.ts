import { describe, expect, it } from "vitest";
import { normalizeRestoreCollectionVisibility, restoreBackupSchema } from "../routes.ts";

describe("portable export/restore schema roundtrip", () => {
  it("accepts community/friends/followers collection visibilities and activity history", () => {
    const parsed = restoreBackupSchema.safeParse({
      dryRun: true,
      backup: {
        schemaVersion: "1.0",
        library: [],
        activity: [
          {
            mediaType: "movie",
            title: "Inception",
            externalIds: [{ provider: "tmdb", namespace: "movie", externalId: "27205" }],
            episode: null,
            watchedAt: null,
            watchedTimeKnown: false,
            isRewatch: false,
            source: "manual",
            notes: "Unknown date watch",
            idempotencyKey: "k1",
          },
        ],
        collections: [
          { name: "Public List", visibility: "community", items: [] },
          { name: "Friends List", visibility: "friends", items: [] },
          { name: "Legacy Shared", visibility: "shared", items: [] },
        ],
        goals: [],
        tvIgnores: [],
        playbackProgress: [],
        reviews: [
          {
            mediaType: "movie",
            title: "Inception",
            externalIds: [{ provider: "tmdb", namespace: "movie", externalId: "27205" }],
            rating: 9.0,
            body: "Masterpiece",
            containsSpoilers: false,
            visibility: "community",
          },
        ],
      },
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.backup.activity).toHaveLength(1);
      expect(parsed.data.backup.collections).toHaveLength(3);
      expect(parsed.data.backup.reviews).toHaveLength(1);
    }
  });

  it("normalizes legacy shared/collaborative visibilities to friends", () => {
    expect(normalizeRestoreCollectionVisibility("community")).toBe("community");
    expect(normalizeRestoreCollectionVisibility("followers")).toBe("followers");
    expect(normalizeRestoreCollectionVisibility("friends")).toBe("friends");
    expect(normalizeRestoreCollectionVisibility("shared")).toBe("friends");
    expect(normalizeRestoreCollectionVisibility("collaborative")).toBe("friends");
    expect(normalizeRestoreCollectionVisibility("private")).toBe("private");
  });
});
