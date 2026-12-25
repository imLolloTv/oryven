import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import type { Logger } from "@oryven/config";
import {
  installedPlugins,
  mediaActivity,
  mediaItems,
  type OryvenDatabase,
  tvEpisodes,
  userMedia,
  users,
  withUserContext,
} from "@oryven/database";
import {
  type CoreEventType,
  type EventEnvelope,
  PLUGIN_SDK_VERSION,
  type PluginRouteContext,
  validatePluginManifest,
} from "@oryven/plugin-sdk";
import { and, desc, eq } from "drizzle-orm";
import {
  loadEpisodeLocalizationMap,
  loadMediaLocalizationMap,
  normalizeLocaleCode,
} from "../movies/localization.ts";
import { type RealtimeEventType, realtimeHub } from "../realtime/hub.ts";
import {
  assertSafePluginFetchUrl,
  createPluginDataApi,
  createPluginStorageApi,
  createPluginTmdbApi,
} from "./runtime.ts";

const EVENT_HANDLER_TIMEOUT_MS = 10_000;
const RETRY_DELAYS_MS = [0, 1_500, 4_000];

type PluginEventHandlerFn = (event: EventEnvelope, ctx: PluginRouteContext) => Promise<void> | void;

async function enrichDomainEventPayload(
  db: OryvenDatabase,
  userId: string,
  eventType: CoreEventType,
  basePayload: Record<string, unknown>,
): Promise<{ payload: Record<string, unknown>; locale: string }> {
  let userLocale = "en";
  try {
    const [userRow] = await db
      .select({ username: users.username, displayName: users.displayName, locale: users.locale })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    userLocale = normalizeLocaleCode(userRow?.locale ?? "en");
    const username = userRow?.displayName || userRow?.username || "Oryven User";

    if (eventType === "activity.created") {
      const activityId =
        typeof basePayload.activityId === "string" ? basePayload.activityId : undefined;
      const [row] = await withUserContext(db, userId, async (tx) =>
        tx
          .select({
            id: mediaActivity.id,
            mediaItemId: mediaActivity.mediaItemId,
            watchedAt: mediaActivity.watchedAt,
            isRewatch: mediaActivity.isRewatch,
            source: mediaActivity.source,
            notes: mediaActivity.notes,
            title: mediaItems.title,
            mediaType: mediaItems.mediaType,
            posterUrl: mediaItems.posterUrl,
            tvEpisodeId: mediaActivity.tvEpisodeId,
            seasonNumber: tvEpisodes.seasonNumber,
            episodeNumber: tvEpisodes.episodeNumber,
            episodeName: tvEpisodes.name,
          })
          .from(mediaActivity)
          .innerJoin(mediaItems, eq(mediaActivity.mediaItemId, mediaItems.id))
          .leftJoin(tvEpisodes, eq(mediaActivity.tvEpisodeId, tvEpisodes.id))
          .where(
            activityId
              ? and(eq(mediaActivity.userId, userId), eq(mediaActivity.id, activityId))
              : eq(mediaActivity.userId, userId),
          )
          .orderBy(desc(mediaActivity.createdAt))
          .limit(1),
      );
      if (row) {
        const locMap = await loadMediaLocalizationMap(db, [row.mediaItemId], userLocale);
        const loc = locMap.get(row.mediaItemId);
        const episodeLocMap = row.tvEpisodeId
          ? await loadEpisodeLocalizationMap(db, [row.tvEpisodeId], userLocale)
          : new Map();
        const episodeLoc = row.tvEpisodeId ? episodeLocMap.get(row.tvEpisodeId) : undefined;
        return {
          locale: userLocale,
          payload: {
            ...basePayload,
            username,
            activity: {
              id: row.id,
              watchedAt: row.watchedAt ? row.watchedAt.toISOString() : null,
              isRewatch: row.isRewatch,
              source: row.source,
              notes: row.notes,
            },
            media: {
              title: loc?.title ?? row.title,
              mediaType: row.mediaType,
              posterUrl: loc?.posterUrl ?? row.posterUrl,
            },
            ...(row.seasonNumber !== null && row.episodeNumber !== null
              ? {
                  episode: {
                    seasonNumber: row.seasonNumber,
                    episodeNumber: row.episodeNumber,
                    name: episodeLoc?.name ?? row.episodeName,
                  },
                }
              : {}),
          },
        };
      }
    }

    if (eventType === "library.item.updated" || eventType === "library.item.added") {
      const libraryEntryId =
        typeof basePayload.libraryEntryId === "string" ? basePayload.libraryEntryId : undefined;
      const [latest] = await withUserContext(db, userId, async (tx) =>
        tx
          .select({
            mediaItemId: userMedia.mediaItemId,
            status: userMedia.status,
            rating: userMedia.rating,
            notes: userMedia.notes,
            title: mediaItems.title,
            mediaType: mediaItems.mediaType,
            posterUrl: mediaItems.posterUrl,
          })
          .from(userMedia)
          .innerJoin(mediaItems, eq(userMedia.mediaItemId, mediaItems.id))
          .where(
            libraryEntryId
              ? and(eq(userMedia.userId, userId), eq(userMedia.id, libraryEntryId))
              : eq(userMedia.userId, userId),
          )
          .orderBy(desc(userMedia.updatedAt))
          .limit(1),
      );
      if (latest) {
        const locMap = await loadMediaLocalizationMap(db, [latest.mediaItemId], userLocale);
        const loc = locMap.get(latest.mediaItemId);
        return {
          locale: userLocale,
          payload: {
            ...basePayload,
            username,
            library: {
              status: latest.status,
              rating: latest.rating,
              notes: latest.notes,
            },
            media: {
              title: loc?.title ?? latest.title,
              mediaType: latest.mediaType,
              posterUrl: loc?.posterUrl ?? latest.posterUrl,
            },
          },
        };
      }
    }

    if (eventType === "playback.progress") {
      return {
        locale: userLocale,
        payload: {
          ...basePayload,
          username,
        },
      };
    }
  } catch {
    // Non-fatal: fall back to base payload
  }
  return { payload: basePayload, locale: userLocale };
}

