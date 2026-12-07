import { boolean, index, jsonb, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { mediaItems } from "./catalog.ts";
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
    channelId: uuid("channel_id").references(() => notificationChannels.id, {
      onDelete: "set null",
    }),
    remindAt: timestamp("remind_at", { withTimezone: true }),
    status: varchar("status", { length: 32 }).notNull().default("needs_scheduling"),
    note: varchar("note", { length: 500 }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("media_reminders_user_id_idx").on(table.userId),
    index("media_reminders_status_remind_at_idx").on(table.status, table.remindAt),
    index("media_reminders_media_item_id_idx").on(table.mediaItemId),
  ],
);

export type MediaReminderRow = typeof mediaReminders.$inferSelect;
export type NewMediaReminderRow = typeof mediaReminders.$inferInsert;
