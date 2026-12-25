import type { Logger } from "@oryven/config";
import type { OryvenDatabase } from "@oryven/database";
import type { CoreEventType } from "@oryven/plugin-sdk";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { dispatchDomainEventToPlugins } from "../plugins/events-dispatcher.ts";
import { type RealtimeEventType, realtimeHub } from "./hub.ts";

const PLUGIN_DISPATCHABLE_EVENTS = new Set<string>([
  "activity.created",
  "library.item.added",
  "library.item.updated",
  "playback.progress",
]);

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function classifyMutation(
  method: string,
  path: string,
): { type: RealtimeEventType; resources: string[] } | null {
  if (path.startsWith("/api/v1/watches/progress") || path.startsWith("/api/v1/activity/progress")) {
    return { type: "playback.progress", resources: ["playback", "upcoming", "media"] };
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
  if (/^\/api\/v1\/tv\/[^/]+\/(?:seasons|episodes)\/[^/]+\/ignore/.test(path)) {
    return {
      type: "library.item.updated",
      resources: ["library", "upcoming", "media", "calendar"],
    };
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

function extractEntityPayload(
  method: string,
  path: string,
  query: Record<string, string | undefined>,
  responseBody: unknown,
): Record<string, unknown> {
  const extra: Record<string, unknown> = {};

  const tvMatch = /^\/api\/v1\/tv\/([^/]+)(?:\/seasons\/(\d+))?\/watch/.exec(path);
  if (tvMatch?.[1]) {
    extra.mediaItemId = tvMatch[1];
    if (tvMatch[2]) {
      extra.seasonNumber = Number.parseInt(tvMatch[2], 10);
    }
  }

  const libraryMatch = /^\/api\/v1\/library\/([^/]+)/.exec(path);
  if (libraryMatch?.[1]) {
    extra.libraryEntryId = libraryMatch[1];
  }

  const collectionMatch = /^\/api\/v1\/collections\/([^/]+)/.exec(path);
  if (collectionMatch?.[1]) {
    extra.collectionId = collectionMatch[1];
  }

  const watchMatch = /^\/api\/v1\/(?:watches|activity)\/([^/]+)/.exec(path);
  if (watchMatch?.[1] && watchMatch[1] !== "progress" && watchMatch[1] !== "batch") {
    extra.activityId = watchMatch[1];
  }

  if (typeof query.mediaItemId === "string" && !extra.mediaItemId) {
    extra.mediaItemId = query.mediaItemId;
  }
  if (typeof query.tvEpisodeId === "string" && !extra.tvEpisodeId) {
    extra.tvEpisodeId = query.tvEpisodeId;
  }

  if (responseBody && typeof responseBody === "object" && !Array.isArray(responseBody)) {
    const rec = responseBody as Record<string, unknown>;
    if (typeof rec.mediaItemId === "string" && !extra.mediaItemId) {
      extra.mediaItemId = rec.mediaItemId;
    }
    if (typeof rec.tvEpisodeId === "string" || rec.tvEpisodeId === null) {
      extra.tvEpisodeId = rec.tvEpisodeId;
    }
    if (typeof rec.status === "string") {
      extra.status = rec.status;
    }
    if (typeof rec.inWatchlist === "boolean") {
      extra.inWatchlist = rec.inWatchlist;
    }
    if (typeof rec.rating === "number" || rec.rating === null) {
      extra.rating = rec.rating;
    }
    if (typeof rec.positionSeconds === "number") {
      extra.positionSeconds = rec.positionSeconds;
    }
    if (typeof rec.durationSeconds === "number" || rec.durationSeconds === null) {
      extra.durationSeconds = rec.durationSeconds;
    }
    if (typeof rec.progressPercent === "number") {
      extra.progressPercent = rec.progressPercent;
    }
    if (typeof rec.updatedAt === "string") {
      extra.updatedAt = rec.updatedAt;
    }
    if (
      typeof rec.id === "string" &&
      (path.startsWith("/api/v1/watches/progress") || path.startsWith("/api/v1/activity/progress"))
    ) {
      extra.progressId = rec.id;
    }
    if (path.startsWith("/api/v1/library") && typeof rec.id === "string" && !extra.libraryEntryId) {
      extra.libraryEntryId = rec.id;
    }
  }

  if (
    method === "DELETE" &&
    (path.startsWith("/api/v1/watches/progress") || path.startsWith("/api/v1/activity/progress"))
  ) {
    extra.cleared = true;
  }

  return extra;
}

/**
 * Automatically broadcasts typed realtime events to all connected clients of the
 * authenticated user whenever a mutating API request succeeds (2xx).
 */
export function createRealtimeMutationMiddleware(options?: {
  db?: OryvenDatabase;
  pluginsRootDir?: string;
  logger?: Logger;
}): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    await next();
    const method = c.req.method.toUpperCase();
    if (!MUTATING_METHODS.has(method)) return;
    if (c.res.status < 200 || c.res.status >= 300) return;

    const auth = c.get("auth");
    if (!auth?.user?.id) return;

    const classification = classifyMutation(method, c.req.path);
    if (!classification) return;

    let responseBody: unknown = null;
    const contentType = c.res.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      try {
        responseBody = await c.res.clone().json();
      } catch {
        responseBody = null;
      }
    }

    const entityPayload = extractEntityPayload(method, c.req.path, c.req.query(), responseBody);
    const payload = {
      method,
      path: c.req.path,
      ...entityPayload,
    };

    realtimeHub.publish({
      type: classification.type,
      userId: auth.user.id,
      resources: classification.resources,
      payload,
    });

    if (
      options?.db &&
      options.pluginsRootDir &&
      PLUGIN_DISPATCHABLE_EVENTS.has(classification.type)
    ) {
      void dispatchDomainEventToPlugins({
        db: options.db,
        pluginsRootDir: options.pluginsRootDir,
        eventType: classification.type as CoreEventType,
        userId: auth.user.id,
        payload,
        logger: options.logger,
      });
    }
  };
}
