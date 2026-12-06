import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { mediaItems } from "./catalog.ts";
import { users } from "./users.ts";

/**
 * Private personal media collections.
 * Protected by server-side ownership checks AND PostgreSQL Row Level Security.
 */
export const collections = pgTable(
  "collections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 128 }).notNull(),
    description: text("description"),
    visibility: varchar("visibility", { length: 32 }).default("private").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("collections_user_updated_idx").on(table.userId, table.updatedAt)],
);

/**
 * Explicitly ordered items within a user's private collection.
 * Denormalizes `user_id` so PostgreSQL RLS validates ownership directly on every row.
 */
export const collectionItems = pgTable(
  "collection_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mediaItemId: uuid("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "restrict" }),
    position: integer("position").notNull(),
    notes: text("notes"),
    addedAt: timestamp("added_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("collection_items_collection_media_uidx").on(table.collectionId, table.mediaItemId),
    index("collection_items_collection_position_idx").on(table.collectionId, table.position),
    index("collection_items_user_idx").on(table.userId),
  ],
);

export type CollectionRow = typeof collections.$inferSelect;
export type NewCollectionRow = typeof collections.$inferInsert;
export type CollectionItemRow = typeof collectionItems.$inferSelect;
export type NewCollectionItemRow = typeof collectionItems.$inferInsert;
