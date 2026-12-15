import { type OryvenDatabase, systemAuditLogs } from "@oryven/database";
import { and, count, desc, eq, gte, ilike, lte, or, type SQL } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../../types.ts";

export type AuditLogType = "audit" | "system";
export type AuditLogSeverity = "info" | "warn" | "error" | "critical";
export type AuditLogCategory =
  | "auth"
  | "users"
  | "invites"
  | "instance"
  | "email"
  | "plugins"
  | "moderation"
  | "system";

const SENSITIVE_KEY_PATTERN =
  /pass(word|phrase)?|secret|token|api[-_]?key|auth(orization)?|cookie|session|hash|credential|private[-_]?key|smtpPassword|relayApiKey|accessToken|refreshToken|clientSecret/i;

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 5) return "[truncated]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = sanitizeValue(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

export function sanitizeLogMetadata(metadata?: Record<string, unknown>): Record<string, unknown> {
  if (!metadata) return {};
  return sanitizeValue(metadata, 0) as Record<string, unknown>;
}

export function extractRequestIp(c: Context<AppEnv>): string | null {
  const forwarded = c.req.header("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = c.req.header("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return null;
}

export interface RecordLogInput {
  logType?: AuditLogType;
  category: AuditLogCategory;
  action: string;
  severity?: AuditLogSeverity;
  actorUserId?: string | null;
  actorUsername?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  message: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  requestId?: string | null;
}

/**
 * Persists a structured audit or system log entry.
 * Best-effort: never throws into the caller's primary request flow.
 */
export async function recordAuditLog(db: OryvenDatabase, input: RecordLogInput): Promise<void> {
  try {
    await db.insert(systemAuditLogs).values({
      logType: input.logType ?? "audit",
      category: input.category,
      action: input.action.slice(0, 80),
      severity: input.severity ?? "info",
      actorUserId: input.actorUserId ?? null,
      actorUsername: input.actorUsername ? input.actorUsername.slice(0, 64) : null,
      targetType: input.targetType ? input.targetType.slice(0, 48) : null,
      targetId: input.targetId ? input.targetId.slice(0, 128) : null,
      message: input.message.slice(0, 2000),
      metadata: sanitizeLogMetadata(input.metadata),
      ipAddress: input.ipAddress ? input.ipAddress.slice(0, 64) : null,
      requestId: input.requestId ? input.requestId.slice(0, 64) : null,
    });
  } catch {
    // Logging must never break business operations
  }
}

export interface QueryAuditLogsFilters {
  logType?: AuditLogType;
  category?: string;
  action?: string;
  severity?: AuditLogSeverity;
  actor?: string;
  q?: string;
  from?: Date;
  to?: Date;
  page: number;
  pageSize: number;
}

export async function queryAuditLogs(db: OryvenDatabase, filters: QueryAuditLogsFilters) {
  const conditions: SQL[] = [];

  if (filters.logType) {
    conditions.push(eq(systemAuditLogs.logType, filters.logType));
  }
  if (filters.category) {
    conditions.push(eq(systemAuditLogs.category, filters.category));
  }
  if (filters.action) {
    conditions.push(ilike(systemAuditLogs.action, `%${filters.action}%`));
  }
  if (filters.severity) {
    conditions.push(eq(systemAuditLogs.severity, filters.severity));
  }
  if (filters.actor) {
    conditions.push(ilike(systemAuditLogs.actorUsername, `%${filters.actor}%`));
  }
  if (filters.from) {
    conditions.push(gte(systemAuditLogs.createdAt, filters.from));
  }
  if (filters.to) {
    conditions.push(lte(systemAuditLogs.createdAt, filters.to));
  }
  if (filters.q) {
    const pattern = `%${filters.q}%`;
    const searchCond = or(
      ilike(systemAuditLogs.message, pattern),
      ilike(systemAuditLogs.action, pattern),
      ilike(systemAuditLogs.actorUsername, pattern),
      ilike(systemAuditLogs.targetId, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (filters.page - 1) * filters.pageSize;

  const [totalRow, rows] = await Promise.all([
    db.select({ total: count() }).from(systemAuditLogs).where(whereClause),
    db
      .select()
      .from(systemAuditLogs)
      .where(whereClause)
      .orderBy(desc(systemAuditLogs.createdAt))
      .limit(filters.pageSize)
      .offset(offset),
  ]);

  const totalItems = Number(totalRow[0]?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalItems / filters.pageSize));

  return {
    items: rows.map((row) => ({
      id: row.id,
      logType: row.logType as AuditLogType,
      category: row.category,
      action: row.action,
      severity: row.severity as AuditLogSeverity,
      actorUserId: row.actorUserId,
      actorUsername: row.actorUsername,
      targetType: row.targetType,
      targetId: row.targetId,
      message: row.message,
      metadata: row.metadata ?? {},
      ipAddress: row.ipAddress,
      requestId: row.requestId,
      createdAt: row.createdAt.toISOString(),
    })),
    pagination: {
      page: filters.page,
      pageSize: filters.pageSize,
      totalItems,
      totalPages,
    },
  };
}
