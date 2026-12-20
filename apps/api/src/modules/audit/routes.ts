import type { OpenAPIHono } from "@hono/zod-openapi";
import type { OryvenDatabase } from "@oryven/database";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { requireRole } from "../authorization/middleware.ts";
import { type AuditLogSeverity, type AuditLogType, queryAuditLogs } from "./service.ts";

export interface AuditRoutesDependencies {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
}

const VALID_LOG_TYPES = new Set<AuditLogType>(["audit", "system"]);
const VALID_SEVERITIES = new Set<AuditLogSeverity>(["info", "warn", "error", "critical"]);

export function registerAuditRoutes(app: OpenAPIHono<AppEnv>, deps: AuditRoutesDependencies): void {
  app.use("/api/v1/admin/logs", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/admin/logs/*", deps.requireAuth, requireRole("ADMIN"));

  app.get("/api/v1/admin/logs", async (c) => {
    const rawLogType = c.req.query("logType")?.trim();
    const rawSeverity = c.req.query("severity")?.trim();
    const category = c.req.query("category")?.trim() || undefined;
    const action = c.req.query("action")?.trim() || undefined;
    const actor = c.req.query("actor")?.trim() || undefined;
    const q = c.req.query("q")?.trim() || undefined;
    const rawFrom = c.req.query("from")?.trim();
    const rawTo = c.req.query("to")?.trim();
    const page = Math.max(1, Number.parseInt(c.req.query("page") ?? "1", 10) || 1);
    const pageSize = Math.min(
      100,
      Math.max(1, Number.parseInt(c.req.query("pageSize") ?? "30", 10) || 30),
    );

    const logType =
      rawLogType && VALID_LOG_TYPES.has(rawLogType as AuditLogType)
        ? (rawLogType as AuditLogType)
        : undefined;
    const severity =
      rawSeverity && VALID_SEVERITIES.has(rawSeverity as AuditLogSeverity)
        ? (rawSeverity as AuditLogSeverity)
        : undefined;

    let from: Date | undefined;
    if (rawFrom) {
      const parsed = new Date(rawFrom);
      if (!Number.isNaN(parsed.getTime())) from = parsed;
    }

    let to: Date | undefined;
    if (rawTo) {
      const parsed = new Date(rawTo);
      if (!Number.isNaN(parsed.getTime())) {
        // If only a YYYY-MM-DD date string was passed, include the full day
        if (/^\d{4}-\d{2}-\d{2}$/.test(rawTo)) {
          parsed.setUTCHours(23, 59, 59, 999);
        }
        to = parsed;
      }
    }

    const result = await queryAuditLogs(deps.db, {
      logType,
      category,
      action,
      severity,
      actor,
      q,
      from,
      to,
      page,
      pageSize,
    });

    return c.json(result, 200);
  });
}
