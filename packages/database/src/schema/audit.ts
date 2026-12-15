import { index, jsonb, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { users } from "./users.ts";

/**
 * Unified System Log & Audit Log table (#126).
 * Persists structured security/admin audit events and system operational events.
 * Sensitive secrets (passwords, tokens, API keys, SMTP secrets) must NEVER be stored here.
 */
export const systemAuditLogs = pgTable(
  "system_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    logType: varchar("log_type", { length: 16 }).default("audit").notNull(), // "audit" | "system"
    category: varchar("category", { length: 32 }).notNull(), // "auth" | "users" | "invites" | "instance" | "email" | "plugins" | "moderation" | "system"
    action: varchar("action", { length: 80 }).notNull(),
    severity: varchar("severity", { length: 16 }).default("info").notNull(), // "info" | "warn" | "error" | "critical"
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorUsername: varchar("actor_username", { length: 64 }),
    targetType: varchar("target_type", { length: 48 }),
    targetId: varchar("target_id", { length: 128 }),
    message: text("message").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}).notNull(),
    ipAddress: varchar("ip_address", { length: 64 }),
    requestId: varchar("request_id", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("system_audit_logs_created_at_idx").on(table.createdAt),
    index("system_audit_logs_type_created_idx").on(table.logType, table.createdAt),
    index("system_audit_logs_category_created_idx").on(table.category, table.createdAt),
    index("system_audit_logs_severity_created_idx").on(table.severity, table.createdAt),
    index("system_audit_logs_actor_created_idx").on(table.actorUserId, table.createdAt),
  ],
);

export type SystemAuditLogRow = typeof systemAuditLogs.$inferSelect;
export type NewSystemAuditLogRow = typeof systemAuditLogs.$inferInsert;
