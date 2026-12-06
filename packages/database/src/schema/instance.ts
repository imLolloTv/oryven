import { sql } from "drizzle-orm";
import { check, integer, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { installationStatusEnum } from "./enums.ts";
import { users } from "./users.ts";

/**
 * Singleton installation state (always id = 1).
 * Tracks UNINITIALIZED -> INITIALIZED transition and stores ONLY the SHA-256 hash
 * of the one-time setup token while UNINITIALIZED.
 */
export const instanceState = pgTable(
  "instance_state",
  {
    id: integer("id").default(1).primaryKey(),
    status: installationStatusEnum("status").default("UNINITIALIZED").notNull(),
    setupTokenHash: varchar("setup_token_hash", { length: 64 }),
    initializedAt: timestamp("initialized_at", { withTimezone: true }),
    initializedByUserId: uuid("initialized_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [check("instance_state_singleton_chk", sql`${table.id} = 1`)],
);

export type InstanceStateRow = typeof instanceState.$inferSelect;
export type NewInstanceStateRow = typeof instanceState.$inferInsert;
