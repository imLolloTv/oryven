import type { Logger } from "@oryven/config";
import { type OryvenDatabase, systemAuditLogs } from "@oryven/database";
import { and, count, desc, eq, gte, ilike, lt, lte, or, type SQL } from "drizzle-orm";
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
  | "community"
  | "library"
  | "activity"
  | "collections"
  | "calendar"
  | "import"
  | "system";

const MAX_TRACKED_REQUEST_IDS = 1000;
const recentLoggedRequestIds = new Set<string>();
let auditWriteFailureCount = 0;
let lastPruneAtMs = 0;
const PRUNE_INTERVAL_MS = 24 * 60 * 60 * 1000;

export function markRequestAuditLogged(requestId?: string | null): void {
  if (!requestId) return;
  recentLoggedRequestIds.add(requestId);
  if (recentLoggedRequestIds.size > MAX_TRACKED_REQUEST_IDS) {
    const oldest = recentLoggedRequestIds.values().next().value;
    if (oldest) recentLoggedRequestIds.delete(oldest);
  }
}

export function hasRequestAuditLogged(requestId?: string | null): boolean {
  if (!requestId) return false;
  return recentLoggedRequestIds.has(requestId);
}

export function getAuditWriteFailureCount(): number {
  return auditWriteFailureCount;
}

export function resetAuditWriteFailureCount(): void {
  auditWriteFailureCount = 0;
}

export function resolveAuditRetentionDays(): number {
  const raw = Number.parseInt(process.env.AUDIT_LOG_RETENTION_DAYS ?? "90", 10);
  return Number.isFinite(raw) && raw >= 7 ? Math.min(raw, 3650) : 90;
}

export async function pruneOldAuditLogs(
  db: OryvenDatabase,
  retentionDays = resolveAuditRetentionDays(),
): Promise<number> {
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  const deleted = await db
    .delete(systemAuditLogs)
    .where(lt(systemAuditLogs.createdAt, cutoff))
    .returning({ id: systemAuditLogs.id });
  return deleted.length;
}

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
 * Best-effort: never throws into the caller's primary request flow,
 * but counts and reports write failures to system logs (#180).
 */
export async function recordAuditLog(
  db: OryvenDatabase,
  input: RecordLogInput,
  logger?: Logger,
): Promise<void> {
  if (input.requestId) {
    markRequestAuditLogged(input.requestId);
  }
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

    const now = Date.now();
    if (now - lastPruneAtMs > PRUNE_INTERVAL_MS) {
      lastPruneAtMs = now;
      void pruneOldAuditLogs(db).catch(() => {
        // Best-effort retention cleanup
      });
    }
  } catch (err) {
    auditWriteFailureCount += 1;
    const msg = err instanceof Error ? err.message : String(err);
    if (logger) {
      logger.warn("audit.write_failed", {
        category: input.category,
        action: input.action,
        failureCount: auditWriteFailureCount,
        error: msg,
      });
    } else {
      console.warn(`[oryven:audit] write failed (#${auditWriteFailureCount}): ${msg}`);
    }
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
