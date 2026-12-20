import type { Logger } from "@oryven/config";
import type { OryvenDatabase } from "@oryven/database";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import {
  type AuditLogCategory,
  type AuditLogSeverity,
  extractRequestIp,
  hasRequestAuditLogged,
  recordAuditLog,
} from "./service.ts";

export interface ClassifiedAuditEvent {
  category: AuditLogCategory;
  action: string;
  targetType: string | null;
  targetId: string | null;
  severity: AuditLogSeverity;
  message: string;
}

const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function inferCategoryFromPath(path: string): AuditLogCategory {
  if (path.startsWith("/api/v1/moderation")) return "moderation";
  if (path.startsWith("/api/v1/community")) return "community";
  if (path.startsWith("/api/v1/collections")) return "collections";
  if (path.startsWith("/api/v1/library") || path.startsWith("/api/v1/catalog")) return "library";
  if (
    path.startsWith("/api/v1/activity") ||
    path.startsWith("/api/v1/movies") ||
    path.startsWith("/api/v1/tv") ||
    path.startsWith("/api/v1/anime")
  ) {
    return "activity";
  }
  if (
    path.startsWith("/api/v1/plugins") ||
    path.startsWith("/api/v1/admin/plugins") ||
    path.startsWith("/api/v1/p/")
  ) {
    return "plugins";
  }
  if (path.startsWith("/api/v1/calendar")) return "calendar";
  if (path.startsWith("/api/v1/import") || path.startsWith("/api/v1/export")) return "import";
  if (path.startsWith("/api/v1/auth") || path.startsWith("/api/v1/bootstrap")) return "auth";
  if (path.startsWith("/api/v1/admin/invites")) return "invites";
  if (path.startsWith("/api/v1/admin/email")) return "email";
  if (path.startsWith("/api/v1/admin/instance") || path.startsWith("/api/v1/admin/updates")) {
    return "instance";
  }
  if (
    path.startsWith("/api/v1/users") ||
    path.startsWith("/api/v1/admin/users") ||
    path.startsWith("/api/v1/notifications")
  ) {
    return "users";
  }
  return "system";
}

function shouldAuditDeniedRead(path: string, status: number): boolean {
  if (status === 403) return true;
  if (
    status === 404 &&
    (path.startsWith("/api/v1/collections/") ||
      path.startsWith("/api/v1/community/") ||
      path.startsWith("/api/v1/moderation/") ||
      path.startsWith("/api/v1/admin/"))
  ) {
    return true;
  }
  return false;
}

/**
 * Maps an API request (method, path, HTTP status) to a structured audit event (#180).
 * Returns null for ordinary reads (GET 200/304) and 5xx errors (logged by error-handler).
 */
