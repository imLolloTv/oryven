import type { OryvenDatabase } from "@oryven/database";
import { Hono } from "hono";
import { beforeEach, describe, expect, it } from "vitest";
import type { AppEnv } from "../../../types.ts";
import { classifyAuditEvent, createAuditMiddleware } from "../middleware.ts";
import {
  getAuditWriteFailureCount,
  recordAuditLog,
  resetAuditWriteFailureCount,
  sanitizeLogMetadata,
} from "../service.ts";

function createMockDb(
  inserted: Array<Record<string, unknown>>,
  shouldFail = false,
): OryvenDatabase {
  return {
    insert: () => ({
      values: async (row: Record<string, unknown>) => {
        if (shouldFail) throw new Error("DB write failed");
        inserted.push(row);
      },
    }),
    delete: () => ({
      where: () => ({
        returning: async () => [],
      }),
    }),
  } as unknown as OryvenDatabase;
}

describe("Audit Log comprehensive coverage (#180)", () => {
  beforeEach(() => {
    resetAuditWriteFailureCount();
  });

  it("classifies community, moderation, collections, library, activity, plugins, import, and calendar mutations", () => {
    // Community
    expect(classifyAuditEvent("POST", "/api/v1/community/users/u1/follow", 200)).toMatchObject({
      category: "community",
      action: "community.follow",
      targetType: "user",
      targetId: "u1",
    });
    expect(classifyAuditEvent("POST", "/api/v1/community/users/u1/block", 200)).toMatchObject({
      category: "community",
      action: "community.block",
      severity: "warn",
    });
    expect(classifyAuditEvent("POST", "/api/v1/community/users/u1/mute", 200)).toMatchObject({
      category: "community",
      action: "community.mute",
    });
    expect(classifyAuditEvent("POST", "/api/v1/community/users/u1/friend", 200)).toMatchObject({
      category: "community",
      action: "community.friend",
    });
    expect(classifyAuditEvent("PATCH", "/api/v1/community/privacy", 200)).toMatchObject({
      category: "community",
      action: "community.privacy_update",
    });
    expect(classifyAuditEvent("POST", "/api/v1/community/reviews", 200)).toMatchObject({
      category: "community",
      action: "community.review_upsert",
    });
    expect(classifyAuditEvent("POST", "/api/v1/community/comments", 201)).toMatchObject({
      category: "community",
      action: "community.comment_create",
    });
    expect(classifyAuditEvent("POST", "/api/v1/community/reactions/toggle", 200)).toMatchObject({
      category: "community",
      action: "community.reaction_toggle",
    });

    // Moderation
    expect(classifyAuditEvent("POST", "/api/v1/moderation/reports", 201)).toMatchObject({
      category: "moderation",
      action: "moderation.report_create",
      severity: "warn",
    });
    expect(classifyAuditEvent("POST", "/api/v1/moderation/reports/r1/resolve", 200)).toMatchObject({
      category: "moderation",
      action: "moderation.report_resolve",
      targetId: "r1",
    });
    expect(classifyAuditEvent("POST", "/api/v1/moderation/appeals", 201)).toMatchObject({
      category: "moderation",
      action: "moderation.appeal_create",
    });
    expect(classifyAuditEvent("POST", "/api/v1/moderation/appeals/a1/resolve", 200)).toMatchObject({
      category: "moderation",
      action: "moderation.appeal_resolve",
      targetId: "a1",
    });

    // Collections & Collaborators
    expect(classifyAuditEvent("POST", "/api/v1/collections", 201)).toMatchObject({
      category: "collections",
      action: "collections.create",
    });
    expect(classifyAuditEvent("POST", "/api/v1/collections/c1/items", 201)).toMatchObject({
      category: "collections",
      action: "collections.item_add",
      targetId: "c1",
    });
    expect(classifyAuditEvent("POST", "/api/v1/collections/c1/collaborators", 201)).toMatchObject({
      category: "collections",
      action: "collections.collaborator_add",
      targetId: "c1",
    });

    // Library, Activity, Import, Calendar, Plugins
    expect(classifyAuditEvent("POST", "/api/v1/library", 201)?.category).toBe("library");
    expect(classifyAuditEvent("POST", "/api/v1/activity", 201)?.category).toBe("activity");
    expect(classifyAuditEvent("POST", "/api/v1/import/ryot", 200)?.category).toBe("import");
    expect(classifyAuditEvent("POST", "/api/v1/calendar/token", 201)?.category).toBe("calendar");
    expect(classifyAuditEvent("POST", "/api/v1/admin/plugins/install/github", 201)).toMatchObject({
      category: "plugins",
      action: "plugins.install",
    });
    expect(
      classifyAuditEvent("POST", "/api/v1/p/oryven-plugin-streamvault/sync", 200),
    ).toMatchObject({
      category: "plugins",
      action: "plugins.route_action",
      targetId: "oryven-plugin-streamvault",
    });
  });

  it("ignores ordinary GET 200 reads but audits denied accesses (403 and private 404)", () => {
    expect(classifyAuditEvent("GET", "/api/v1/library", 200)).toBeNull();
    expect(classifyAuditEvent("GET", "/api/v1/community/feed", 200)).toBeNull();
    expect(classifyAuditEvent("GET", "/api/v1/admin/logs", 200)).toBeNull();

    expect(classifyAuditEvent("GET", "/api/v1/admin/users", 403)).toMatchObject({
      category: "users",
      action: "users.access_denied",
      severity: "warn",
    });
    expect(classifyAuditEvent("GET", "/api/v1/collections/col-private-1", 404)).toMatchObject({
      category: "collections",
      action: "collections.access_denied",
      severity: "warn",
    });
  });

  it("persists audit rows via middleware, tracks API key auth, and deduplicates explicit route logs", async () => {
    const inserted: Array<Record<string, unknown>> = [];
    const db = createMockDb(inserted);
    const app = new Hono<AppEnv>();

    app.use("*", async (c, next) => {
      c.set("requestId", c.req.header("x-test-req-id") ?? crypto.randomUUID());
      c.set("auth", {
        user: {
          id: "user-123",
          username: "lollo",
          role: "USER",
          email: "lollo@example.com",
          displayName: "Lollo",
          avatarUrl: null,
          isActive: true,
        },
        sessionId: "sess-1",
      } as unknown as AppEnv["Variables"]["auth"]);
      await next();
    });
    app.use("/api/v1/*", createAuditMiddleware({ db }));

    app.get("/api/v1/library", (c) => c.json({ items: [] }, 200));
    app.post("/api/v1/community/users/:id/follow", (c) => c.json({ status: "accepted" }, 200));
    app.post("/api/v1/p/oryven-plugin-streamvault/sync", (c) => c.json({ ok: true }, 200));
    app.get("/api/v1/collections/private-id", (c) => c.json({ error: "not found" }, 404));
    app.post("/api/v1/auth/custom-explicit", async (c) => {
      await recordAuditLog(db, {
        category: "auth",
        action: "auth.explicit_custom",
        message: "Explicit log",
        requestId: c.get("requestId"),
      });
      return c.json({ ok: true }, 200);
    });

    // Ordinary GET -> not logged
    await app.request("/api/v1/library");
    expect(inserted).toHaveLength(0);

    // Community follow -> logged
    await app.request("/api/v1/community/users/target-9/follow", { method: "POST" });
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({
      category: "community",
      action: "community.follow",
      actorUserId: "user-123",
      actorUsername: "lollo",
      targetId: "target-9",
    });

    // Plugin API key call -> logged with via = "api_key"
    await app.request("/api/v1/p/oryven-plugin-streamvault/sync", {
      method: "POST",
      headers: { Authorization: "Bearer ory_pat_secret_value" },
    });
    expect(inserted).toHaveLength(2);
    expect(inserted[1]).toMatchObject({
      category: "plugins",
      action: "plugins.route_action",
      targetId: "oryven-plugin-streamvault",
    });
    expect((inserted[1]?.metadata as Record<string, unknown>)?.via).toBe("api_key");

    // Denied private collection read -> logged as warn
    await app.request("/api/v1/collections/private-id");
    expect(inserted).toHaveLength(3);
    expect(inserted[2]).toMatchObject({
      category: "collections",
      action: "collections.access_denied",
      severity: "warn",
    });

    // Explicit route log -> not duplicated by middleware
    await app.request("/api/v1/auth/custom-explicit", {
      method: "POST",
      headers: { "x-test-req-id": "req-dedup-1" },
    });
    expect(inserted).toHaveLength(4);
    expect(inserted[3]?.action).toBe("auth.explicit_custom");
  });

  it("redacts secrets in metadata and counts DB write failures without throwing", async () => {
    expect(
      sanitizeLogMetadata({
        token: "ory_pat_123",
        apiKey: "secret-key",
        safeField: "ok",
      }),
    ).toEqual({
      token: "[REDACTED]",
      apiKey: "[REDACTED]",
      safeField: "ok",
    });

    const failingDb = createMockDb([], true);
    await expect(
      recordAuditLog(failingDb, {
        category: "system",
        action: "system.test",
        message: "test failure handling",
      }),
    ).resolves.toBeUndefined();
    expect(getAuditWriteFailureCount()).toBe(1);
  });
});
