import { type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  instanceNotificationChannels,
  jobQueue,
  type MediaReminderRow,
  mediaItems,
  mediaReminders,
  type NotificationChannelRow,
  notificationChannels,
  type OryvenDatabase,
  tvEpisodes,
  userNotificationPreferences,
  userNotifications,
  userPushSubscriptions,
  users,
  withUserContext,
} from "@oryven/database";
import {
  createMediaReminderSchema,
  createNotificationChannelSchema,
  type NotificationProvider,
  type ReminderScope,
  type ReminderStatus,
  updateMediaReminderSchema,
  updateNotificationChannelSchema,
} from "@oryven/shared";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext, requireRole } from "../authorization/middleware.ts";
import { resolveRequestLocale } from "../movies/localization.ts";
import { loadActiveLanguagePackDictionary } from "../plugins/language-packs.ts";
import { renderLocalizedNotificationTitle } from "./inbox.ts";

export interface NotificationsRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
}

const SECRET_KEY_RE = /secret|token|password|auth|webhook/i;

function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const rec = err as { code?: unknown; cause?: { code?: unknown } };
  return rec.code === "23505" || rec.cause?.code === "23505";
}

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
  media: {
    id: string;
    title: string;
    mediaType: string;
    posterUrl: string | null;
    releaseDate?: string | null;
  },
  episode?: {
    id: string;
    seasonNumber: number;
    episodeNumber: number;
    name: string;
    airDate: string | null;
  } | null,
) {
  return {
    id: row.id,
    mediaItemId: row.mediaItemId,
    scope: (row.scope === "season" || row.scope === "episode"
      ? row.scope
      : "media") as ReminderScope,
    seasonNumber: row.seasonNumber ?? null,
    tvEpisodeId: row.tvEpisodeId ?? null,
    channelId: row.channelId,
    offsetDays: row.offsetDays ?? 0,
    notifyTime: row.notifyTime ?? "09:00",
    remindAt: row.remindAt ? row.remindAt.toISOString() : null,
    status: row.status as ReminderStatus,
    note: row.note,
    sentAt: row.sentAt ? row.sentAt.toISOString() : null,
    mediaItem: media,
    episode: episode?.id ? episode : null,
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

  // ── In-App Social & System Notifications Inbox (#210) ──────────────────────
  app.get("/api/v1/notifications/inbox", async (c) => {
    const auth = getAuthContext(c);
    const requestLocale =
      c.req.query("locale")?.trim() || auth.user.locale || resolveRequestLocale(c);
    const packDictionary = await loadActiveLanguagePackDictionary(deps.db, requestLocale);
    const page = Math.max(1, Number.parseInt(c.req.query("page") ?? "1", 10) || 1);
    const pageSize = Math.min(
      50,
      Math.max(1, Number.parseInt(c.req.query("pageSize") ?? "25", 10) || 25),
    );
    const offset = (page - 1) * pageSize;

    const result = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [rows, unreadRows] = await Promise.all([
        tx
          .select({
            notification: userNotifications,
            actor: {
              id: users.id,
              username: users.username,
              displayName: users.displayName,
              avatarUrl: users.avatarUrl,
            },
          })
          .from(userNotifications)
          .leftJoin(users, eq(userNotifications.actorId, users.id))
          .where(eq(userNotifications.userId, auth.user.id))
          .orderBy(desc(userNotifications.createdAt))
          .limit(pageSize + 1)
          .offset(offset),
        tx
          .select({ count: sql<number>`count(*)::int` })
          .from(userNotifications)
          .where(and(eq(userNotifications.userId, auth.user.id), isNull(userNotifications.readAt))),
      ]);
      const hasMore = rows.length > pageSize;
      const pageRows = hasMore ? rows.slice(0, pageSize) : rows;
      return {
        items: pageRows.map((r) => {
          const storedParams = r.notification.titleParams;
          const effectiveParams: Record<string, string | number> | null =
            storedParams !== null && storedParams !== undefined
              ? {
                  ...storedParams,
                  ...(storedParams.actor === undefined && r.actor?.username
                    ? { actor: `@${r.actor.username}` }
                    : {}),
                }
              : r.actor?.username
                ? { actor: `@${r.actor.username}` }
                : null;
          return {
            id: r.notification.id,
            type: r.notification.type,
            targetType: r.notification.targetType,
            targetId: r.notification.targetId,
            title: renderLocalizedNotificationTitle(
              r.notification.type,
              effectiveParams,
              r.notification.title,
              requestLocale,
              packDictionary,
            ),
            titleParams: effectiveParams ?? {},
            body: r.notification.body,
            linkPath: r.notification.linkPath,
            readAt: r.notification.readAt ? r.notification.readAt.toISOString() : null,
            createdAt: r.notification.createdAt.toISOString(),
            actor: r.actor?.id ? r.actor : null,
          };
        }),
        unreadCount: Number(unreadRows[0]?.count ?? 0),
        page,
        pageSize,
        hasMore,
      };
    });

    return c.json(result, 200);
  });

  app.get("/api/v1/notifications/unread-count", async (c) => {
    const auth = getAuthContext(c);
    const unreadCount = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [row] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(userNotifications)
        .where(and(eq(userNotifications.userId, auth.user.id), isNull(userNotifications.readAt)));
      return Number(row?.count ?? 0);
    });
    return c.json({ unreadCount }, 200);
  });

  app.post("/api/v1/notifications/read-all", async (c) => {
    const auth = getAuthContext(c);
    await withUserContext(deps.db, auth.user.id, async (tx) => {
      await tx
        .update(userNotifications)
        .set({ readAt: new Date() })
        .where(and(eq(userNotifications.userId, auth.user.id), isNull(userNotifications.readAt)));
    });
    return c.json({ ok: true }, 200);
  });

  app.post("/api/v1/notifications/:notificationId/read", async (c) => {
    const auth = getAuthContext(c);
    const notificationId = c.req.param("notificationId");
    const updated = await withUserContext(deps.db, auth.user.id, async (tx) =>
      tx
        .update(userNotifications)
        .set({ readAt: new Date() })
        .where(
          and(eq(userNotifications.id, notificationId), eq(userNotifications.userId, auth.user.id)),
        )
        .returning({ id: userNotifications.id }),
    );
    if (updated.length === 0) {
      return c.json({ error: { code: "NOT_FOUND", message: "Notification not found" } }, 404);
    }
    return c.json({ ok: true }, 200);
  });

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
            releaseDate: mediaItems.releaseDate,
          },
          episode: {
            id: tvEpisodes.id,
            seasonNumber: tvEpisodes.seasonNumber,
            episodeNumber: tvEpisodes.episodeNumber,
            name: tvEpisodes.name,
            airDate: tvEpisodes.airDate,
          },
        })
        .from(mediaReminders)
        .innerJoin(mediaItems, eq(mediaReminders.mediaItemId, mediaItems.id))
        .leftJoin(tvEpisodes, eq(mediaReminders.tvEpisodeId, tvEpisodes.id))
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

      return filtered.map((entry) => toReminderDto(entry.reminder, entry.media, entry.episode));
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
    const initialStatus: ReminderStatus = "upcoming";
    const requestedScope: ReminderScope = parsed.data.scope ?? "media";
    const offsetDays = parsed.data.offsetDays ?? 0;
    const notifyTime = parsed.data.notifyTime ?? "09:00";

    let outcome:
      | { kind: "media_not_found" }
      | { kind: "channel_not_found" }
      | { kind: "invalid_scope"; message: string }
      | { kind: "conflict" }
      | { kind: "created" | "updated"; dto: ReturnType<typeof toReminderDto> };

    try {
      outcome = await withUserContext(deps.db, auth.user.id, async (tx) => {
        const [media] = await tx
          .select({
            id: mediaItems.id,
            title: mediaItems.title,
            mediaType: mediaItems.mediaType,
            posterUrl: mediaItems.posterUrl,
            releaseDate: mediaItems.releaseDate,
          })
          .from(mediaItems)
          .where(eq(mediaItems.id, parsed.data.mediaItemId))
          .limit(1);

        if (!media) {
          return { kind: "media_not_found" as const };
        }

        if (parsed.data.channelId) {
          const [ownedChannel] = await tx
            .select({ id: notificationChannels.id })
            .from(notificationChannels)
            .where(
              and(
                eq(notificationChannels.id, parsed.data.channelId),
                eq(notificationChannels.userId, auth.user.id),
              ),
            )
            .limit(1);
          if (!ownedChannel) {
            return { kind: "channel_not_found" as const };
          }
        }

        if (requestedScope !== "media" && media.mediaType !== "tv_show") {
          return {
            kind: "invalid_scope" as const,
            message: "Season and episode reminders are only supported for TV shows",
          };
        }

        let resolvedSeasonNumber: number | null = null;
        let resolvedEpisodeId: string | null = null;
        let episodeMeta: {
          id: string;
          seasonNumber: number;
          episodeNumber: number;
          name: string;
          airDate: string | null;
        } | null = null;

        if (requestedScope === "season") {
          if (parsed.data.seasonNumber === undefined || parsed.data.seasonNumber === null) {
            return {
              kind: "invalid_scope" as const,
              message: "seasonNumber is required for season reminders",
            };
          }
          resolvedSeasonNumber = parsed.data.seasonNumber;
        } else if (requestedScope === "episode") {
          if (!parsed.data.tvEpisodeId) {
            return {
              kind: "invalid_scope" as const,
              message: "tvEpisodeId is required for episode reminders",
            };
          }
          const [ep] = await tx
            .select({
              id: tvEpisodes.id,
              seasonNumber: tvEpisodes.seasonNumber,
              episodeNumber: tvEpisodes.episodeNumber,
              name: tvEpisodes.name,
              airDate: tvEpisodes.airDate,
            })
            .from(tvEpisodes)
            .where(
              and(eq(tvEpisodes.id, parsed.data.tvEpisodeId), eq(tvEpisodes.mediaItemId, media.id)),
            )
            .limit(1);
          if (!ep) {
            return {
              kind: "invalid_scope" as const,
              message: "Episode not found for this TV show",
            };
          }
          resolvedEpisodeId = ep.id;
          resolvedSeasonNumber = ep.seasonNumber;
          episodeMeta = ep;
        }

        const [existingActive] = await tx
          .select({ id: mediaReminders.id })
          .from(mediaReminders)
          .where(
            and(
              eq(mediaReminders.userId, auth.user.id),
              eq(mediaReminders.mediaItemId, parsed.data.mediaItemId),
              inArray(mediaReminders.status, ["upcoming", "needs_scheduling"]),
            ),
          )
          .limit(1);

        const [row] = existingActive
          ? await tx
              .update(mediaReminders)
              .set({
                scope: requestedScope,
                seasonNumber: resolvedSeasonNumber,
                tvEpisodeId: resolvedEpisodeId,
                channelId: parsed.data.channelId ?? null,
                offsetDays,
                notifyTime,
                remindAt: remindAtDate,
                status: initialStatus,
                note: parsed.data.note ?? null,
                updatedAt: new Date(),
              })
              .where(
                and(
                  eq(mediaReminders.id, existingActive.id),
                  eq(mediaReminders.userId, auth.user.id),
                ),
              )
              .returning()
          : await tx
              .insert(mediaReminders)
              .values({
                userId: auth.user.id,
                mediaItemId: parsed.data.mediaItemId,
                scope: requestedScope,
                seasonNumber: resolvedSeasonNumber,
                tvEpisodeId: resolvedEpisodeId,
                channelId: parsed.data.channelId ?? null,
                offsetDays,
                notifyTime,
                remindAt: remindAtDate,
                status: initialStatus,
                note: parsed.data.note ?? null,
              })
              .returning();

        return row
          ? {
              kind: existingActive ? ("updated" as const) : ("created" as const),
              dto: toReminderDto(row, media, episodeMeta),
            }
          : { kind: "media_not_found" as const };
      });
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        outcome = { kind: "conflict" };
      } else {
        throw err;
      }
    }

    if (outcome.kind === "invalid_scope") {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: outcome.message,
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    if (outcome.kind === "channel_not_found") {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            messageCode: "REMINDER_CHANNEL_NOT_FOUND",
            message: "Notification channel not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    if (outcome.kind === "conflict") {
      return c.json(
        {
          error: {
            code: "CONFLICT",
            messageCode: "REMINDER_ALREADY_ACTIVE",
            message: "An active reminder already exists for this title",
            requestId: c.get("requestId"),
          },
        },
        409,
      );
    }

    if (outcome.kind === "media_not_found") {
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

    return c.json(outcome.dto, outcome.kind === "updated" ? 200 : 201);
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

    let patchOutcome:
      | { kind: "ok"; dto: ReturnType<typeof toReminderDto> }
      | { kind: "not_found" }
      | { kind: "channel_not_found" }
      | { kind: "conflict" };

    try {
      patchOutcome = await withUserContext(deps.db, auth.user.id, async (tx) => {
        if (parsed.data.channelId) {
          const [ownedChannel] = await tx
            .select({ id: notificationChannels.id })
            .from(notificationChannels)
            .where(
              and(
                eq(notificationChannels.id, parsed.data.channelId),
                eq(notificationChannels.userId, auth.user.id),
              ),
            )
            .limit(1);
          if (!ownedChannel) {
            return { kind: "channel_not_found" as const };
          }
        }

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
            ...(parsed.data.offsetDays !== undefined ? { offsetDays: parsed.data.offsetDays } : {}),
            ...(parsed.data.notifyTime !== undefined ? { notifyTime: parsed.data.notifyTime } : {}),
            ...(nextRemindAt !== undefined ? { remindAt: nextRemindAt } : {}),
            ...(inferredStatus !== undefined ? { status: inferredStatus } : {}),
            ...(inferredStatus === "sent" ? { sentAt: new Date() } : {}),
            ...(parsed.data.note !== undefined ? { note: parsed.data.note } : {}),
            updatedAt: new Date(),
          })
          .where(and(eq(mediaReminders.id, reminderId), eq(mediaReminders.userId, auth.user.id)))
          .returning();

        if (!row) return { kind: "not_found" as const };

        const [media] = await tx
          .select({
            id: mediaItems.id,
            title: mediaItems.title,
            mediaType: mediaItems.mediaType,
            posterUrl: mediaItems.posterUrl,
            releaseDate: mediaItems.releaseDate,
          })
          .from(mediaItems)
          .where(eq(mediaItems.id, row.mediaItemId))
          .limit(1);

        const [episode] = row.tvEpisodeId
          ? await tx
              .select({
                id: tvEpisodes.id,
                seasonNumber: tvEpisodes.seasonNumber,
                episodeNumber: tvEpisodes.episodeNumber,
                name: tvEpisodes.name,
                airDate: tvEpisodes.airDate,
              })
              .from(tvEpisodes)
              .where(eq(tvEpisodes.id, row.tvEpisodeId))
              .limit(1)
          : [null];

        return media
          ? { kind: "ok" as const, dto: toReminderDto(row, media, episode) }
          : { kind: "not_found" as const };
      });
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        patchOutcome = { kind: "conflict" };
      } else {
        throw err;
      }
    }

    if (patchOutcome.kind === "channel_not_found") {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            messageCode: "REMINDER_CHANNEL_NOT_FOUND",
            message: "Notification channel not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    if (patchOutcome.kind === "conflict") {
      return c.json(
        {
          error: {
            code: "CONFLICT",
            messageCode: "REMINDER_ALREADY_ACTIVE",
            message: "An active reminder already exists for this title",
            requestId: c.get("requestId"),
          },
        },
        409,
      );
    }

    if (patchOutcome.kind === "not_found") {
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

    return c.json(patchOutcome.dto, 200);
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

  // ── Admin-Centralized Instance Notification Channels (#77) ─────────────────
  app.use("/api/v1/admin/notifications/*", deps.requireAuth, requireRole("ADMIN"));

  app.get("/api/v1/admin/notifications/channels", async (c) => {
    const rows = await deps.db
      .select()
      .from(instanceNotificationChannels)
      .orderBy(desc(instanceNotificationChannels.createdAt));

    return c.json(
      {
        items: rows.map((row) => ({
          id: row.id,
          name: row.name,
          provider: row.provider,
          enabled: row.enabled,
          configPreview: maskChannelConfig(row.configJson ?? {}),
          lastTestStatus: row.lastTestStatus,
          lastTestedAt: row.lastTestedAt ? row.lastTestedAt.toISOString() : null,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        })),
      },
      200,
    );
  });

  app.post("/api/v1/admin/notifications/channels", async (c) => {
    const raw = await c.req.json().catch(() => ({}));
    const parsed = createNotificationChannelSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid notification channel payload",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const [created] = await deps.db
      .insert(instanceNotificationChannels)
      .values({
        name: parsed.data.name,
        provider: parsed.data.provider,
        configJson: parsed.data.config,
        enabled: parsed.data.enabled,
      })
      .returning();

    if (!created) {
      return c.json(
        {
          error: {
            code: "INTERNAL_ERROR",
            message: "Failed to create instance notification channel",
            requestId: c.get("requestId"),
          },
        },
        500,
      );
    }

    return c.json(
      {
        id: created.id,
        name: created.name,
        provider: created.provider,
        enabled: created.enabled,
        configPreview: maskChannelConfig(created.configJson ?? {}),
        lastTestStatus: created.lastTestStatus,
        lastTestedAt: created.lastTestedAt ? created.lastTestedAt.toISOString() : null,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      },
      201,
    );
  });

  app.patch("/api/v1/admin/notifications/channels/:channelId", async (c) => {
    const channelId = c.req.param("channelId");
    const raw = await c.req.json().catch(() => ({}));
    const parsed = updateNotificationChannelSchema.safeParse(raw);
    if (!z.string().uuid().safeParse(channelId).success || !parsed.success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid channelId or update payload",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const [updated] = await deps.db
      .update(instanceNotificationChannels)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.enabled !== undefined ? { enabled: parsed.data.enabled } : {}),
        ...(parsed.data.config !== undefined ? { configJson: parsed.data.config } : {}),
        updatedAt: new Date(),
      })
      .where(eq(instanceNotificationChannels.id, channelId))
      .returning();

    if (!updated) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Instance notification channel not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.json(
      {
        id: updated.id,
        name: updated.name,
        provider: updated.provider,
        enabled: updated.enabled,
        configPreview: maskChannelConfig(updated.configJson ?? {}),
        lastTestStatus: updated.lastTestStatus,
        lastTestedAt: updated.lastTestedAt ? updated.lastTestedAt.toISOString() : null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
      200,
    );
  });

  app.delete("/api/v1/admin/notifications/channels/:channelId", async (c) => {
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

    const deleted = await deps.db
      .delete(instanceNotificationChannels)
      .where(eq(instanceNotificationChannels.id, channelId))
      .returning({ id: instanceNotificationChannels.id });

    if (deleted.length === 0) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Instance notification channel not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }
    return c.body(null, 204);
  });

  // ── User Notification Preferences & PWA Web Push Subscriptions (#77) ───────
  app.get("/api/v1/notifications/available-channels", async (c) => {
    const rows = await deps.db
      .select({
        id: instanceNotificationChannels.id,
        name: instanceNotificationChannels.name,
        provider: instanceNotificationChannels.provider,
        enabled: instanceNotificationChannels.enabled,
      })
      .from(instanceNotificationChannels)
      .where(eq(instanceNotificationChannels.enabled, true))
      .orderBy(asc(instanceNotificationChannels.name));

    return c.json({ items: rows }, 200);
  });

  app.get("/api/v1/notifications/preferences", async (c) => {
    const auth = getAuthContext(c);
    const prefs = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [row] = await tx
        .select()
        .from(userNotificationPreferences)
        .where(eq(userNotificationPreferences.userId, auth.user.id))
        .limit(1);
      return row ?? null;
    });

    return c.json(
      {
        webPushEnabled: prefs?.webPushEnabled ?? true,
        enabledChannelIds: prefs?.enabledChannelIds ?? [],
        notifyNewEpisodes: prefs?.notifyNewEpisodes ?? true,
        notifyReminders: prefs?.notifyReminders ?? true,
        notifyCommunity: prefs?.notifyCommunity ?? true,
        notifySystem: prefs?.notifySystem ?? true,
      },
      200,
    );
  });

  app.patch("/api/v1/notifications/preferences", async (c) => {
    const auth = getAuthContext(c);
    const raw = (await c.req.json().catch(() => ({}))) as {
      webPushEnabled?: boolean;
      enabledChannelIds?: string[];
      notifyNewEpisodes?: boolean;
      notifyReminders?: boolean;
      notifyCommunity?: boolean;
      notifySystem?: boolean;
    };

    const updated = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [row] = await tx
        .insert(userNotificationPreferences)
        .values({
          userId: auth.user.id,
          webPushEnabled: raw.webPushEnabled ?? true,
          enabledChannelIds: Array.isArray(raw.enabledChannelIds) ? raw.enabledChannelIds : [],
          notifyNewEpisodes: raw.notifyNewEpisodes ?? true,
          notifyReminders: raw.notifyReminders ?? true,
          notifyCommunity: raw.notifyCommunity ?? true,
          notifySystem: raw.notifySystem ?? true,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: userNotificationPreferences.userId,
          set: {
            ...(raw.webPushEnabled !== undefined ? { webPushEnabled: raw.webPushEnabled } : {}),
            ...(Array.isArray(raw.enabledChannelIds)
              ? { enabledChannelIds: raw.enabledChannelIds }
              : {}),
            ...(raw.notifyNewEpisodes !== undefined
              ? { notifyNewEpisodes: raw.notifyNewEpisodes }
              : {}),
            ...(raw.notifyReminders !== undefined ? { notifyReminders: raw.notifyReminders } : {}),
            ...(raw.notifyCommunity !== undefined ? { notifyCommunity: raw.notifyCommunity } : {}),
            ...(raw.notifySystem !== undefined ? { notifySystem: raw.notifySystem } : {}),
            updatedAt: new Date(),
          },
        })
        .returning();
      return row;
    });

    return c.json(
      {
        webPushEnabled: updated?.webPushEnabled ?? true,
        enabledChannelIds: updated?.enabledChannelIds ?? [],
        notifyNewEpisodes: updated?.notifyNewEpisodes ?? true,
        notifyReminders: updated?.notifyReminders ?? true,
        notifyCommunity: updated?.notifyCommunity ?? true,
        notifySystem: updated?.notifySystem ?? true,
      },
      200,
    );
  });

  app.get("/api/v1/notifications/push/vapid-key", async (c) => {
    const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || null;
    return c.json({ publicKey, supported: Boolean(publicKey) }, 200);
  });

  app.get("/api/v1/notifications/push/subscriptions", async (c) => {
    const auth = getAuthContext(c);
    const rows = await withUserContext(deps.db, auth.user.id, async (tx) =>
      tx
        .select()
        .from(userPushSubscriptions)
        .where(eq(userPushSubscriptions.userId, auth.user.id))
        .orderBy(desc(userPushSubscriptions.createdAt)),
    );
    return c.json(
      {
        items: rows.map((r) => ({
          id: r.id,
          endpoint: r.endpoint,
          userAgent: r.userAgent,
          isActive: r.isActive,
          lastSuccessAt: r.lastSuccessAt ? r.lastSuccessAt.toISOString() : null,
          lastError: r.lastError,
          createdAt: r.createdAt.toISOString(),
        })),
      },
      200,
    );
  });

  app.post("/api/v1/notifications/push/subscriptions", async (c) => {
    const auth = getAuthContext(c);
    const raw = (await c.req.json().catch(() => ({}))) as {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
    };
    const endpoint = raw.endpoint?.trim();
    const p256dh = raw.keys?.p256dh?.trim();
    const authKey = raw.keys?.auth?.trim();

    if (!endpoint || !p256dh || !authKey) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Valid PushSubscription endpoint and keys (p256dh, auth) are required",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const userAgent = c.req.header("user-agent")?.slice(0, 512) ?? null;
    const saved = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const existing = await tx
        .select({ id: userPushSubscriptions.id })
        .from(userPushSubscriptions)
        .where(
          and(
            eq(userPushSubscriptions.userId, auth.user.id),
            eq(userPushSubscriptions.endpoint, endpoint),
          ),
        )
        .limit(1);

      if (existing[0]) {
        const [updated] = await tx
          .update(userPushSubscriptions)
          .set({
            p256dh,
            auth: authKey,
            userAgent,
            isActive: true,
            lastError: null,
            updatedAt: new Date(),
          })
          .where(eq(userPushSubscriptions.id, existing[0].id))
          .returning();
        return updated;
      }

      const [inserted] = await tx
        .insert(userPushSubscriptions)
        .values({
          userId: auth.user.id,
          endpoint,
          p256dh,
          auth: authKey,
          userAgent,
          isActive: true,
        })
        .returning();
      return inserted;
    });

    return c.json({ id: saved?.id, isActive: true }, 201);
  });

  app.delete("/api/v1/notifications/push/subscriptions/:subscriptionId", async (c) => {
    const auth = getAuthContext(c);
    const subscriptionId = c.req.param("subscriptionId");
    if (!z.string().uuid().safeParse(subscriptionId).success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid subscriptionId",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    await withUserContext(deps.db, auth.user.id, async (tx) =>
      tx
        .delete(userPushSubscriptions)
        .where(
          and(
            eq(userPushSubscriptions.id, subscriptionId),
            eq(userPushSubscriptions.userId, auth.user.id),
          ),
        ),
    );
    return c.body(null, 204);
  });
}
