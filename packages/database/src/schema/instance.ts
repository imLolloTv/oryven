import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { installationStatusEnum } from "./enums.ts";
import { users } from "./users.ts";

/**
 * Singleton installation state (always id = 1).
 * Tracks UNINITIALIZED -> INITIALIZED transition, stores ONLY the SHA-256 hash
 * of the one-time setup token while UNINITIALIZED, and persists admin registration mode (PD-029).
 */
export const instanceState = pgTable(
  "instance_state",
  {
    id: integer("id").default(1).primaryKey(),
    status: installationStatusEnum("status").default("UNINITIALIZED").notNull(),
    setupTokenHash: varchar("setup_token_hash", { length: 64 }),
    registrationMode: varchar("registration_mode", { length: 32 }),
    telemetryEnabled: boolean("telemetry_enabled").default(true).notNull(),
    initializedAt: timestamp("initialized_at", { withTimezone: true }),
    initializedByUserId: uuid("initialized_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [check("instance_state_singleton_chk", sql`${table.id} = 1`)],
);

/**
 * Admin-issued registration invite tokens (PD-029).
 * Only SHA-256 hex digests of invite tokens are stored server-side.
 */
export const registrationInvites = pgTable(
  "registration_invites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    label: varchar("label", { length: 128 }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    maxUses: integer("max_uses").default(1).notNull(),
    useCount: integer("use_count").default(0).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("registration_invites_created_idx").on(table.createdAt)],
);

export type InstanceStateRow = typeof instanceState.$inferSelect;
export type NewInstanceStateRow = typeof instanceState.$inferInsert;
export type RegistrationInviteRow = typeof registrationInvites.$inferSelect;
export type NewRegistrationInviteRow = typeof registrationInvites.$inferInsert;
