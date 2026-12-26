import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { mediaItems, tvEpisodes } from "./catalog.ts";
import { users } from "./users.ts";

export const notificationChannels = pgTable(
  "notification_channels",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 128 }).notNull(),
    provider: varchar("provider", { length: 32 }).notNull(),
    configJson: jsonb("config_json").$type<Record<string, unknown>>().notNull().default({}),
    enabled: boolean("enabled").notNull().default(true),
    lastTestStatus: varchar("last_test_status", { length: 32 }),
    lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("notification_channels_user_id_idx").on(table.userId),
    index("notification_channels_provider_idx").on(table.provider),
  ],
);

export type NotificationChannelRow = typeof notificationChannels.$inferSelect;
export type NewNotificationChannelRow = typeof notificationChannels.$inferInsert;

export const mediaReminders = pgTable(
  "media_reminders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mediaItemId: uuid("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "cascade" }),
    scope: varchar("scope", { length: 16 }).notNull().default("media"),
    seasonNumber: integer("season_number"),
    tvEpisodeId: uuid("tv_episode_id").references(() => tvEpisodes.id, {
      onDelete: "cascade",
    }),
    channelId: uuid("channel_id").references(() => notificationChannels.id, {
      onDelete: "set null",
    }),
    remindAt: timestamp("remind_at", { withTimezone: true }),
    offsetDays: integer("offset_days").notNull().default(0),
    notifyTime: varchar("notify_time", { length: 5 }).notNull().default("09:00"),
    status: varchar("status", { length: 32 }).notNull().default("upcoming"),
    note: varchar("note", { length: 500 }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("media_reminders_user_id_idx").on(table.userId),
    index("media_reminders_status_remind_at_idx").on(table.status, table.remindAt),
    index("media_reminders_media_item_id_idx").on(table.mediaItemId),
    index("media_reminders_tv_episode_id_idx").on(table.tvEpisodeId),
  ],
);

export type MediaReminderRow = typeof mediaReminders.$inferSelect;
export type NewMediaReminderRow = typeof mediaReminders.$inferInsert;

/**
 * Deduplication log for release-driven media reminders (tracks which movie or
 * TV episodes have already triggered a notification for a given reminder).
 */
export const mediaReminderDeliveries = pgTable(
  "media_reminder_deliveries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reminderId: uuid("reminder_id")
      .notNull()
      .references(() => mediaReminders.id, { onDelete: "cascade" }),
    tvEpisodeId: uuid("tv_episode_id").references(() => tvEpisodes.id, {
      onDelete: "cascade",
    }),
    deliveryKey: varchar("delivery_key", { length: 64 }).notNull(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("media_reminder_deliveries_unique_idx").on(table.reminderId, table.deliveryKey),
  ],
);

export type MediaReminderDeliveryRow = typeof mediaReminderDeliveries.$inferSelect;

/**
 * Instance-level notification channels managed exclusively by admins (#77).
 * Users can opt in/out of enabled channels without reading or modifying secrets.
 */
export const instanceNotificationChannels = pgTable(
  "instance_notification_channels",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 128 }).notNull(),
    provider: varchar("provider", { length: 32 }).notNull(),
    configJson: jsonb("config_json").$type<Record<string, unknown>>().notNull().default({}),
    enabled: boolean("enabled").notNull().default(true),
    lastTestStatus: varchar("last_test_status", { length: 32 }),
    lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("instance_notification_channels_provider_idx").on(table.provider)],
);

/**
 * Per-user PWA Web Push subscriptions (#77).
 */
export const userPushSubscriptions = pgTable(
  "user_push_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: varchar("endpoint", { length: 2048 }).notNull(),
    p256dh: varchar("p256dh", { length: 512 }).notNull(),
    auth: varchar("auth", { length: 256 }).notNull(),
    userAgent: varchar("user_agent", { length: 512 }),
    isActive: boolean("is_active").notNull().default(true),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    lastError: varchar("last_error", { length: 500 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("user_push_subscriptions_user_id_idx").on(table.userId)],
);

/**
 * Per-user notification preferences controlling PWA push, enabled instance channels,
 * and event categories (#77).
 */
export const userNotificationPreferences = pgTable("user_notification_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  webPushEnabled: boolean("web_push_enabled").notNull().default(true),
  enabledChannelIds: jsonb("enabled_channel_ids").$type<string[]>().notNull().default([]),
  notifyNewEpisodes: boolean("notify_new_episodes").notNull().default(true),
  notifyReminders: boolean("notify_reminders").notNull().default(true),
  notifyCommunity: boolean("notify_community").notNull().default(true),
  notifySystem: boolean("notify_system").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Per-user in-app notifications inbox (#210) protected by PostgreSQL RLS.
 */
export const userNotifications = pgTable(
  "user_notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    type: varchar("type", { length: 64 }).notNull(),
    targetType: varchar("target_type", { length: 64 }),
    targetId: uuid("target_id"),
    title: varchar("title", { length: 255 }).notNull().default(""),
    titleParams: jsonb("title_params").$type<Record<string, string | number>>(),
    body: varchar("body", { length: 500 }),
    linkPath: varchar("link_path", { length: 512 }),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("user_notifications_user_created_idx").on(table.userId, table.createdAt)],
);

export type UserNotificationRow = typeof userNotifications.$inferSelect;
export type NewUserNotificationRow = typeof userNotifications.$inferInsert;

export type InstanceNotificationChannelRow = typeof instanceNotificationChannels.$inferSelect;
export type UserPushSubscriptionRow = typeof userPushSubscriptions.$inferSelect;
export type UserNotificationPreferencesRow = typeof userNotificationPreferences.$inferSelect;
