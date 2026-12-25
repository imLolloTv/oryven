import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { AppEnv } from "../../types.ts";
import { type RealtimeEvent, realtimeHub } from "./hub.ts";
import { createRealtimeMutationMiddleware } from "./middleware.ts";

describe("createRealtimeMutationMiddleware playback.progress (#248)", () => {
  it("emits playback.progress with episode progress payload on PUT and cleared=true on DELETE", async () => {
    const app = new Hono<AppEnv>();
    const userId = "user-realtime-test-248";

    app.use("/api/v1/*", async (c, next) => {
      c.set("auth", {
        user: {
          id: userId,
          username: "tester",
          role: "USER",
          displayName: "Tester",
          email: "tester@example.com",
          avatarUrl: null,
          isActive: true,
          approvalStatus: "approved",
          preferredLocale: "en",
          termsAcceptedAt: null,
          termsAcceptedVersion: null,
        },
        sessionId: "sess-1",
        authMethod: "api_key",
      } as never);
      await next();
    });

    app.use("/api/v1/*", createRealtimeMutationMiddleware());

    app.put("/api/v1/watches/progress", (c) =>
      c.json(
        {
          id: "prog-1",
          mediaItemId: "media-1",
          tvEpisodeId: "ep-42",
          positionSeconds: 720,
          durationSeconds: 2400,
          progressPercent: 30,
          updatedAt: "2026-12-25T10:00:00.000Z",
        },
        200,
      ),
    );

    app.delete("/api/v1/watches/progress", (c) => c.body(null, 204));

    const received: RealtimeEvent[] = [];
    const unsubscribe = realtimeHub.registerClient({
      id: "client-realtime-test-248",
      userId,
      role: "USER",
      send: (raw) => {
        const parsed = JSON.parse(raw) as { kind: string; event?: RealtimeEvent };
        if (parsed.kind === "event" && parsed.event) {
          received.push(parsed.event);
        }
      },
    });

    try {
      const putRes = await app.request("/api/v1/watches/progress", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      expect(putRes.status).toBe(200);

      const delRes = await app.request(
        "/api/v1/watches/progress?mediaItemId=media-1&tvEpisodeId=ep-42",
        { method: "DELETE" },
      );
      expect(delRes.status).toBe(204);

      expect(received).toHaveLength(2);
      expect(received[0]?.type).toBe("playback.progress");
      expect(received[0]?.resources).toContain("playback");
      expect(received[0]?.payload).toMatchObject({
        mediaItemId: "media-1",
        tvEpisodeId: "ep-42",
        progressId: "prog-1",
        positionSeconds: 720,
        durationSeconds: 2400,
        progressPercent: 30,
      });

      expect(received[1]?.type).toBe("playback.progress");
      expect(received[1]?.payload).toMatchObject({
        mediaItemId: "media-1",
        tvEpisodeId: "ep-42",
        cleared: true,
      });
    } finally {
      unsubscribe();
    }
  });
});
