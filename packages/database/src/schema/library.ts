import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { mediaItems } from "./catalog.ts";
import { libraryStatusEnum } from "./enums.ts";
import { users } from "./users.ts";

/**
 * Personal user library entries.
 * Protected by server-side ownership checks AND PostgreSQL Row Level Security.
 * References `media_items` with RESTRICT so global catalog edits cannot silently wipe user libraries.
 */
export const userMedia = pgTable(
  "user_media",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mediaItemId: uuid("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "restrict" }),
    status: libraryStatusEnum("status").default("planned").notNull(),
    inWatchlist: boolean("in_watchlist").default(false).notNull(),
    rating: numeric("rating", { precision: 3, scale: 1 }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("user_media_user_media_item_uidx").on(table.userId, table.mediaItemId),
    index("user_media_user_status_idx").on(table.userId, table.status),
    index("user_media_user_watchlist_idx").on(table.userId, table.inWatchlist),
    check(
      "user_media_rating_range_chk",
      sql`${table.rating} IS NULL OR (${table.rating} >= 0 AND ${table.rating} <= 10)`,
    ),
  ],
);

export type UserMediaRow = typeof userMedia.$inferSelect;
export type NewUserMediaRow = typeof userMedia.$inferInsert;
