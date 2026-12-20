import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { type RealtimeEventType, realtimeHub } from "./hub.ts";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function classifyMutation(
  method: string,
  path: string,
): { type: RealtimeEventType; resources: string[] } | null {
  if (path.startsWith("/api/v1/watches/progress") || path.startsWith("/api/v1/activity/progress")) {
    return { type: "playback.progress", resources: ["activity", "upcoming", "media"] };
  }
  if (
    path.startsWith("/api/v1/watches") ||
    path.startsWith("/api/v1/activity") ||
    /^\/api\/v1\/tv\/[^/]+(?:\/seasons\/[^/]+)?\/watch/.test(path)
  ) {
    const type: RealtimeEventType =
      method === "DELETE"
        ? "activity.deleted"
        : method === "PATCH" || method === "PUT"
          ? "activity.updated"
          : "activity.created";
    return { type, resources: ["activity", "library", "statistics", "upcoming", "media"] };
  }
  if (path.startsWith("/api/v1/library")) {
    const type: RealtimeEventType =
      method === "DELETE"
        ? "library.item.removed"
        : method === "POST"
          ? "library.item.added"
          : "library.item.updated";
    return { type, resources: ["library", "upcoming", "media", "calendar"] };
  }
  if (path.startsWith("/api/v1/collections")) {
    const type: RealtimeEventType =
      method === "DELETE"
        ? "collection.deleted"
        : method === "POST"
          ? "collection.created"
          : "collection.updated";
    return { type, resources: ["collections"] };
  }
  if (path.startsWith("/api/v1/notifications") || path.startsWith("/api/v1/reminders")) {
    return { type: "notification.read", resources: ["notifications"] };
  }
  return null;
}

/**
 * Automatically broadcasts typed realtime events to all connected clients of the
 * authenticated user whenever a mutating API request succeeds (2xx).
 */
export function createRealtimeMutationMiddleware(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    await next();
    const method = c.req.method.toUpperCase();
    if (!MUTATING_METHODS.has(method)) return;
    if (c.res.status < 200 || c.res.status >= 300) return;

    const auth = c.get("auth");
    if (!auth?.user?.id) return;

    const classification = classifyMutation(method, c.req.path);
    if (!classification) return;

    realtimeHub.publish({
      type: classification.type,
      userId: auth.user.id,
      resources: classification.resources,
      payload: {
        method,
        path: c.req.path,
      },
    });
  };
}
