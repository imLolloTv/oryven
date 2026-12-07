import { type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  type MediaReminderRow,
  type NotificationChannelRow,
  type OryvenDatabase,
  jobQueue,
  mediaItems,
  mediaReminders,
  notificationChannels,
  withUserContext,
} from "@oryven/database";
import {
  type NotificationProvider,
  type ReminderStatus,
  createMediaReminderSchema,
  createNotificationChannelSchema,
  updateMediaReminderSchema,
  updateNotificationChannelSchema,
} from "@oryven/shared";
import { and, asc, desc, eq } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext } from "../authorization/middleware.ts";

export interface NotificationsRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
}

const SECRET_KEY_RE = /secret|token|password|auth|webhook/i;

function maskChannelConfig(config: Record<string, unknown>): Record<string, string> {
  const preview: Record<string, string> = {};
  for (const [key, value] of Object.entries(config)) {
    if (value === null || value === undefined) continue;
    const str = String(value);
    if (SECRET_KEY_RE.test(key)) {
      preview[key] = str.length > 8 ? `${str.slice(0, 4)}••••${str.slice(-4)}` : "••••••••";
    } else {
      preview[key] = str.slice(0, 120);
    }
  }
  return preview;
}

function toChannelDto(row: NotificationChannelRow) {
  return {
    id: row.id,
    name: row.name,
    provider: row.provider as NotificationProvider,
    configPreview: maskChannelConfig(row.configJson ?? {}),
    enabled: row.enabled,
    lastTestStatus: row.lastTestStatus,
    lastTestedAt: row.lastTestedAt ? row.lastTestedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toReminderDto(
  row: MediaReminderRow,
  media: { id: string; title: string; mediaType: string; posterUrl: string | null },
) {
  return {
    id: row.id,
    mediaItemId: row.mediaItemId,
    channelId: row.channelId,
    remindAt: row.remindAt ? row.remindAt.toISOString() : null,
    status: row.status as ReminderStatus,
    note: row.note,
    sentAt: row.sentAt ? row.sentAt.toISOString() : null,
    mediaItem: media,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * External notification channels & per-media programmable reminders (#4).
 * Strictly isolated per authenticated user via PostgreSQL RLS (`withUserContext`).
 */
export function registerNotificationsRoutes(
  app: OpenAPIHono<AppEnv>,
  deps: NotificationsRoutesDeps,
): void {
  app.use("/api/v1/notifications/*", deps.requireAuth);
  app.use("/api/v1/reminders", deps.requireAuth);
  app.use("/api/v1/reminders/*", deps.requireAuth);

  // ── Notification Channels ──────────────────────────────────────────────────
  app.get("/api/v1/notifications/channels", async (c) => {
    const auth = getAuthContext(c);
    const items = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const rows = await tx
        .select()
        .from(notificationChannels)
        .where(eq(notificationChannels.userId, auth.user.id))
        .orderBy(desc(notificationChannels.createdAt));
      return rows.map(toChannelDto);
    });
    return c.json({ items }, 200);
  });

  app.post("/api/v1/notifications/channels", async (c) => {
    const auth = getAuthContext(c);
    const parsed = createNotificationChannelSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid notification channel payload",
            requestId: c.get("requestId"),
            details: parsed.error.flatten(),
          },
        },
        400,
      );
    }

    const created = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [row] = await tx
        .insert(notificationChannels)
        .values({
          userId: auth.user.id,
          name: parsed.data.name,
          provider: parsed.data.provider,
          configJson: parsed.data.config,
          enabled: parsed.data.enabled,
        })
        .returning();
      return row;
    });

    if (!created) {
      return c.json(
        {
          error: {
            code: "INTERNAL_ERROR",
            message: "Failed to create notification channel",
            requestId: c.get("requestId"),
          },
        },
        500,
      );
    }

    return c.json(toChannelDto(created), 201);
  });

  app.patch("/api/v1/notifications/channels/:channelId", async (c) => {
    const auth = getAuthContext(c);
    const channelId = c.req.param("channelId");
    if (!z.string().uuid().safeParse(channelId).success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid channelId",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const parsed = updateNotificationChannelSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid channel update payload",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const updated = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [row] = await tx
        .update(notificationChannels)
        .set({
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.config !== undefined ? { configJson: parsed.data.config } : {}),
          ...(parsed.data.enabled !== undefined ? { enabled: parsed.data.enabled } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(notificationChannels.id, channelId),
            eq(notificationChannels.userId, auth.user.id),
          ),
        )
        .returning();
      return row ?? null;
    });

    if (!updated) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Notification channel not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.json(toChannelDto(updated), 200);
  });

  app.delete("/api/v1/notifications/channels/:channelId", async (c) => {
    const auth = getAuthContext(c);
    const channelId = c.req.param("channelId");
    if (!z.string().uuid().safeParse(channelId).success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid channelId",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const deleted = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const rows = await tx
        .delete(notificationChannels)
        .where(
          and(
            eq(notificationChannels.id, channelId),
            eq(notificationChannels.userId, auth.user.id),
          ),
        )
        .returning({ id: notificationChannels.id });
      return rows.length > 0;
    });

    if (!deleted) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Notification channel not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.body(null, 204);
  });

  app.post("/api/v1/notifications/channels/:channelId/test", async (c) => {
    const auth = getAuthContext(c);
    const channelId = c.req.param("channelId");
    if (!z.string().uuid().safeParse(channelId).success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid channelId",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const channel = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [row] = await tx
        .select()
        .from(notificationChannels)
        .where(
          and(
            eq(notificationChannels.id, channelId),
            eq(notificationChannels.userId, auth.user.id),
          ),
        )
        .limit(1);
      return row ?? null;
    });

    if (!channel) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Notification channel not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    const [job] = await deps.db
      .insert(jobQueue)
      .values({
        type: "notification.deliver",
        status: "pending",
        payload: {
          channelId: channel.id,
          provider: channel.provider,
          config: channel.configJson,
          title: "Oryven Test Notification",
          message: `Test notification dispatched for channel "${channel.name}".`,
        },
        idempotencyKey: `notif-test:${channel.id}:${Date.now()}`,
      })
      .returning({ id: jobQueue.id });

    await withUserContext(deps.db, auth.user.id, async (tx) => {
      await tx
        .update(notificationChannels)
        .set({ lastTestStatus: "queued", lastTestedAt: new Date(), updatedAt: new Date() })
        .where(eq(notificationChannels.id, channel.id));
    });

    return c.json({ queued: true, jobId: job?.id ?? null }, 202);
  });

  // ── Media Reminders (Upcoming / Needs scheduling / History) ────────────────
  app.get("/api/v1/reminders", async (c) => {
    const auth = getAuthContext(c);
    const bucket = c.req.query("bucket"); // upcoming | needs_scheduling | history
    const mediaItemId = c.req.query("mediaItemId");

    const items = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const filters = [eq(mediaReminders.userId, auth.user.id)];
      if (mediaItemId && z.string().uuid().safeParse(mediaItemId).success) {
        filters.push(eq(mediaReminders.mediaItemId, mediaItemId));
      }

      const rows = await tx
        .select({
          reminder: mediaReminders,
          media: {
            id: mediaItems.id,
            title: mediaItems.title,
            mediaType: mediaItems.mediaType,
            posterUrl: mediaItems.posterUrl,
          },
        })
        .from(mediaReminders)
        .innerJoin(mediaItems, eq(mediaReminders.mediaItemId, mediaItems.id))
        .where(and(...filters))
        .orderBy(asc(mediaReminders.remindAt), desc(mediaReminders.createdAt));

      const filtered = rows.filter((entry) => {
        if (bucket === "upcoming") return entry.reminder.status === "upcoming";
        if (bucket === "needs_scheduling") return entry.reminder.status === "needs_scheduling";
        if (bucket === "history") {
          return entry.reminder.status === "sent" || entry.reminder.status === "dismissed";
        }
        return true;
      });

      return filtered.map((entry) => toReminderDto(entry.reminder, entry.media));
    });

    return c.json({ items }, 200);
  });

  app.post("/api/v1/reminders", async (c) => {
    const auth = getAuthContext(c);
    const parsed = createMediaReminderSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid reminder payload",
            requestId: c.get("requestId"),
            details: parsed.error.flatten(),
          },
        },
        400,
      );
    }

    const remindAtDate = parsed.data.remindAt ? new Date(parsed.data.remindAt) : null;
    const initialStatus: ReminderStatus = remindAtDate ? "upcoming" : "needs_scheduling";

    const created = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [media] = await tx
        .select({
          id: mediaItems.id,
          title: mediaItems.title,
          mediaType: mediaItems.mediaType,
          posterUrl: mediaItems.posterUrl,
        })
        .from(mediaItems)
        .where(eq(mediaItems.id, parsed.data.mediaItemId))
        .limit(1);

      if (!media) {
        return null;
      }

      const [row] = await tx
        .insert(mediaReminders)
        .values({
          userId: auth.user.id,
          mediaItemId: parsed.data.mediaItemId,
          channelId: parsed.data.channelId ?? null,
          remindAt: remindAtDate,
          status: initialStatus,
          note: parsed.data.note ?? null,
        })
        .returning();

      return row ? toReminderDto(row, media) : null;
    });

    if (!created) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Media item not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.json(created, 201);
  });

  app.patch("/api/v1/reminders/:reminderId", async (c) => {
    const auth = getAuthContext(c);
    const reminderId = c.req.param("reminderId");
    if (!z.string().uuid().safeParse(reminderId).success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid reminderId",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const parsed = updateMediaReminderSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid reminder update payload",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const updated = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const nextRemindAt =
        parsed.data.remindAt === undefined
          ? undefined
          : parsed.data.remindAt
            ? new Date(parsed.data.remindAt)
            : null;
      const inferredStatus =
        parsed.data.status !== undefined
          ? parsed.data.status
          : nextRemindAt !== undefined
            ? nextRemindAt
              ? "upcoming"
              : "needs_scheduling"
            : undefined;

      const [row] = await tx
        .update(mediaReminders)
        .set({
          ...(parsed.data.channelId !== undefined ? { channelId: parsed.data.channelId } : {}),
          ...(nextRemindAt !== undefined ? { remindAt: nextRemindAt } : {}),
          ...(inferredStatus !== undefined ? { status: inferredStatus } : {}),
          ...(inferredStatus === "sent" ? { sentAt: new Date() } : {}),
          ...(parsed.data.note !== undefined ? { note: parsed.data.note } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(mediaReminders.id, reminderId), eq(mediaReminders.userId, auth.user.id)))
        .returning();

      if (!row) return null;

      const [media] = await tx
        .select({
          id: mediaItems.id,
          title: mediaItems.title,
          mediaType: mediaItems.mediaType,
          posterUrl: mediaItems.posterUrl,
        })
        .from(mediaItems)
        .where(eq(mediaItems.id, row.mediaItemId))
        .limit(1);

      return media ? toReminderDto(row, media) : null;
    });

    if (!updated) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Reminder not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.json(updated, 200);
  });

  app.delete("/api/v1/reminders/:reminderId", async (c) => {
    const auth = getAuthContext(c);
    const reminderId = c.req.param("reminderId");
    if (!z.string().uuid().safeParse(reminderId).success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid reminderId",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const deleted = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const rows = await tx
        .delete(mediaReminders)
        .where(and(eq(mediaReminders.id, reminderId), eq(mediaReminders.userId, auth.user.id)))
        .returning({ id: mediaReminders.id });
      return rows.length > 0;
    });

    if (!deleted) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Reminder not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.body(null, 204);
  });
}
