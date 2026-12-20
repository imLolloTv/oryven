import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
  collections,
  installedPlugins,
  mediaActivity,
  mediaItems,
  type OryvenDatabase,
  pluginKvStorage,
  userApiKeys,
  userMedia,
  withSystemBypassRls,
  withUserContext,
} from "@oryven/database";
import {
  type CoreEventType,
  PLUGIN_SDK_VERSION,
  type PluginApiRoute,
  type PluginManifest,
  type PluginRouteContext,
  type PluginRouteHandler,
  type PluginRouteRequest,
  type PluginRouteResponse,
  validatePluginManifest,
} from "@oryven/plugin-sdk";
import { and, desc, eq, like } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../../types.ts";
import { sha256Hex } from "../auth/crypto.ts";
import { loadCalendarItems } from "../calendar/routes.ts";
import { type RealtimeEventType, realtimeHub } from "../realtime/hub.ts";

const PLUGIN_ROUTE_TIMEOUT_MS = 10_000;
const MAX_PLUGIN_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MiB
const MAX_PLUGIN_KV_VALUE_BYTES = 256 * 1024; // 256 KiB

// Per-(pluginId, routeId) sliding-window rate limiter
const routeRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkPluginRouteRateLimit(key: string, limitPerMinute: number): boolean {
  const now = Date.now();
  const existing = routeRateBuckets.get(key);
  if (!existing || now >= existing.resetAt) {
    routeRateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (existing.count >= limitPerMinute) {
    return false;
  }
  existing.count += 1;
  return true;
}

/**
 * Matches a declared route pattern (e.g. "/items/:id" or "/feed.ics") against an incoming path.
 */
export function matchPluginRoutePath(
  pattern: string,
  actualPath: string,
): Record<string, string> | null {
  const normPattern = pattern.startsWith("/") ? pattern : `/${pattern}`;
  const normActual = actualPath.startsWith("/") ? actualPath : `/${actualPath}`;

  const patSegs = normPattern.split("/").filter(Boolean);
  const actSegs = normActual.split("/").filter(Boolean);
  if (patSegs.length !== actSegs.length) return null;

  const params: Record<string, string> = {};
  for (let i = 0; i < patSegs.length; i += 1) {
    const p = patSegs[i] ?? "";
    const a = actSegs[i] ?? "";
    if (p.startsWith(":")) {
      const name = p.slice(1);
      if (!name) return null;
      params[name] = decodeURIComponent(a);
    } else if (p !== a) {
      return null;
    }
  }
  return params;
}

/**
 * Blocks SSRF targets (localhost, private RFC1918/ULA/link-local IPv4/IPv6 ranges, non-http(s) schemes)
 * and enforces the manifest's `allowedDomains` allowlist.
 */
export function assertSafePluginFetchUrl(rawUrl: string, allowedDomains: readonly string[]): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only http:// and https:// URLs are permitted");
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^f[cd][0-9a-f]{2}:/i.test(host) ||
    /^fe80:/i.test(host)
  ) {
    throw new Error(`Outbound request to private/local host "${host}" is blocked`);
  }

  const normalizedAllowed = allowedDomains.map((d) => d.toLowerCase());
  const isAllowed = normalizedAllowed.some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );
  if (!isAllowed) {
    throw new Error(
      `Host "${host}" is not declared in manifest.allowedDomains (${normalizedAllowed.join(", ") || "none"})`,
    );
  }

  return parsed;
}

