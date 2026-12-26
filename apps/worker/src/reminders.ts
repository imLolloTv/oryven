import type { Logger } from "@oryven/config";
import {
  jobQueue,
  mediaItems,
  notificationChannels,
  type OryvenDatabase,
  tvEpisodes,
  userNotificationPreferences,
  userNotifications,
  users,
  withSystemBypassRls,
} from "@oryven/database";
import { translateFromDictionaries } from "@oryven/shared";
import { and, eq, inArray, sql } from "drizzle-orm";

export interface ReminderFormatInput {
  mediaTitle: string;
  mediaType: string;
  scope: "media" | "season" | "episode";
  seasonNumber?: number | null;
  episode?: {
    seasonNumber: number;
    episodeNumber: number;
    name: string;
  } | null;
  note?: string | null;
  locale?: string | null;
}

export function formatReminderTargetLabel(input: ReminderFormatInput): string {
  const locale = input.locale?.trim() || "en";
  if (input.scope === "episode" && input.episode) {
    const s = String(input.episode.seasonNumber).padStart(2, "0");
    const e = String(input.episode.episodeNumber).padStart(2, "0");
    const epCode = `S${s}E${e}`;
    return input.episode.name
      ? `${input.mediaTitle} · ${epCode} — ${input.episode.name}`
      : `${input.mediaTitle} · ${epCode}`;
  }
  if (input.scope === "season" && input.seasonNumber !== null && input.seasonNumber !== undefined) {
    const seasonLabel =
      translateFromDictionaries("reminders.scopeSeasonLabel", locale, {
        season: input.seasonNumber,
      }) ?? `Season ${input.seasonNumber}`;
    return `${input.mediaTitle} · ${seasonLabel}`;
  }
  return input.mediaTitle;
}

export function formatReminderNotificationContent(input: ReminderFormatInput): {
  targetLabel: string;
  title: string;
  message: string;
} {
  const locale = input.locale?.trim() || "en";
  const targetLabel = formatReminderTargetLabel(input);
  const title =
    translateFromDictionaries("notificationsInbox.typeMediaReminder", locale, {
      title: targetLabel,
    }) ?? `Reminder: ${targetLabel}`;

  const defaultBody =
    translateFromDictionaries("reminders.notificationDefaultBody", locale, {
      title: targetLabel,
    }) ?? `Scheduled reminder for ${targetLabel}.`;

  const message = input.note?.trim() ? input.note.trim() : defaultBody;
  return { targetLabel, title, message };
}

/**
 * Atomically claims due `media_reminders` (`status = 'upcoming' AND remind_at <= NOW()`),
 * inserts an in-app notification in `user_notifications`, enqueues `notification.deliver`
 * jobs for the user's target/enabled external channels, and marks each reminder `sent`.
 */
