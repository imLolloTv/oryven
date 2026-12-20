import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Logger } from "@oryven/config";
import { instanceUpdateSettings, type OryvenDatabase } from "@oryven/database";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { extractRequestIp, recordAuditLog } from "../audit/service.ts";
import { getAuthContext, requireRole } from "../authorization/middleware.ts";
import {
  checkForCoreUpdate,
  compareSemver,
  getUpdateSettings,
  loadLocalChangelogEntries,
  triggerUpdateWebhook,
} from "./service.ts";

export interface UpdatesRoutesDeps {
  db: OryvenDatabase;
  currentVersion: string;
  logger: Logger;
  requireAuth: MiddlewareHandler<AppEnv>;
}

/**
 * Oryven Core Update Checker, Changelog Viewer, and Opt-In Auto-Update API (#140).
 */
export function registerUpdatesRoutes(app: OpenAPIHono<AppEnv>, deps: UpdatesRoutesDeps): void {
  app.use("/api/v1/admin/updates/*", deps.requireAuth, requireRole("ADMIN"));

  app.get("/api/v1/admin/updates/status", async (c) => {
    const stored = await getUpdateSettings(deps.db);
    const channel: "stable" | "beta" = stored?.channel === "beta" ? "beta" : "stable";
    const releases =
      stored?.cachedReleasesJson && stored.cachedReleasesJson.length > 0
        ? stored.cachedReleasesJson
        : await loadLocalChangelogEntries();

    const latestVersion = stored?.latestVersion ?? releases[0]?.version ?? null;
    const updateAvailable = Boolean(
      latestVersion && compareSemver(latestVersion, deps.currentVersion) > 0,
    );

    return c.json(
      {
        currentVersion: deps.currentVersion,
        channel,
        updateAvailable,
        latestVersion,
        latestReleaseUrl: stored?.latestReleaseUrl ?? releases[0]?.url ?? null,
        latestReleaseNotes: stored?.latestReleaseNotes ?? releases[0]?.body ?? null,
        latestPublishedAt: stored?.latestPublishedAt
          ? stored.latestPublishedAt.toISOString()
          : (releases[0]?.publishedAt ?? null),
        latestIsBreaking: stored?.latestIsBreaking ?? false,
        checkIntervalHours: stored?.checkIntervalHours ?? 24,
        lastCheckedAt: stored?.lastCheckedAt ? stored.lastCheckedAt.toISOString() : null,
        autoUpdateEnabled: stored?.autoUpdateEnabled ?? false,
        autoUpdateWindowStart: stored?.autoUpdateWindowStart ?? 3,
        autoUpdateWindowEnd: stored?.autoUpdateWindowEnd ?? 5,
        autoUpdateWebhookConfigured: Boolean(process.env.ORYVEN_AUTO_UPDATE_WEBHOOK_URL?.trim()),
        lastAutoUpdateAt: stored?.lastAutoUpdateAt ? stored.lastAutoUpdateAt.toISOString() : null,
        lastAutoUpdateStatus: stored?.lastAutoUpdateStatus ?? null,
        lastAutoUpdateMessage: stored?.lastAutoUpdateMessage ?? null,
        releases,
      },
      200,
    );
  });

  app.post("/api/v1/admin/updates/check", async (c) => {
    const result = await checkForCoreUpdate({
      db: deps.db,
      currentVersion: deps.currentVersion,
      onlyIfDue: false,
      logger: deps.logger,
    });
    return c.json(result, 200);
  });

  app.put("/api/v1/admin/updates/settings", async (c) => {
    const auth = getAuthContext(c);
    const body = (await c.req.json().catch(() => ({}))) as {
      channel?: "stable" | "beta";
      checkIntervalHours?: number;
      autoUpdateEnabled?: boolean;
      autoUpdateWindowStart?: number;
      autoUpdateWindowEnd?: number;
    };

    const existing = await getUpdateSettings(deps.db);
    const channel: "stable" | "beta" =
      body.channel === "beta"
        ? "beta"
        : body.channel === "stable"
          ? "stable"
          : existing?.channel === "beta"
            ? "beta"
            : "stable";
    const checkIntervalHours =
      typeof body.checkIntervalHours === "number" && Number.isFinite(body.checkIntervalHours)
        ? Math.min(168, Math.max(0, Math.trunc(body.checkIntervalHours)))
        : (existing?.checkIntervalHours ?? 24);
    const autoUpdateEnabled =
      typeof body.autoUpdateEnabled === "boolean"
        ? body.autoUpdateEnabled
        : (existing?.autoUpdateEnabled ?? false);
    const autoUpdateWindowStart =
      typeof body.autoUpdateWindowStart === "number" && Number.isFinite(body.autoUpdateWindowStart)
        ? Math.min(23, Math.max(0, Math.trunc(body.autoUpdateWindowStart)))
        : (existing?.autoUpdateWindowStart ?? 3);
    const autoUpdateWindowEnd =
      typeof body.autoUpdateWindowEnd === "number" && Number.isFinite(body.autoUpdateWindowEnd)
        ? Math.min(23, Math.max(0, Math.trunc(body.autoUpdateWindowEnd)))
        : (existing?.autoUpdateWindowEnd ?? 5);

    const now = new Date();
    await deps.db
      .insert(instanceUpdateSettings)
      .values({
        id: 1,
        channel,
        checkIntervalHours,
        autoUpdateEnabled,
        autoUpdateWindowStart,
        autoUpdateWindowEnd,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: instanceUpdateSettings.id,
        set: {
          channel,
          checkIntervalHours,
          autoUpdateEnabled,
          autoUpdateWindowStart,
          autoUpdateWindowEnd,
          updatedAt: now,
        },
      });

    void recordAuditLog(deps.db, {
      category: "system",
      action: "system.update_settings.updated",
      actorUserId: auth.user.id,
      actorUsername: auth.user.username,
      message: `Updated Oryven update settings (channel=${channel}, autoUpdate=${autoUpdateEnabled})`,
      metadata: {
        channel,
        checkIntervalHours,
        autoUpdateEnabled,
        autoUpdateWindowStart,
        autoUpdateWindowEnd,
      },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });

    return c.json(
      {
        channel,
        checkIntervalHours,
        autoUpdateEnabled,
        autoUpdateWindowStart,
        autoUpdateWindowEnd,
      },
      200,
    );
  });

  app.post("/api/v1/admin/updates/trigger", async (c) => {
    const auth = getAuthContext(c);
    const webhookUrl = process.env.ORYVEN_AUTO_UPDATE_WEBHOOK_URL?.trim();
    if (!webhookUrl) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message:
              "ORYVEN_AUTO_UPDATE_WEBHOOK_URL is not configured. Update via Docker Compose / Watchtower / Portainer or configure the update webhook.",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const body = (await c.req.json().catch(() => ({}))) as { confirmBreaking?: boolean };
    const stored = await getUpdateSettings(deps.db);
    const targetVersion = stored?.latestVersion;
    if (!targetVersion || compareSemver(targetVersion, deps.currentVersion) <= 0) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Instance is already on the latest known version.",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    if (stored?.latestIsBreaking && !body.confirmBreaking) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message:
              "This release contains breaking changes or a major version bump. Pass confirmBreaking: true after reviewing the changelog.",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const result = await triggerUpdateWebhook({
      db: deps.db,
      webhookUrl,
      currentVersion: deps.currentVersion,
      targetVersion,
      actorUserId: auth.user.id,
    });

    return c.json(result, result.ok ? 200 : 502);
  });
}