/**
 * Asynchronously dispatches core domain events (`activity.created`, `library.item.updated`, etc.)
 * to active plugins that declared `events.subscribe`, matching `manifest.events`, and `eventHandler` (#162).
 * Uses bounded retries with backoff and never throws into the caller's HTTP request path.
 */
export async function dispatchDomainEventToPlugins(params: {
  db: OryvenDatabase;
  pluginsRootDir: string;
  eventType: CoreEventType;
  userId: string;
  payload?: Record<string, unknown>;
  logger?: Logger;
}): Promise<void> {
  try {
    const activePlugins = await params.db
      .select()
      .from(installedPlugins)
      .where(eq(installedPlugins.status, "active"));

    const subscribers = activePlugins.filter((plugin) => {
      if (!plugin.approvedPermissions.includes("events.subscribe")) return false;
      try {
        const manifest = validatePluginManifest(plugin.manifestJson);
        return Boolean(manifest.eventHandler && manifest.events.includes(params.eventType));
      } catch {
        return false;
      }
    });

    if (subscribers.length === 0) return;

    const { payload: enrichedPayload, locale: userLocale } = await enrichDomainEventPayload(
      params.db,
      params.userId,
      params.eventType,
      params.payload ?? {},
    );

    const envelope: EventEnvelope = {
      id: randomUUID(),
      type: params.eventType,
      version: 1,
      timestamp: new Date().toISOString(),
      source: "oryven-core",
      idempotencyKey: randomUUID(),
      payload: enrichedPayload,
    };

    for (const plugin of subscribers) {
      const manifest = validatePluginManifest(plugin.manifestJson);
      if (!manifest.eventHandler) continue;

      const pluginDir = resolve(params.pluginsRootDir, plugin.id);
      const handlerPath = resolve(pluginDir, manifest.eventHandler);
      if (!handlerPath.startsWith(`${pluginDir}${sep}`)) continue;

      const approvedSet = new Set(plugin.approvedPermissions);
      const rawConfig =
        plugin.configJson &&
        typeof plugin.configJson === "object" &&
        !Array.isArray(plugin.configJson)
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
        pluginId: plugin.id,
        sdkVersion: PLUGIN_SDK_VERSION,
        config: Object.freeze(publicConfig),
        userId: params.userId,
        locale: userLocale,
        isAdmin: false,
        approvedPermissions: Object.freeze([...plugin.approvedPermissions]),
        logger: {
          debug: (msg, meta) => params.logger?.debug(`plugin.${plugin.id}.${msg}`, meta),
          info: (msg, meta) => params.logger?.info(`plugin.${plugin.id}.${msg}`, meta),
          warn: (msg, meta) => params.logger?.warn(`plugin.${plugin.id}.${msg}`, meta),
          error: (msg, meta) => params.logger?.error(`plugin.${plugin.id}.${msg}`, meta),
        },
        async getSecret(key: string) {
          if (!secretKeys.has(key)) return null;
          const val = rawConfig[key];
          return typeof val === "string" ? val : null;
        },
        storage: createPluginStorageApi(params.db, plugin.id, params.userId, approvedSet),
        tmdb: createPluginTmdbApi(approvedSet),
        data: createPluginDataApi(params.db, params.userId, approvedSet, userLocale),
        events: {
          async emit(type: CoreEventType, payload: Record<string, unknown>, targetUserId?: string) {
            if (!approvedSet.has("events.emit")) {
              throw new Error("Permission 'events.emit' not approved for this plugin");
            }
            const rawType = String(type ?? "plugin.event");
            if (rawType !== "plugin.event" && !rawType.startsWith(`plugin.${plugin.id}.`)) {
              throw new Error(
                `Plugins may only emit 'plugin.event' or 'plugin.${plugin.id}.*' events (got '${rawType}')`,
              );
            }
            if (targetUserId && targetUserId !== params.userId) {
              throw new Error("Plugins cannot emit events targeting another user");
            }
            realtimeHub.publish({
              type: rawType as RealtimeEventType,
              userId: params.userId,
              payload: { ...payload, pluginId: plugin.id },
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
            signal: init?.signal ?? AbortSignal.timeout(EVENT_HANDLER_TIMEOUT_MS),
          });
        },
      };

      void (async () => {
        try {
          await readFile(handlerPath);
          const modUrl = `${pathToFileURL(handlerPath).href}?v=${plugin.updatedAt.getTime()}`;
          const mod = (await import(modUrl)) as {
            onEvent?: PluginEventHandlerFn;
            default?: PluginEventHandlerFn | { onEvent?: PluginEventHandlerFn };
          };
          const fn: PluginEventHandlerFn | undefined =
            typeof mod.onEvent === "function"
              ? mod.onEvent
              : typeof mod.default === "function"
                ? mod.default
                : typeof mod.default?.onEvent === "function"
                  ? mod.default.onEvent
                  : undefined;
          if (!fn) return;

          for (let attempt = 0; attempt < RETRY_DELAYS_MS.length; attempt += 1) {
            const delay = RETRY_DELAYS_MS[attempt] ?? 0;
            if (delay > 0) {
              await new Promise((r) => setTimeout(r, delay));
            }
            try {
              await Promise.race([
                Promise.resolve(fn(envelope, ctx)),
                new Promise<never>((_, reject) =>
                  setTimeout(
                    () => reject(new Error("Plugin event handler timed out")),
                    EVENT_HANDLER_TIMEOUT_MS,
                  ),
                ),
              ]);
              return;
            } catch (err) {
              const isLast = attempt === RETRY_DELAYS_MS.length - 1;
              if (isLast) {
                params.logger?.warn("plugins.event_dispatch.failed", {
                  pluginId: plugin.id,
                  eventType: params.eventType,
                  error: err instanceof Error ? err.message : String(err),
                });
              }
            }
          }
        } catch (err) {
          params.logger?.warn("plugins.event_dispatch.load_failed", {
            pluginId: plugin.id,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      })();
    }
  } catch {
    // Strictly fail-silent so plugin event delivery never impacts core requests
  }
}
