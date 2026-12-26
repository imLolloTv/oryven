import { z } from "zod";

export const notificationProviderSchema = z.enum([
  "discord",
  "telegram",
  "email_smtp",
  "gotify",
  "ntfy",
  "apprise",
  "webhook",
]);
export type NotificationProvider = z.infer<typeof notificationProviderSchema>;

export const reminderStatusSchema = z.enum(["upcoming", "needs_scheduling", "sent", "dismissed"]);
export type ReminderStatus = z.infer<typeof reminderStatusSchema>;

export const reminderScopeSchema = z.enum(["media", "season", "episode"]);
export type ReminderScope = z.infer<typeof reminderScopeSchema>;

export const createNotificationChannelSchema = z
  .object({
    name: z.string().trim().min(1).max(128),
    provider: notificationProviderSchema,
    config: z.record(z.string(), z.unknown()).default({}),
    enabled: z.boolean().default(true),
  })
  .strict();
export type CreateNotificationChannelInput = z.infer<typeof createNotificationChannelSchema>;

export const updateNotificationChannelSchema = z
  .object({
    name: z.string().trim().min(1).max(128).optional(),
    config: z.record(z.string(), z.unknown()).optional(),
    enabled: z.boolean().optional(),
  })
  .strict();
export type UpdateNotificationChannelInput = z.infer<typeof updateNotificationChannelSchema>;

export const notificationChannelDtoSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  provider: notificationProviderSchema,
  configPreview: z.record(z.string(), z.string()),
  enabled: z.boolean(),
  lastTestStatus: z.string().nullable(),
  lastTestedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type NotificationChannelDto = z.infer<typeof notificationChannelDtoSchema>;

const NOTIFY_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const createMediaReminderSchema = z
  .object({
    mediaItemId: z.string().uuid(),
    scope: reminderScopeSchema.default("media"),
    seasonNumber: z.number().int().min(0).nullable().optional(),
    tvEpisodeId: z.string().uuid().nullable().optional(),
    channelId: z.string().uuid().nullable().optional(),
    offsetDays: z.number().int().min(-30).max(30).default(0),
    notifyTime: z.string().regex(NOTIFY_TIME_RE).default("09:00"),
    remindAt: z.string().datetime().nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
  })
  .strict();
export type CreateMediaReminderInput = z.infer<typeof createMediaReminderSchema>;

export const updateMediaReminderSchema = z
  .object({
    channelId: z.string().uuid().nullable().optional(),
    offsetDays: z.number().int().min(-30).max(30).optional(),
    notifyTime: z.string().regex(NOTIFY_TIME_RE).optional(),
    remindAt: z.string().datetime().nullable().optional(),
    status: reminderStatusSchema.optional(),
    note: z.string().trim().max(500).nullable().optional(),
  })
  .strict();
export type UpdateMediaReminderInput = z.infer<typeof updateMediaReminderSchema>;

export const mediaReminderDtoSchema = z.object({
  id: z.string().uuid(),
  mediaItemId: z.string().uuid(),
  scope: reminderScopeSchema,
  seasonNumber: z.number().int().nullable(),
  tvEpisodeId: z.string().uuid().nullable(),
  channelId: z.string().uuid().nullable(),
  offsetDays: z.number().int(),
  notifyTime: z.string(),
  remindAt: z.string().nullable(),
  status: reminderStatusSchema,
  note: z.string().nullable(),
  sentAt: z.string().nullable(),
  mediaItem: z.object({
    id: z.string().uuid(),
    title: z.string(),
    mediaType: z.string(),
    posterUrl: z.string().nullable(),
    releaseDate: z.string().nullable().optional(),
  }),
  episode: z
    .object({
      id: z.string().uuid(),
      seasonNumber: z.number().int(),
      episodeNumber: z.number().int(),
      name: z.string(),
      airDate: z.string().nullable(),
    })
    .nullable()
    .optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MediaReminderDto = z.infer<typeof mediaReminderDtoSchema>;