export function classifyAuditEvent(
  rawMethod: string,
  path: string,
  status: number,
): ClassifiedAuditEvent | null {
  const method = rawMethod.toUpperCase();
  if (status >= 500 || !path.startsWith("/api/v1/")) {
    return null;
  }
  // Never log reads of the audit log itself unless denied
  if (path.startsWith("/api/v1/admin/logs") && method === "GET" && status < 400) {
    return null;
  }

  const isMutation = MUTATION_METHODS.has(method);
  if (!isMutation && !shouldAuditDeniedRead(path, status)) {
    return null;
  }

  const category = inferCategoryFromPath(path);
  const denied = status === 401 || status === 403 || (!isMutation && status === 404);
  if (denied) {
    return {
      category,
      action: `${category}.access_denied`,
      targetType: "endpoint",
      targetId: path.slice(0, 128),
      severity: "warn",
      message: `Access denied (${status}) on ${method} ${path}`,
    };
  }

  // ── Community ───────────────────────────────────────────────────────────────
  if (path === "/api/v1/community/privacy") {
    return {
      category: "community",
      action: "community.privacy_update",
      targetType: "privacy_settings",
      targetId: null,
      severity: "info",
      message: "Updated community privacy settings",
    };
  }
  let match = path.match(/^\/api\/v1\/community\/users\/([^/]+)\/(follow|friend|block|mute)$/);
  if (match) {
    const [, targetId, verb] = match;
    const actionName = method === "DELETE" ? `community.un${verb}` : `community.${verb}`;
    return {
      category: "community",
      action: actionName,
      targetType: "user",
      targetId: targetId ?? null,
      severity: verb === "block" ? "warn" : "info",
      message: `${method === "DELETE" ? "Removed" : "Applied"} ${verb} on user ${targetId}`,
    };
  }
  match = path.match(/^\/api\/v1\/community\/(follows|friendships)\/([^/]+)\/accept$/);
  if (match) {
    const [, kind, targetId] = match;
    return {
      category: "community",
      action: kind === "follows" ? "community.follow_accept" : "community.friend_accept",
      targetType: kind === "follows" ? "follow" : "friendship",
      targetId: targetId ?? null,
      severity: "info",
      message: `Accepted ${kind === "follows" ? "follow" : "friend"} request ${targetId}`,
    };
  }
  if (path === "/api/v1/community/reviews") {
    return {
      category: "community",
      action: "community.review_upsert",
      targetType: "review",
      targetId: null,
      severity: "info",
      message: "Created or updated a community review",
    };
  }
  match = path.match(/^\/api\/v1\/community\/reviews\/([^/]+)$/);
  if (match && method === "DELETE") {
    return {
      category: "community",
      action: "community.review_delete",
      targetType: "review",
      targetId: match[1] ?? null,
      severity: "info",
      message: `Deleted community review ${match[1]}`,
    };
  }
  if (path === "/api/v1/community/comments") {
    return {
      category: "community",
      action: "community.comment_create",
      targetType: "comment",
      targetId: null,
      severity: "info",
      message: "Posted a community comment",
    };
  }
  if (path === "/api/v1/community/reactions/toggle") {
    return {
      category: "community",
      action: "community.reaction_toggle",
      targetType: "reaction",
      targetId: null,
      severity: "info",
      message: "Toggled a community reaction",
    };
  }

  // ── Moderation ──────────────────────────────────────────────────────────────
  if (path === "/api/v1/moderation/reports") {
    return {
      category: "moderation",
      action: "moderation.report_create",
      targetType: "moderation_report",
      targetId: null,
      severity: "warn",
      message: "Submitted a moderation report",
    };
  }
  match = path.match(/^\/api\/v1\/moderation\/reports\/([^/]+)\/resolve$/);
  if (match) {
    return {
      category: "moderation",
      action: "moderation.report_resolve",
      targetType: "moderation_report",
      targetId: match[1] ?? null,
      severity: "warn",
      message: `Resolved moderation report ${match[1]}`,
    };
  }
  if (path === "/api/v1/moderation/appeals") {
    return {
      category: "moderation",
      action: "moderation.appeal_create",
      targetType: "moderation_appeal",
      targetId: null,
      severity: "info",
      message: "Submitted a moderation appeal",
    };
  }
  match = path.match(/^\/api\/v1\/moderation\/appeals\/([^/]+)\/resolve$/);
  if (match) {
    return {
      category: "moderation",
      action: "moderation.appeal_resolve",
      targetType: "moderation_appeal",
      targetId: match[1] ?? null,
      severity: "warn",
      message: `Resolved moderation appeal ${match[1]}`,
    };
  }

  // ── Collections & Collaborators ─────────────────────────────────────────────
  match = path.match(/^\/api\/v1\/collections\/([^/]+)\/collaborators(?:\/([^/]+))?$/);
  if (match) {
    return {
      category: "collections",
      action:
        method === "DELETE" ? "collections.collaborator_remove" : "collections.collaborator_add",
      targetType: "collection",
      targetId: match[1] ?? null,
      severity: "info",
      message: `${method === "DELETE" ? "Removed" : "Added"} collaborator on collection ${match[1]}`,
    };
  }
  match = path.match(/^\/api\/v1\/collections\/([^/]+)\/items(?:\/reorder|\/([^/]+))?$/);
  if (match) {
    const action = path.endsWith("/reorder")
      ? "collections.items_reorder"
      : method === "DELETE"
        ? "collections.item_remove"
        : "collections.item_add";
    return {
      category: "collections",
      action,
      targetType: "collection",
      targetId: match[1] ?? null,
      severity: "info",
      message: `Updated items in collection ${match[1]} (${action})`,
    };
  }
  match = path.match(/^\/api\/v1\/collections(?:\/([^/]+))?$/);
  if (match) {
    const action =
      method === "POST"
        ? "collections.create"
        : method === "DELETE"
          ? "collections.delete"
          : "collections.update";
    return {
      category: "collections",
      action,
      targetType: "collection",
      targetId: match[1] ?? null,
      severity: "info",
      message: `${method} collection${match[1] ? ` ${match[1]}` : ""}`,
    };
  }

  // ── Plugins & Plugin Custom Routes ──────────────────────────────────────────
  match = path.match(/^\/api\/v1\/p\/([^/]+)(\/.*)?$/);
  if (match) {
    return {
      category: "plugins",
      action: "plugins.route_action",
      targetType: "plugin",
      targetId: match[1] ?? null,
      severity: "info",
      message: `Plugin route ${method} /p/${match[1]}${match[2] ?? ""}`,
    };
  }
  if (path.startsWith("/api/v1/admin/plugins/install")) {
    return {
      category: "plugins",
      action: "plugins.install",
      targetType: "plugin",
      targetId: null,
      severity: "info",
      message: `Installed plugin via ${path}`,
    };
  }
  match = path.match(/^\/api\/v1\/(?:admin\/)?plugins\/([^/]+)(?:\/(update|config))?$/);
  if (match) {
    const [, pluginId, sub] = match;
    const action =
      sub === "update"
        ? "plugins.update"
        : sub === "config"
          ? "plugins.config_update"
          : method === "DELETE"
            ? "plugins.uninstall"
            : "plugins.mutate";
    return {
      category: "plugins",
      action,
      targetType: "plugin",
      targetId: pluginId ?? null,
      severity: "info",
      message: `Plugin ${action} on ${pluginId}`,
    };
  }

  // ── Generic fallback for remaining mutations (library, activity, import, calendar, users, auth)
  const segments = path
    .replace(/^\/api\/v1\//, "")
    .split("/")
    .filter(Boolean);
  const targetId = segments.find((seg) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(seg),
  );
  const verb = method === "POST" ? "create" : method === "DELETE" ? "delete" : "update";
  const subResource =
    segments[1] && segments[1] !== targetId ? segments[1] : (segments[0] ?? "item");
  return {
    category,
    action: `${category}.${subResource.replace(/[^a-z0-9_-]/gi, "_")}_${verb}`,
    targetType: segments[0] ?? null,
    targetId: targetId ?? null,
    severity: status >= 400 ? "warn" : "info",
    message: `${method} ${path} (${status})`,
  };
}

export interface AuditMiddlewareOptions {
  db: OryvenDatabase;
  logger?: Logger;
}

/**
 * Global audit middleware ensuring every significant API mutation and relevant denied access
 * leaves a structured, secret-redacted trail in `system_audit_logs` (#180).
 * Skips requests already recorded explicitly by route handlers via `requestId` deduplication.
 */
export function createAuditMiddleware(options: AuditMiddlewareOptions): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    await next();

    const requestId = c.get("requestId") ?? null;
    if (hasRequestAuditLogged(requestId)) {
      return;
    }

    const method = c.req.method.toUpperCase();
    const path = new URL(c.req.url).pathname;
    const status = c.res.status;

    const classified = classifyAuditEvent(method, path, status);
    if (!classified) {
      return;
    }

    const auth = c.get("auth");
    // Only log denied 404 reads when performed by an authenticated actor
    if (status === 404 && !MUTATION_METHODS.has(method) && !auth) {
      return;
    }

    const authHeader = c.req.header("authorization") ?? "";
    const via = authHeader.toLowerCase().startsWith("bearer ory_pat_")
      ? "api_key"
      : auth
        ? "session"
        : "anonymous";

    void recordAuditLog(
      options.db,
      {
        logType: "audit",
        category: classified.category,
        action: classified.action,
        severity: classified.severity,
        actorUserId: auth?.user.id ?? null,
        actorUsername: auth?.user.username ?? null,
        targetType: classified.targetType,
        targetId: classified.targetId,
        message: classified.message,
        metadata: {
          method,
          path,
          status,
          via,
        },
        ipAddress: extractRequestIp(c),
        requestId,
      },
      options.logger,
    );
  };
}
