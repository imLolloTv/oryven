import { index, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { users } from "./users.ts";

/**
 * Server-side user sessions.
 * Raw session tokens are never stored; only SHA-256 hex digests are persisted.
 */
export const userSessions = pgTable(
  "user_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    userAgent: varchar("user_agent", { length: 512 }),
    ipAddress: varchar("ip_address", { length: 64 }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("user_sessions_user_id_idx").on(table.userId),
    index("user_sessions_expires_at_idx").on(table.expiresAt),
  ],
);

/**
 * Short-lived single-use OIDC PKCE + state + nonce records.
 */
export const oidcAuthStates = pgTable(
  "oidc_auth_states",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    state: varchar("state", { length: 128 }).notNull().unique(),
    nonce: varchar("nonce", { length: 128 }).notNull(),
    codeVerifier: varchar("code_verifier", { length: 128 }).notNull(),
    purpose: varchar("purpose", { length: 32 }).default("login").notNull(),
    setupTokenHash: varchar("setup_token_hash", { length: 64 }),
    inviteTokenHash: varchar("invite_token_hash", { length: 64 }),
    redirectTo: varchar("redirect_to", { length: 512 }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("oidc_auth_states_expires_at_idx").on(table.expiresAt)],
);

export type UserSessionRow = typeof userSessions.$inferSelect;
export type NewUserSessionRow = typeof userSessions.$inferInsert;
export type OidcAuthStateRow = typeof oidcAuthStates.$inferSelect;
export type NewOidcAuthStateRow = typeof oidcAuthStates.$inferInsert;