export async function dispatchDueMediaReminders(
  db: OryvenDatabase,
  logger: Logger,
  batchSize = 25,
): Promise<number> {
  const safeLimit = Math.max(1, Math.min(100, batchSize));

  return withSystemBypassRls(db, async (tx) => {
    const claimedResult = await tx.execute<{
      id: string;
      user_id: string;
      media_item_id: string;
      scope: string;
      season_number: number | null;
      tv_episode_id: string | null;
      channel_id: string | null;
      note: string | null;
    }>(sql`
      UPDATE media_reminders
      SET status = 'sent', sent_at = NOW(), updated_at = NOW()
      WHERE id IN (
        SELECT id
        FROM media_reminders
        WHERE status = 'upcoming'
          AND remind_at IS NOT NULL
          AND remind_at <= NOW()
        ORDER BY remind_at ASC
        LIMIT ${safeLimit}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, user_id, media_item_id, scope, season_number, tv_episode_id, channel_id, note
    `);

    const claimed = Array.from(claimedResult);
    if (claimed.length === 0) {
      return 0;
    }

    const userIds = Array.from(new Set(claimed.map((r) => r.user_id)));
    const mediaIds = Array.from(new Set(claimed.map((r) => r.media_item_id)));
    const episodeIds = Array.from(
      new Set(claimed.map((r) => r.tv_episode_id).filter((id): id is string => Boolean(id))),
    );

    const [userRows, prefRows, mediaRows, episodeRows, channelRows] = await Promise.all([
      tx
        .select({ id: users.id, locale: users.locale })
        .from(users)
        .where(inArray(users.id, userIds)),
      tx
        .select({
          userId: userNotificationPreferences.userId,
          notifyReminders: userNotificationPreferences.notifyReminders,
        })
        .from(userNotificationPreferences)
        .where(inArray(userNotificationPreferences.userId, userIds)),
      tx
        .select({ id: mediaItems.id, title: mediaItems.title, mediaType: mediaItems.mediaType })
        .from(mediaItems)
        .where(inArray(mediaItems.id, mediaIds)),
      episodeIds.length > 0
        ? tx
            .select({
              id: tvEpisodes.id,
              seasonNumber: tvEpisodes.seasonNumber,
              episodeNumber: tvEpisodes.episodeNumber,
              name: tvEpisodes.name,
            })
            .from(tvEpisodes)
            .where(inArray(tvEpisodes.id, episodeIds))
        : Promise.resolve([]),
      tx
        .select()
        .from(notificationChannels)
        .where(
          and(
            inArray(notificationChannels.userId, userIds),
            eq(notificationChannels.enabled, true),
          ),
        ),
    ]);

    const userLocaleById = new Map(userRows.map((u) => [u.id, u.locale]));
    const notifyRemindersByUser = new Map(prefRows.map((p) => [p.userId, p.notifyReminders]));
    const mediaById = new Map(mediaRows.map((m) => [m.id, m]));
    const episodeById = new Map(episodeRows.map((e) => [e.id, e]));
    const channelsByUser = new Map<string, typeof channelRows>();
    for (const ch of channelRows) {
      const list = channelsByUser.get(ch.userId) ?? [];
      list.push(ch);
      channelsByUser.set(ch.userId, list);
    }

    for (const rem of claimed) {
      const media = mediaById.get(rem.media_item_id);
      if (!media) continue;

      const allowReminders = notifyRemindersByUser.get(rem.user_id) ?? true;
      if (!allowReminders) continue;

      const scope =
        rem.scope === "season" || rem.scope === "episode" ? rem.scope : ("media" as const);
      const episode = rem.tv_episode_id ? (episodeById.get(rem.tv_episode_id) ?? null) : null;
      const locale = userLocaleById.get(rem.user_id) ?? "en";

      const { targetLabel, title, message } = formatReminderNotificationContent({
        mediaTitle: media.title,
        mediaType: media.mediaType,
        scope,
        seasonNumber: rem.season_number,
        episode,
        note: rem.note,
        locale,
      });

      const linkPath = media.mediaType === "tv_show" ? `/tv/${media.id}` : `/movies/${media.id}`;

      await tx.insert(userNotifications).values({
        userId: rem.user_id,
        actorId: null,
        type: "media_reminder",
        targetType: scope === "episode" ? "tv_episode" : "media_item",
        targetId: rem.tv_episode_id ?? rem.media_item_id,
        title: "",
        titleParams: { title: targetLabel },
        body: message.slice(0, 500),
        linkPath,
      });

      const userChannels = channelsByUser.get(rem.user_id) ?? [];
      const targetChannels = rem.channel_id
        ? userChannels.filter((ch) => ch.id === rem.channel_id)
        : userChannels;

      for (const ch of targetChannels) {
        await tx.insert(jobQueue).values({
          type: "notification.deliver",
          status: "pending",
          payload: {
            channelId: ch.id,
            provider: ch.provider,
            config: ch.configJson,
            title,
            message,
          },
        });
      }
    }

    logger.info("worker.reminders.dispatched", { count: claimed.length });
    return claimed.length;
  });
}