export function createPluginTmdbApi(approvedPermissions: ReadonlySet<string>) {
  return {
    isConfigured(): boolean {
      return Boolean(process.env.TMDB_API_KEY?.trim());
    },

    async get<T = unknown>(
      rawPath: string,
      params?: Record<string, string | number | boolean>,
    ): Promise<T | null> {
      if (!approvedPermissions.has("tmdb.read")) {
        throw new Error("Permission 'tmdb.read' not approved for this plugin");
      }
      const apiKey = process.env.TMDB_API_KEY?.trim();
      if (!apiKey) {
        return null;
      }
      const path = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
      if (!/^\/[A-Za-z0-9/_-]+$/.test(path) || path.includes("..")) {
        throw new Error("Invalid TMDB API path");
      }
      const baseUrl = (process.env.TMDB_API_BASE_URL ?? "https://api.themoviedb.org/3").replace(
        /\/+$/,
        "",
      );
      const url = new URL(`${baseUrl}${path}`);
      if (params) {
        for (const [key, value] of Object.entries(params)) {
          if (key.toLowerCase() === "api_key") continue;
          url.searchParams.set(key, String(value));
        }
      }
      url.searchParams.set("api_key", apiKey);

      const res = await fetch(url.toString(), {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) {
        return null;
      }
      return (await res.json()) as T;
    },
  };
}

export function createPluginStorageApi(
  db: OryvenDatabase,
  pluginId: string,
  userId: string | null,
  approvedPermissions: ReadonlySet<string>,
) {
  function resolveScope(scope?: "global" | "user"): string {
    if (scope === "user") {
      if (!userId) {
        throw new Error("User-scoped plugin storage requires an authenticated user context");
      }
      return `user:${userId}`;
    }
    return "global";
  }

  return {
    async get<T = unknown>(key: string, scope?: "global" | "user"): Promise<T | null> {
      if (!approvedPermissions.has("storage.read")) {
        throw new Error("Permission 'storage.read' not approved for this plugin");
      }
      const scopeKey = resolveScope(scope);
      const [row] = await db
        .select({ valueJson: pluginKvStorage.valueJson })
        .from(pluginKvStorage)
        .where(
          and(
            eq(pluginKvStorage.pluginId, pluginId),
            eq(pluginKvStorage.scopeKey, scopeKey),
            eq(pluginKvStorage.key, key.slice(0, 128)),
          ),
        )
        .limit(1);
      return row ? (row.valueJson as T) : null;
    },

    async set(key: string, value: unknown, scope?: "global" | "user"): Promise<void> {
      if (!approvedPermissions.has("storage.write")) {
        throw new Error("Permission 'storage.write' not approved for this plugin");
      }
      const serialized = JSON.stringify(value ?? null);
      if (Buffer.byteLength(serialized, "utf8") > MAX_PLUGIN_KV_VALUE_BYTES) {
        throw new Error("Plugin storage value exceeds 256 KiB limit");
      }
      const scopeKey = resolveScope(scope);
      const safeKey = key.slice(0, 128);
      await db
        .insert(pluginKvStorage)
        .values({
          pluginId,
          scopeKey,
          key: safeKey,
          valueJson: value ?? null,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [pluginKvStorage.pluginId, pluginKvStorage.scopeKey, pluginKvStorage.key],
          set: {
            valueJson: value ?? null,
            updatedAt: new Date(),
          },
        });
    },

    async delete(key: string, scope?: "global" | "user"): Promise<void> {
      if (!approvedPermissions.has("storage.write")) {
        throw new Error("Permission 'storage.write' not approved for this plugin");
      }
      const scopeKey = resolveScope(scope);
      await db
        .delete(pluginKvStorage)
        .where(
          and(
            eq(pluginKvStorage.pluginId, pluginId),
            eq(pluginKvStorage.scopeKey, scopeKey),
            eq(pluginKvStorage.key, key.slice(0, 128)),
          ),
        );
    },

    async list(
      prefix?: string,
      scope?: "global" | "user",
    ): Promise<Array<{ key: string; value: unknown }>> {
      if (!approvedPermissions.has("storage.read")) {
        throw new Error("Permission 'storage.read' not approved for this plugin");
      }
      const scopeKey = resolveScope(scope);
      const conds = [
        eq(pluginKvStorage.pluginId, pluginId),
        eq(pluginKvStorage.scopeKey, scopeKey),
      ];
      if (prefix?.trim()) {
        conds.push(like(pluginKvStorage.key, `${prefix.trim().replace(/[%_]/g, "")}%`));
      }
      const rows = await db
        .select({ key: pluginKvStorage.key, valueJson: pluginKvStorage.valueJson })
        .from(pluginKvStorage)
        .where(and(...conds))
        .limit(200);
      return rows.map((r) => ({ key: r.key, value: r.valueJson }));
    },
  };
}

function createPluginDataApi(
  db: OryvenDatabase,
  userId: string | null,
  approvedPermissions: ReadonlySet<string>,
) {
  function requireUser(): string {
    if (!userId) {
      throw new Error("Authenticated user context is required for core data access");
    }
    return userId;
  }

  return {
    async getCalendarItems(fromIso: string, toIso: string) {
      if (!approvedPermissions.has("calendar.read") && !approvedPermissions.has("library.read")) {
        throw new Error("Permission 'calendar.read' or 'library.read' not approved");
      }
      const uid = requireUser();
      const items = await loadCalendarItems(db, uid, fromIso, toIso);
      return items.map((item) => ({
        id: item.id,
        date: item.date,
        mediaType: item.mediaType === "tv_show" ? ("tv_show" as const) : ("movie" as const),
        mediaItemId: item.mediaItemId,
        title: item.title,
        episodeLabel: item.episodeLabel ?? null,
        episodeTitle: item.episodeTitle ?? null,
      }));
    },

    async getLibrary(options?: { limit?: number; status?: string }) {
      if (!approvedPermissions.has("library.read")) {
        throw new Error("Permission 'library.read' not approved");
      }
      const uid = requireUser();
      const limit = Math.min(200, Math.max(1, options?.limit ?? 100));
      const rows = await withUserContext(db, uid, async (tx) => {
        const conds = [eq(userMedia.userId, uid)];
        if (options?.status) {
          conds.push(eq(userMedia.status, options.status as typeof userMedia.$inferSelect.status));
        }
        return tx
          .select({
            id: userMedia.id,
            mediaItemId: userMedia.mediaItemId,
            status: userMedia.status,
            rating: userMedia.rating,
            updatedAt: userMedia.updatedAt,
            title: mediaItems.title,
            mediaType: mediaItems.mediaType,
            releaseDate: mediaItems.releaseDate,
          })
          .from(userMedia)
          .innerJoin(mediaItems, eq(userMedia.mediaItemId, mediaItems.id))
          .where(and(...conds))
          .orderBy(desc(userMedia.updatedAt))
          .limit(limit);
      });
      return rows.map((r) => ({
        ...r,
        updatedAt: r.updatedAt.toISOString(),
      }));
    },

    async getActivity(options?: { limit?: number }) {
      if (!approvedPermissions.has("activity.read")) {
        throw new Error("Permission 'activity.read' not approved");
      }
      const uid = requireUser();
      const limit = Math.min(200, Math.max(1, options?.limit ?? 50));
      const rows = await withUserContext(db, uid, async (tx) =>
        tx
          .select({
            id: mediaActivity.id,
            mediaItemId: mediaActivity.mediaItemId,
            tvEpisodeId: mediaActivity.tvEpisodeId,
            watchedAt: mediaActivity.watchedAt,
            notes: mediaActivity.notes,
            source: mediaActivity.source,
            createdAt: mediaActivity.createdAt,
          })
          .from(mediaActivity)
          .where(eq(mediaActivity.userId, uid))
          .orderBy(desc(mediaActivity.createdAt))
          .limit(limit),
      );
      return rows.map((r) => ({
        ...r,
        watchedAt: r.watchedAt ? r.watchedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      }));
    },

    async getCollections() {
      if (!approvedPermissions.has("collections.read")) {
        throw new Error("Permission 'collections.read' not approved");
      }
      const uid = requireUser();
      const rows = await withUserContext(db, uid, async (tx) =>
        tx
          .select({
            id: collections.id,
            name: collections.name,
            description: collections.description,
            updatedAt: collections.updatedAt,
          })
          .from(collections)
          .where(eq(collections.userId, uid))
          .orderBy(desc(collections.updatedAt))
          .limit(100),
      );
      return rows.map((r) => ({
        ...r,
        updatedAt: r.updatedAt.toISOString(),
      }));
    },
  };
}

/**
 * Resolves user identity from a Personal API Key (?token=ory_pat_... or Authorization: Bearer ory_pat_...)
 * for plugin routes configured with `auth: "token"` (e.g. subscribable ICS feeds).
 */
async function resolveTokenAuthUserId(
  db: OryvenDatabase,
  c: Context<AppEnv>,
): Promise<string | null> {
  const queryToken = c.req.query("token")?.trim();
  const header = c.req.header("authorization") ?? "";
  const bearerMatch = /^Bearer\s+(ory_pat_.+)$/i.exec(header.trim());
  const rawToken = queryToken?.startsWith("ory_pat_") ? queryToken : bearerMatch?.[1]?.trim();
  if (!rawToken) return null;

  const tokenHash = await sha256Hex(rawToken);
  const [keyRow] = await withSystemBypassRls(db, async (tx) =>
    tx.select().from(userApiKeys).where(eq(userApiKeys.keyHash, tokenHash)).limit(1),
  );
  if (
    !keyRow ||
    keyRow.revokedAt ||
    (keyRow.expiresAt && keyRow.expiresAt.getTime() <= Date.now())
  ) {
    return null;
  }
  return keyRow.userId;
}

export async function dispatchPluginCustomRoute(params: {
  c: Context<AppEnv>;
  db: OryvenDatabase;
  pluginsRootDir: string;
  pluginId: string;
  subPath: string;
  userId: string | null;
  userRole: string | null;
}): Promise<Response> {
  const { c, db, pluginsRootDir, pluginId, subPath } = params;
  const requestId = c.get("requestId");

  if (!/^[a-z][a-z0-9-]{2,63}$/.test(pluginId)) {
    return c.json(
      { error: { code: "VALIDATION_ERROR", message: "Invalid plugin ID", requestId } },
      400,
    );
  }

  const [plugin] = await db
    .select()
    .from(installedPlugins)
    .where(eq(installedPlugins.id, pluginId))
    .limit(1);

  if (!plugin || plugin.status !== "active") {
    return c.json(
      { error: { code: "NOT_FOUND", message: "Plugin not found or inactive", requestId } },
      404,
    );
  }

  const approvedSet = new Set(plugin.approvedPermissions);
  if (!approvedSet.has("api.routes")) {
    return c.json(
      {
        error: {
          code: "FORBIDDEN",
          message: "Plugin lacks approved 'api.routes' permission",
          requestId,
        },
      },
      403,
    );
  }

  let manifest: PluginManifest;
  try {
    manifest = validatePluginManifest(plugin.manifestJson);
  } catch {
    return c.json(
      {
        error: { code: "INTERNAL_ERROR", message: "Stored plugin manifest is invalid", requestId },
      },
      500,
    );
  }

  const method = c.req.method.toUpperCase();
  let matchedRoute: PluginApiRoute | null = null;
  let routeParams: Record<string, string> = {};

  for (const route of manifest.routes) {
    if (route.method !== method) continue;
    const m = matchPluginRoutePath(route.path, subPath);
    if (m) {
      matchedRoute = route;
      routeParams = m;
      break;
    }
  }

  if (!matchedRoute) {
    return c.json(
      {
        error: {
          code: "NOT_FOUND",
          message: `No declared route matches ${method} ${subPath} on plugin "${pluginId}"`,
          requestId,
        },
      },
      404,
    );
  }

  // Enforce per-route rate limit
  const bucketKey = `${pluginId}:${matchedRoute.id}:${params.userId ?? "anon"}`;
  if (!checkPluginRouteRateLimit(bucketKey, matchedRoute.rateLimitPerMinute)) {
    return c.json(
      {
        error: {
          code: "RATE_LIMITED",
          message: "Plugin route rate limit exceeded",
          requestId,
        },
      },
      429,
    );
  }

  // Enforce route auth policy
  let effectiveUserId = params.userId;
  const isAdmin = params.userRole === "ADMIN" || params.userRole === "OWNER";

  if (matchedRoute.auth === "admin") {
    if (!effectiveUserId || !isAdmin) {
      return c.json(
        { error: { code: "FORBIDDEN", message: "Admin privileges required", requestId } },
        403,
      );
    }
  } else if (matchedRoute.auth === "user") {
    if (!effectiveUserId) {
      return c.json(
        { error: { code: "UNAUTHORIZED", message: "Authentication required", requestId } },
        401,
      );
    }
  } else if (matchedRoute.auth === "token") {
    if (!effectiveUserId) {
      effectiveUserId = await resolveTokenAuthUserId(db, c);
    }
    if (!effectiveUserId) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Valid Personal API Key (?token=ory_pat_...) or session required",
            requestId,
          },
        },
        401,
      );
    }
  }

  // Prepare request payload
  let parsedBody: unknown = null;
  if (method !== "GET" && method !== "HEAD") {
    const ct = c.req.header("content-type") ?? "";
    if (ct.includes("application/json")) {
      parsedBody = await c.req.json().catch(() => null);
    } else {
      parsedBody = await c.req.text().catch(() => "");
    }
  }

  const queryObj: Record<string, string> = {};
  const reqUrl = new URL(c.req.url);
  for (const [k, v] of reqUrl.searchParams.entries()) {
    if (k === "token") continue; // never leak raw PAT into handler query logs
    queryObj[k] = v;
  }

  // Case A: Upstream out-of-process proxy
  if (matchedRoute.upstreamPath && manifest.upstreamUrl) {
    if (!approvedSet.has("network.fetch")) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Upstream plugin routes require 'network.fetch' permission",
            requestId,
          },
        },
        403,
      );
    }
    const targetUrl = new URL(matchedRoute.upstreamPath, manifest.upstreamUrl);
    for (const [k, v] of Object.entries(queryObj)) {
      targetUrl.searchParams.set(k, v);
    }
    try {
      assertSafePluginFetchUrl(targetUrl.toString(), manifest.allowedDomains);
    } catch (err) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: err instanceof Error ? err.message : "Blocked upstream URL",
            requestId,
          },
        },
        403,
      );
    }

    try {
      const upstreamRes = await fetch(targetUrl.toString(), {
        method,
        headers: {
          "content-type": "application/json",
          "x-oryven-plugin-id": pluginId,
          ...(effectiveUserId ? { "x-oryven-user-id": effectiveUserId } : {}),
        },
        ...(method !== "GET" && method !== "HEAD" && parsedBody !== null
          ? { body: typeof parsedBody === "string" ? parsedBody : JSON.stringify(parsedBody) }
          : {}),
        signal: AbortSignal.timeout(PLUGIN_ROUTE_TIMEOUT_MS),
      });
      const buf = new Uint8Array(await upstreamRes.arrayBuffer());
      if (buf.byteLength > MAX_PLUGIN_RESPONSE_BYTES) {
        return c.json(
          { error: { code: "BAD_GATEWAY", message: "Plugin response too large", requestId } },
          502,
        );
      }
      return new Response(buf, {
        status: upstreamRes.status,
        headers: {
          "content-type": upstreamRes.headers.get("content-type") ?? "application/json",
          "x-content-type-options": "nosniff",
        },
      });
    } catch (err) {
      return c.json(
        {
          error: {
            code: "UPSTREAM_ERROR",
            message: err instanceof Error ? err.message : "Plugin upstream request failed",
            requestId,
          },
        },
        502,
      );
    }
  }

  // Case B: Bundled JS/MJS route handler
  if (!matchedRoute.handler) {
    return c.json(
      { error: { code: "INTERNAL_ERROR", message: "Route has no handler configured", requestId } },
      500,
    );
  }

  const pluginDir = resolve(pluginsRootDir, pluginId);
  const handlerPath = resolve(pluginDir, matchedRoute.handler);
  if (!handlerPath.startsWith(`${pluginDir}${sep}`)) {
    return c.json(
      { error: { code: "VALIDATION_ERROR", message: "Invalid route handler path", requestId } },
      400,
    );
  }

  // Build permission-gated context
  const rawConfig =
    plugin.configJson && typeof plugin.configJson === "object" && !Array.isArray(plugin.configJson)
      ? (plugin.configJson as Record<string, unknown>)
      : {};
  const secretKeys = new Set(
    manifest.configSchema.filter((f) => f.type === "secret").map((f) => f.key),
  );
  const publicConfig: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawConfig)) {
    if (k.startsWith("_") || secretKeys.has(k)) continue;
    publicConfig[k] = v;
  }

  const ctx: PluginRouteContext = {
    pluginId,
    sdkVersion: PLUGIN_SDK_VERSION,
    config: Object.freeze(publicConfig),
    userId: effectiveUserId,
    isAdmin,
    approvedPermissions: Object.freeze([...plugin.approvedPermissions]),
    logger: {
      debug: () => {},
      info: () => {},
      warn: () => {},
      error: () => {},
    },
    async getSecret(key: string) {
      if (!secretKeys.has(key)) return null;
      const val = rawConfig[key];
      return typeof val === "string" ? val : null;
    },
    storage: createPluginStorageApi(db, pluginId, effectiveUserId, approvedSet),
    data: createPluginDataApi(db, effectiveUserId, approvedSet),
    tmdb: createPluginTmdbApi(approvedSet),
    events: {
      async emit(type: CoreEventType, payload: Record<string, unknown>, targetUserId?: string) {
        if (!approvedSet.has("events.emit")) {
          throw new Error("Permission 'events.emit' not approved for this plugin");
        }
        realtimeHub.publish({
          type: (type as RealtimeEventType) ?? "plugin.event",
          userId: targetUserId ?? effectiveUserId,
          payload: { ...payload, pluginId },
        });
      },
    },
    async fetch(url: string, init?: RequestInit) {
      if (!approvedSet.has("network.fetch")) {
        throw new Error("Permission 'network.fetch' not approved for this plugin");
      }
      const safeUrl = assertSafePluginFetchUrl(url, manifest.allowedDomains);
      return fetch(safeUrl.toString(), {
        ...init,
        signal: init?.signal ?? AbortSignal.timeout(PLUGIN_ROUTE_TIMEOUT_MS),
      });
    },
  };

  const req: PluginRouteRequest = {
    method,
    path: subPath,
    params: routeParams,
    query: queryObj,
    headers: {
      accept: c.req.header("accept") ?? "*/*",
      "accept-language": c.req.header("accept-language") ?? "",
    },
    body: parsedBody,
  };

  try {
    // Verify file exists inside plugin bundle before importing
    await readFile(handlerPath);
    const modUrl = `${pathToFileURL(handlerPath).href}?v=${plugin.updatedAt.getTime()}`;
    const mod = (await import(modUrl)) as {
      default?: PluginRouteHandler | { handler?: PluginRouteHandler };
      handler?: PluginRouteHandler;
    };
    const handlerFn: PluginRouteHandler | undefined =
      typeof mod.handler === "function"
        ? mod.handler
        : typeof mod.default === "function"
          ? mod.default
          : typeof mod.default?.handler === "function"
            ? mod.default.handler
            : undefined;

    if (!handlerFn) {
      return c.json(
        {
          error: {
            code: "INTERNAL_ERROR",
            message: "Plugin route module must export a default or named 'handler' function",
            requestId,
          },
        },
        500,
      );
    }

    const result = await Promise.race<PluginRouteResponse>([
      Promise.resolve(handlerFn(req, ctx)),
      new Promise<never>((_, reject) => {
        setTimeout(
          () => reject(new Error("Plugin route handler timed out")),
          PLUGIN_ROUTE_TIMEOUT_MS,
        );
      }),
    ]);

    const status = result?.status ?? 200;
    const extraHeaders = result?.headers ?? {};
    const safeHeaders: Record<string, string> = {
      "x-content-type-options": "nosniff",
    };
    for (const [k, v] of Object.entries(extraHeaders)) {
      const lk = k.toLowerCase();
      if (lk === "set-cookie" || lk === "access-control-allow-origin") continue;
      safeHeaders[lk] = String(v);
    }

    let bodyStr: string;
    if (typeof result?.body === "string") {
      bodyStr = result.body;
      safeHeaders["content-type"] =
        result.contentType ?? safeHeaders["content-type"] ?? "text/plain; charset=utf-8";
    } else {
      bodyStr = JSON.stringify(result?.body ?? {});
      safeHeaders["content-type"] =
        result.contentType ?? safeHeaders["content-type"] ?? "application/json; charset=utf-8";
    }

    if (Buffer.byteLength(bodyStr, "utf8") > MAX_PLUGIN_RESPONSE_BYTES) {
      return c.json(
        {
          error: {
            code: "INTERNAL_ERROR",
            message: "Plugin response exceeded 2 MiB limit",
            requestId,
          },
        },
        500,
      );
    }

    return new Response(bodyStr, { status, headers: safeHeaders });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Plugin route execution failed";
    const status = message.includes("not approved") ? 403 : 500;
    return c.json(
      {
        error: {
          code: status === 403 ? "FORBIDDEN" : "INTERNAL_ERROR",
          message,
          requestId,
        },
      },
      status,
    );
  }
}
