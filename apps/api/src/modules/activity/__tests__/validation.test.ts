import { logActivitySchema, updateActivitySchema } from "@oryven/shared";
import { describe, expect, it } from "vitest";

describe("activity watchedAt validation", () => {
  const validMediaId = "11111111-1111-4111-8111-111111111111";

  it("rejects future watchedAt in logActivitySchema", () => {
    const result = logActivitySchema.safeParse({
      mediaItemId: validMediaId,
      watchedAt: "2099-01-01T12:00:00.000Z",
    });
    expect(result.success).toBe(false);
  });

  it("accepts past, current, and null watchedAt in logActivitySchema", () => {
    expect(
      logActivitySchema.safeParse({
        mediaItemId: validMediaId,
        watchedAt: new Date(Date.now() - 60_000).toISOString(),
      }).success,
    ).toBe(true);
    expect(
      logActivitySchema.safeParse({
        mediaItemId: validMediaId,
        watchedAt: null,
      }).success,
    ).toBe(true);
  });

  it("rejects future watchedAt in updateActivitySchema", () => {
    const result = updateActivitySchema.safeParse({
      watchedAt: "2099-06-15T12:00:00.000Z",
    });
    expect(result.success).toBe(false);
  });
});
