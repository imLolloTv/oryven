import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  type MediaActivityRow,
  mediaActivity,
  mediaItems,
  type OryvenDatabase,
  tvEpisodes,
  type UserPlaybackProgressRow,
  userMedia,
  userPlaybackProgress,
  withUserContext,
} from "@oryven/database";
import {
  activityEntrySchema,
  activityListQuerySchema,
  apiErrorSchema,
  batchLogActivitySchema,
  logActivitySchema,
  nextUpResponseSchema,
  paginatedActivityResponseSchema,
  playbackProgressEntrySchema,
  playbackProgressListResponseSchema,
  playbackProgressQuerySchema,
  updateActivitySchema,
  upsertPlaybackProgressSchema,
} from "@oryven/shared";
import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext } from "../authorization/middleware.ts";
import {
  ensureEpisodesLocalizedFromTmdb,
  loadEpisodeLocalizationMap,
  loadMediaLocalizationMap,
  resolveRequestLocale,
} from "../movies/localization.ts";
import type { TmdbAdapterClient } from "../movies/tmdb.ts";
import { computeUserTvProgressBatch, syncTvLibraryStatusAfterWatch } from "../tv/service.ts";
import { NEXT_UP_ELIGIBLE_STATUSES } from "./next-up.ts";

function toPlaybackProgressDto(row: UserPlaybackProgressRow) {
  return {
    id: row.id,
    userId: row.userId,
    mediaItemId: row.mediaItemId,
    tvEpisodeId: row.tvEpisodeId ?? null,
    positionSeconds: row.positionSeconds,
    durationSeconds: row.durationSeconds ?? null,
    progressPercent: row.progressPercent,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toActivityDto(
  row: MediaActivityRow,
  media?: {
    id: string;
    mediaType:
      | "movie"
      | "tv_show"
      | "anime"
      | "manga"
      | "book"
      | "audiobook"
      | "game"
      | "music"
      | "podcast";
    title: string;
    releaseDate: string | null;
    posterUrl: string | null;
  },
  episode?: {
    id: string;
    seasonNumber: number;
    episodeNumber: number;
    name: string;
  } | null,
) {
  return {
    id: row.id,
    userId: row.userId,
    mediaItemId: row.mediaItemId,
    tvEpisodeId: row.tvEpisodeId ?? null,
    watchedAt: row.watchedAt ? row.watchedAt.toISOString() : null,
    watchedTimeKnown: row.watchedTimeKnown ?? true,
    isRewatch: row.isRewatch,
    source: row.source ?? null,
    notes: row.notes,
    idempotencyKey: row.idempotencyKey,
    ...(media ? { mediaItem: media } : {}),
    ...(episode !== undefined ? { episode } : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface ActivityRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
  tmdb?: TmdbAdapterClient;
}

/**
 * Append-only watch & rewatch history.
 * Strictly isolated per user via server-side auth context + PostgreSQL RLS (`withUserContext`).
 * Mounted at both `/api/v1/watches` (primary browser-safe path to avoid ad-blocker/privacy
 * extension filters on `/activity`) and `/api/v1/activity` (backwards-compatible alias).
 */
export function registerActivityRoutes(app: OpenAPIHono<AppEnv>, deps: ActivityRoutesDeps): void {
  const mountRoutes = (basePath: string) => {
    app.use(basePath, deps.requireAuth);
    app.use(`${basePath}/*`, deps.requireAuth);

    const listActivityRoute = createRoute({
      method: "get",
      path: basePath,
      tags: ["Activity"],
      summary: "List personal watch and rewatch history for the authenticated user",
      request: {
        query: activityListQuerySchema,
      },
      responses: {
        200: {
          description: "Paginated watch history",
          content: { "application/json": { schema: paginatedActivityResponseSchema } },
        },
      },
    });

    app.openapi(listActivityRoute, async (c) => {
      const auth = getAuthContext(c);
      const locale = resolveRequestLocale(c);
      const { page, pageSize, mediaItemId } = c.req.valid("query");
      const offset = (page - 1) * pageSize;

      const result = await withUserContext(deps.db, auth.user.id, async (tx) => {
        const filters = [eq(mediaActivity.userId, auth.user.id)];
        if (mediaItemId) {
          filters.push(eq(mediaActivity.mediaItemId, mediaItemId));
        }
        const whereClause = and(...filters);

        const [totalRow, rows] = await Promise.all([
          tx.select({ value: count() }).from(mediaActivity).where(whereClause),
          tx
            .select({
              activity: mediaActivity,
              media: {
                id: mediaItems.id,
                mediaType: mediaItems.mediaType,
                title: mediaItems.title,
                releaseDate: mediaItems.releaseDate,
                posterUrl: mediaItems.posterUrl,
              },
              episode: {
                id: tvEpisodes.id,
                seasonNumber: tvEpisodes.seasonNumber,
                episodeNumber: tvEpisodes.episodeNumber,
                name: tvEpisodes.name,
              },
            })
            .from(mediaActivity)
            .innerJoin(mediaItems, eq(mediaActivity.mediaItemId, mediaItems.id))
            .leftJoin(tvEpisodes, eq(mediaActivity.tvEpisodeId, tvEpisodes.id))
            .where(whereClause)
            .orderBy(sql`${mediaActivity.watchedAt} DESC NULLS LAST`, desc(mediaActivity.createdAt))
            .limit(pageSize)
            .offset(offset),
        ]);

        const [mediaLocMap, episodeLocMap] = await Promise.all([
          loadMediaLocalizationMap(
            deps.db,
            rows.map((r) => r.media.id),
            locale,
          ),
          loadEpisodeLocalizationMap(
            deps.db,
            rows.map((r) => r.episode?.id).filter((id): id is string => Boolean(id)),
            locale,
          ),
        ]);

        const totalItems = Number(totalRow[0]?.value ?? 0);
        return {
          items: rows.map((row) => {
            const mediaLoc = mediaLocMap.get(row.media.id);
            const localizedMedia = mediaLoc
              ? {
                  ...row.media,
                  title: mediaLoc.title || row.media.title,
                  posterUrl: mediaLoc.posterUrl ?? row.media.posterUrl,
                }
              : row.media;
            const epLoc = row.episode?.id ? episodeLocMap.get(row.episode.id) : undefined;
            const localizedEp = row.episode?.id
              ? { ...row.episode, name: epLoc?.name || row.episode.name }
              : null;
            return toActivityDto(row.activity, localizedMedia, localizedEp);
          }),
          pagination: {
            page,
            pageSize,
            totalItems,
            totalPages: Math.ceil(totalItems / pageSize),
          },
        };
      });

      return c.json(result, 200);
    });

    const nextUpRoute = createRoute({
      method: "get",
      path: `${basePath}/next-up`,
      tags: ["Activity"],
      summary: "Return the next unwatched regular episode for in-progress TV shows",
      request: {
        query: z.object({
          limit: z.coerce.number().int().min(1).max(100).optional(),
        }),
      },
      responses: {
        200: {
          description: "Continue watching / Next Up TV episodes",
          content: { "application/json": { schema: nextUpResponseSchema } },
        },
      },
    });

    app.openapi(nextUpRoute, async (c) => {
      const auth = getAuthContext(c);
      const locale = resolveRequestLocale(c);
      const { limit: requestedLimit } = c.req.valid("query");
      const limit = requestedLimit ?? 20;

      const { items, upcoming, hasMore } = await withUserContext(
        deps.db,
        auth.user.id,
        async (tx) => {
          const fetchedShowRows = await tx
            .select({
              mediaItemId: mediaItems.id,
              title: mediaItems.title,
              posterUrl: mediaItems.posterUrl,
              backdropUrl: mediaItems.backdropUrl,
              updatedAt: userMedia.updatedAt,
            })
            .from(userMedia)
            .innerJoin(mediaItems, eq(userMedia.mediaItemId, mediaItems.id))
            .where(
              and(
                eq(userMedia.userId, auth.user.id),
                eq(mediaItems.mediaType, "tv_show"),
                inArray(userMedia.status, [...NEXT_UP_ELIGIBLE_STATUSES]),
              ),
            )
            .orderBy(
              sql`CASE WHEN ${userMedia.status} = 'in_progress' THEN 0 ELSE 1 END`,
              desc(userMedia.updatedAt),
            )
            .limit(limit + 1);

          const hasMoreShows = fetchedShowRows.length > limit;
          const showRows = hasMoreShows ? fetchedShowRows.slice(0, limit) : fetchedShowRows;

          const locMap = await loadMediaLocalizationMap(
            deps.db,
            showRows.map((s) => s.mediaItemId),
            locale,
          );

          const readyResults = [];
          const upcomingResults = [];
          const epLocalizationTargets: Array<{
            tvEpisodeId: string;
            mediaItemId: string;
            seasonNumber: number;
          }> = [];
          const nextEpisodeIds: string[] = [];

          const tvProgressMap = await computeUserTvProgressBatch(
            tx,
            auth.user.id,
            showRows.map((s) => s.mediaItemId),
          );

          for (const show of showRows) {
            const loc = locMap.get(show.mediaItemId);
            const localizedTitle = loc?.title ?? show.title;
            const localizedPoster = loc?.posterUrl ?? show.posterUrl;
            const localizedBackdrop = loc?.backdropUrl ?? show.backdropUrl;
            const progress = tvProgressMap.get(show.mediaItemId)?.progress;
            if (!progress) continue;
            if (progress.nextEpisode?.id) {
              epLocalizationTargets.push({
                tvEpisodeId: progress.nextEpisode.id,
                mediaItemId: show.mediaItemId,
                seasonNumber: progress.nextEpisode.seasonNumber,
              });
              nextEpisodeIds.push(progress.nextEpisode.id);
              readyResults.push({
                mediaItemId: show.mediaItemId,
                title: localizedTitle,
                posterUrl: localizedPoster,
                backdropUrl: localizedBackdrop,
                watchedRegularEpisodes: progress.watchedRegularEpisodes,
                totalRegularEpisodes: progress.totalRegularEpisodes,
                completionPercentage: progress.completionPercentage,
                nextEpisode: {
                  id: progress.nextEpisode.id,
                  seasonNumber: progress.nextEpisode.seasonNumber,
                  episodeNumber: progress.nextEpisode.episodeNumber,
                  name: progress.nextEpisode.name,
                  airDate: progress.nextEpisode.airDate,
                  stillUrl: progress.nextEpisode.stillUrl,
                  playbackProgress: null as {
                    positionSeconds: number;
                    durationSeconds: number | null;
                    progressPercent: number;
                    updatedAt: string;
                  } | null,
                },
              });
            } else if (progress.upcomingEpisode?.id) {
              epLocalizationTargets.push({
                tvEpisodeId: progress.upcomingEpisode.id,
                mediaItemId: show.mediaItemId,
                seasonNumber: progress.upcomingEpisode.seasonNumber,
              });
              upcomingResults.push({
                mediaItemId: show.mediaItemId,
                title: localizedTitle,
                posterUrl: localizedPoster,
                backdropUrl: localizedBackdrop,
                watchedRegularEpisodes: progress.watchedRegularEpisodes,
                totalRegularEpisodes: progress.totalRegularEpisodes,
                completionPercentage: progress.completionPercentage,
                nextEpisode: {
                  id: progress.upcomingEpisode.id,
                  seasonNumber: progress.upcomingEpisode.seasonNumber,
                  episodeNumber: progress.upcomingEpisode.episodeNumber,
                  name: progress.upcomingEpisode.name,
                  airDate: progress.upcomingEpisode.airDate,
                  stillUrl: progress.upcomingEpisode.stillUrl,
                  playbackProgress: null as {
                    positionSeconds: number;
                    durationSeconds: number | null;
                    progressPercent: number;
                    updatedAt: string;
                  } | null,
                },
              });
            }
          }

          const allNextEpisodeIds = [
            ...nextEpisodeIds,
            ...upcomingResults.map((u) => u.nextEpisode.id),
          ];
          const [epLocMap, progressRows] = await Promise.all([
            ensureEpisodesLocalizedFromTmdb(deps.db, deps.tmdb, epLocalizationTargets, locale),
            allNextEpisodeIds.length > 0
              ? tx
                  .select()
                  .from(userPlaybackProgress)
                  .where(
                    and(
                      eq(userPlaybackProgress.userId, auth.user.id),
                      inArray(userPlaybackProgress.tvEpisodeId, allNextEpisodeIds),
                    ),
                  )
              : Promise.resolve([]),
          ]);

          const progressByEpId = new Map(
            progressRows
              .filter((r): r is UserPlaybackProgressRow & { tvEpisodeId: string } =>
                Boolean(r.tvEpisodeId),
              )
              .map((r) => [
                r.tvEpisodeId,
                {
                  positionSeconds: r.positionSeconds,
                  durationSeconds: r.durationSeconds ?? null,
                  progressPercent: r.progressPercent,
                  updatedAt: r.updatedAt.toISOString(),
                },
              ]),
          );

          for (const item of readyResults) {
            const epLoc = epLocMap.get(item.nextEpisode.id);
            if (epLoc?.name) item.nextEpisode.name = epLoc.name;
            item.nextEpisode.playbackProgress = progressByEpId.get(item.nextEpisode.id) ?? null;
          }
          for (const item of upcomingResults) {
            const epLoc = epLocMap.get(item.nextEpisode.id);
            if (epLoc?.name) item.nextEpisode.name = epLoc.name;
            item.nextEpisode.playbackProgress = progressByEpId.get(item.nextEpisode.id) ?? null;
          }

          return { items: readyResults, upcoming: upcomingResults, hasMore: hasMoreShows };
        },
      );

      return c.json({ items, upcoming, hasMore }, 200);
    });

    // ── Exact Playback / Resume Progress (per-user, RLS-isolated) ────────────
    const listProgressRoute = createRoute({
      method: "get",
      path: `${basePath}/progress`,
      tags: ["Activity"],
      summary: "List saved playback resume positions for movies and TV episodes",
      request: {
        query: playbackProgressQuerySchema,
      },
      responses: {
        200: {
          description: "Saved playback resume positions",
          content: { "application/json": { schema: playbackProgressListResponseSchema } },
        },
      },
    });

    app.openapi(listProgressRoute, async (c) => {
      const auth = getAuthContext(c);
      const { mediaItemId, tvEpisodeId } = c.req.valid("query");

      const items = await withUserContext(deps.db, auth.user.id, async (tx) => {
        const filters = [eq(userPlaybackProgress.userId, auth.user.id)];
        if (mediaItemId) {
          filters.push(eq(userPlaybackProgress.mediaItemId, mediaItemId));
        }
        if (tvEpisodeId) {
          filters.push(eq(userPlaybackProgress.tvEpisodeId, tvEpisodeId));
        }
        const rows = await tx
          .select()
          .from(userPlaybackProgress)
          .where(and(...filters))
          .orderBy(desc(userPlaybackProgress.updatedAt))
          .limit(100);
        return rows.map(toPlaybackProgressDto);
      });

      return c.json({ items }, 200);
    });

    const upsertProgressRoute = createRoute({
      method: "put",
      path: `${basePath}/progress`,
      tags: ["Activity"],
      summary: "Save or update exact playback position (in seconds) for a movie or TV episode",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: upsertPlaybackProgressSchema } },
        },
      },
      responses: {
        200: {
          description: "Saved playback progress entry",
          content: { "application/json": { schema: playbackProgressEntrySchema } },
        },
        400: {
          description: "Invalid media or episode reference",
          content: { "application/json": { schema: apiErrorSchema } },
        },
        404: {
          description: "Catalog item or episode not found",
          content: { "application/json": { schema: apiErrorSchema } },
        },
      },
    });

    app.openapi(upsertProgressRoute, async (c) => {
      const auth = getAuthContext(c);
      const input = c.req.valid("json");

      const outcome = await withUserContext(deps.db, auth.user.id, async (tx) => {
        const [catalogItem] = await tx
          .select({ id: mediaItems.id, mediaType: mediaItems.mediaType })
          .from(mediaItems)
          .where(eq(mediaItems.id, input.mediaItemId))
          .limit(1);
        if (!catalogItem) {
          return { kind: "not_found" as const, message: "Catalog item not found" };
        }

        const tvEpisodeId = input.tvEpisodeId ?? null;
        if (tvEpisodeId) {
          if (catalogItem.mediaType !== "tv_show") {
            return {
              kind: "validation" as const,
              message: "tvEpisodeId can only be attached to tv_show catalog entries",
            };
          }
          const [ep] = await tx
            .select({ id: tvEpisodes.id })
            .from(tvEpisodes)
            .where(and(eq(tvEpisodes.id, tvEpisodeId), eq(tvEpisodes.mediaItemId, catalogItem.id)))
            .limit(1);
          if (!ep) {
            return { kind: "not_found" as const, message: "TV episode not found for this show" };
          }
        }

        const durationSeconds =
          input.durationSeconds && input.durationSeconds > 0 ? input.durationSeconds : null;
        const computedPercent =
          durationSeconds && durationSeconds > 0
            ? Math.min(
                100,
                Math.max(0, Math.round((input.positionSeconds / durationSeconds) * 100)),
              )
            : Math.min(100, Math.max(0, input.progressPercent ?? 0));

        const now = new Date();
        const existingFilter = tvEpisodeId
          ? and(
              eq(userPlaybackProgress.userId, auth.user.id),
              eq(userPlaybackProgress.mediaItemId, input.mediaItemId),
              eq(userPlaybackProgress.tvEpisodeId, tvEpisodeId),
            )
          : and(
              eq(userPlaybackProgress.userId, auth.user.id),
              eq(userPlaybackProgress.mediaItemId, input.mediaItemId),
              isNull(userPlaybackProgress.tvEpisodeId),
            );

        const [existing] = await tx
          .select()
          .from(userPlaybackProgress)
          .where(existingFilter)
          .limit(1);

        let saved: UserPlaybackProgressRow | undefined;
        if (existing) {
          const [updated] = await tx
            .update(userPlaybackProgress)
            .set({
              positionSeconds: input.positionSeconds,
              durationSeconds,
              progressPercent: computedPercent,
              updatedAt: now,
            })
            .where(
              and(
                eq(userPlaybackProgress.id, existing.id),
                eq(userPlaybackProgress.userId, auth.user.id),
              ),
            )
            .returning();
          saved = updated;
        } else {
          const [inserted] = await tx
            .insert(userPlaybackProgress)
            .values({
              userId: auth.user.id,
              mediaItemId: input.mediaItemId,
              tvEpisodeId,
              positionSeconds: input.positionSeconds,
              durationSeconds,
              progressPercent: computedPercent,
              createdAt: now,
              updatedAt: now,
            })
            .returning();
          saved = inserted;
        }

        // Ensure item is tracked in user's library as in_progress if not yet tracked (or planned)
        const [existingLib] = await tx
          .select({ id: userMedia.id, status: userMedia.status })
          .from(userMedia)
          .where(
            and(eq(userMedia.userId, auth.user.id), eq(userMedia.mediaItemId, input.mediaItemId)),
          )
          .limit(1);

        if (!existingLib) {
          await tx.insert(userMedia).values({
            userId: auth.user.id,
            mediaItemId: input.mediaItemId,
            status: "in_progress",
            inWatchlist: false,
          });
        } else if (existingLib.status === "planned") {
          await tx
            .update(userMedia)
            .set({ status: "in_progress", updatedAt: now })
            .where(and(eq(userMedia.id, existingLib.id), eq(userMedia.userId, auth.user.id)));
        }

        if (!saved) {
          throw new Error("Failed to save playback progress");
        }
        return { kind: "ok" as const, entry: toPlaybackProgressDto(saved) };
      });

      if (outcome.kind === "not_found") {
        return c.json(
          {
            error: {
              code: "NOT_FOUND" as const,
              message: outcome.message,
              requestId: c.get("requestId"),
            },
          },
          404,
        );
      }
      if (outcome.kind === "validation") {
        return c.json(
          {
            error: {
              code: "VALIDATION_ERROR" as const,
              message: outcome.message,
              requestId: c.get("requestId"),
            },
          },
          400,
        );
      }
      return c.json(outcome.entry, 200);
    });

    const deleteProgressRoute = createRoute({
      method: "delete",
      path: `${basePath}/progress`,
      tags: ["Activity"],
      summary: "Clear saved playback resume position for a movie or TV episode",
      request: {
        query: z.object({
          mediaItemId: z.string().uuid(),
          tvEpisodeId: z.string().uuid().optional(),
        }),
      },
      responses: {
        204: { description: "Playback progress cleared" },
      },
    });

    app.openapi(deleteProgressRoute, async (c) => {
      const auth = getAuthContext(c);
      const { mediaItemId, tvEpisodeId } = c.req.valid("query");

      await withUserContext(deps.db, auth.user.id, async (tx) => {
        const filter = tvEpisodeId
          ? and(
              eq(userPlaybackProgress.userId, auth.user.id),
              eq(userPlaybackProgress.mediaItemId, mediaItemId),
              eq(userPlaybackProgress.tvEpisodeId, tvEpisodeId),
            )
          : and(
              eq(userPlaybackProgress.userId, auth.user.id),
              eq(userPlaybackProgress.mediaItemId, mediaItemId),
              isNull(userPlaybackProgress.tvEpisodeId),
            );
        await tx.delete(userPlaybackProgress).where(filter);
      });

      return c.body(null, 204);
    });

    const logActivityRoute = createRoute({
      method: "post",
      path: basePath,
      tags: ["Activity"],
      summary: "Log a watch or rewatch event (append-only; never overwrites prior watches)",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: logActivitySchema } },
        },
      },
      responses: {
        201: {
          description: "Watch activity logged",
          content: { "application/json": { schema: activityEntrySchema } },
        },
        400: {
          description: "Invalid episode/media combination",
          content: { "application/json": { schema: apiErrorSchema } },
        },
        404: {
          description: "Catalog item or TV episode not found",
          content: { "application/json": { schema: apiErrorSchema } },
        },
        409: {
          description: "Idempotency key already used for a different media item or episode",
          content: { "application/json": { schema: apiErrorSchema } },
        },
      },
    });

    app.openapi(logActivityRoute, async (c) => {
      const auth = getAuthContext(c);
      const input = c.req.valid("json");
      const headerIdempotencyKey = c.req.header("idempotency-key")?.trim();
      const idempotencyKey = input.idempotencyKey ?? (headerIdempotencyKey || undefined);

      const outcome = await withUserContext(deps.db, auth.user.id, async (tx) => {
        const catalogRows = await tx
          .select({
            id: mediaItems.id,
            mediaType: mediaItems.mediaType,
            title: mediaItems.title,
            releaseDate: mediaItems.releaseDate,
            posterUrl: mediaItems.posterUrl,
          })
          .from(mediaItems)
          .where(eq(mediaItems.id, input.mediaItemId))
          .limit(1);

        const catalogItem = catalogRows[0];
        if (!catalogItem) {
          return { kind: "catalog_missing" as const };
        }

        let episodeSummary: {
          id: string;
          seasonNumber: number;
          episodeNumber: number;
          name: string;
        } | null = null;

        if (input.tvEpisodeId) {
          if (catalogItem.mediaType !== "tv_show") {
            return { kind: "invalid_episode_media" as const };
          }
          const epRows = await tx
            .select({
              id: tvEpisodes.id,
              mediaItemId: tvEpisodes.mediaItemId,
              seasonNumber: tvEpisodes.seasonNumber,
              episodeNumber: tvEpisodes.episodeNumber,
              name: tvEpisodes.name,
            })
            .from(tvEpisodes)
            .where(eq(tvEpisodes.id, input.tvEpisodeId))
            .limit(1);

          const ep = epRows[0];
          if (!ep || ep.mediaItemId !== catalogItem.id) {
            return { kind: "episode_missing" as const };
          }
          episodeSummary = {
            id: ep.id,
            seasonNumber: ep.seasonNumber,
            episodeNumber: ep.episodeNumber,
            name: ep.name,
          };
        }

        if (idempotencyKey) {
          const existingIdempotent = await tx
            .select()
            .from(mediaActivity)
            .where(
              and(
                eq(mediaActivity.userId, auth.user.id),
                eq(mediaActivity.idempotencyKey, idempotencyKey),
              ),
            )
            .limit(1);

          if (existingIdempotent[0]) {
            const existing = existingIdempotent[0];
            if (
              existing.mediaItemId !== input.mediaItemId ||
              (existing.tvEpisodeId ?? null) !== (input.tvEpisodeId ?? null)
            ) {
              return { kind: "idempotency_conflict" as const };
            }
            return {
              kind: "ok" as const,
              entry: toActivityDto(existing, catalogItem, episodeSummary),
            };
          }
        }

        let isRewatch = input.isRewatch;
        if (isRewatch === undefined) {
          const rewatchFilter = input.tvEpisodeId
            ? and(
                eq(mediaActivity.userId, auth.user.id),
                eq(mediaActivity.mediaItemId, input.mediaItemId),
                eq(mediaActivity.tvEpisodeId, input.tvEpisodeId),
              )
            : and(
                eq(mediaActivity.userId, auth.user.id),
                eq(mediaActivity.mediaItemId, input.mediaItemId),
                isNull(mediaActivity.tvEpisodeId),
              );
          const priorRows = await tx
            .select({ value: count() })
            .from(mediaActivity)
            .where(rewatchFilter);
          isRewatch = Number(priorRows[0]?.value ?? 0) > 0;
        }

        const resolvedWatchedAt =
          input.dateUnknown === true || input.watchedAt === null ? null : new Date(input.watchedAt);

        const inserted = await tx
          .insert(mediaActivity)
          .values({
            userId: auth.user.id,
            mediaItemId: input.mediaItemId,
            tvEpisodeId: input.tvEpisodeId ?? null,
            watchedAt: resolvedWatchedAt,
            watchedTimeKnown: resolvedWatchedAt === null ? false : (input.watchedTimeKnown ?? true),
            isRewatch,
            source: input.source ?? null,
            notes: input.notes ?? null,
            idempotencyKey: idempotencyKey ?? null,
          })
          .onConflictDoNothing({
            target: [mediaActivity.userId, mediaActivity.idempotencyKey],
          })
          .returning();

        const activityRow = inserted[0];
        if (!activityRow) {
          if (idempotencyKey) {
            const existingAfterConflict = await tx
              .select()
              .from(mediaActivity)
              .where(
                and(
                  eq(mediaActivity.userId, auth.user.id),
                  eq(mediaActivity.idempotencyKey, idempotencyKey),
                ),
              )
              .limit(1);
            const existing = existingAfterConflict[0];
            if (existing) {
              if (
                existing.mediaItemId !== input.mediaItemId ||
                (existing.tvEpisodeId ?? null) !== (input.tvEpisodeId ?? null)
              ) {
                return { kind: "idempotency_conflict" as const };
              }
              return {
                kind: "ok" as const,
                entry: toActivityDto(existing, catalogItem, episodeSummary),
              };
            }
          }
          throw new Error("Failed to insert activity record");
        }

        // Auto-clear saved playback resume position once a full watch is logged
        const clearProgressFilter = input.tvEpisodeId
          ? and(
              eq(userPlaybackProgress.userId, auth.user.id),
              eq(userPlaybackProgress.mediaItemId, input.mediaItemId),
              eq(userPlaybackProgress.tvEpisodeId, input.tvEpisodeId),
            )
          : and(
              eq(userPlaybackProgress.userId, auth.user.id),
              eq(userPlaybackProgress.mediaItemId, input.mediaItemId),
              isNull(userPlaybackProgress.tvEpisodeId),
            );
        await tx.delete(userPlaybackProgress).where(clearProgressFilter);

        if (input.markCompleted) {
          if (catalogItem.mediaType === "tv_show") {
            await syncTvLibraryStatusAfterWatch(tx, auth.user.id, input.mediaItemId);
          } else {
            await tx
              .insert(userMedia)
              .values({
                userId: auth.user.id,
                mediaItemId: input.mediaItemId,
                status: "completed",
                inWatchlist: false,
              })
              .onConflictDoUpdate({
                target: [userMedia.userId, userMedia.mediaItemId],
                set: { status: "completed", inWatchlist: false, updatedAt: new Date() },
              });
          }
        }

        return {
          kind: "ok" as const,
          entry: toActivityDto(activityRow, catalogItem, episodeSummary),
        };
      });

      if (outcome.kind === "idempotency_conflict") {
        return c.json(
          {
            error: {
              code: "CONFLICT" as const,
              message: "Idempotency key was already used for a different media item or episode",
              requestId: c.get("requestId"),
            },
          },
          409,
        );
      }

      if (outcome.kind === "invalid_episode_media") {
        return c.json(
          {
            error: {
              code: "VALIDATION_ERROR" as const,
              message: "tvEpisodeId can only be attached to tv_show catalog entries",
              requestId: c.get("requestId"),
            },
          },
          400,
        );
      }

      if (outcome.kind === "catalog_missing" || outcome.kind === "episode_missing") {
        return c.json(
          {
            error: {
              code: "NOT_FOUND" as const,
              message:
                outcome.kind === "episode_missing"
                  ? "TV episode not found for this TV show"
                  : "Catalog item not found",
              requestId: c.get("requestId"),
            },
          },
          404,
        );
      }

      return c.json(outcome.entry, 201);
    });

    const updateActivityRoute = createRoute({
      method: "patch",
      path: `${basePath}/{activityId}`,
      tags: ["Activity"],
      summary: "Update a personal watch event owned by the authenticated user",
      request: {
        params: z.object({ activityId: z.string().uuid() }),
        body: {
          required: true,
          content: { "application/json": { schema: updateActivitySchema } },
        },
      },
      responses: {
        200: {
          description: "Updated activity entry",
          content: { "application/json": { schema: activityEntrySchema } },
        },
        404: {
          description: "Activity entry not found",
          content: { "application/json": { schema: apiErrorSchema } },
        },
      },
    });

    app.openapi(updateActivityRoute, async (c) => {
      const auth = getAuthContext(c);
      const { activityId } = c.req.valid("param");
      const input = c.req.valid("json");

      const resolvedWatchedTimeKnown = input.watchedAt === null ? false : input.watchedTimeKnown;

      const updated = await withUserContext(deps.db, auth.user.id, async (tx) => {
        const rows = await tx
          .update(mediaActivity)
          .set({
            ...(input.watchedAt !== undefined
              ? { watchedAt: input.watchedAt === null ? null : new Date(input.watchedAt) }
              : {}),
            ...(resolvedWatchedTimeKnown !== undefined
              ? { watchedTimeKnown: resolvedWatchedTimeKnown }
              : {}),
            ...(input.isRewatch !== undefined ? { isRewatch: input.isRewatch } : {}),
            ...(input.source !== undefined ? { source: input.source } : {}),
            ...(input.notes !== undefined ? { notes: input.notes } : {}),
            updatedAt: new Date(),
          })
          .where(and(eq(mediaActivity.id, activityId), eq(mediaActivity.userId, auth.user.id)))
          .returning();
        return rows[0] ?? null;
      });

      if (!updated) {
        return c.json(
          {
            error: {
              code: "NOT_FOUND" as const,
              message: "Activity entry not found",
              requestId: c.get("requestId"),
            },
          },
          404,
        );
      }

      return c.json(toActivityDto(updated), 200);
    });

    const deleteActivityRoute = createRoute({
      method: "delete",
      path: `${basePath}/{activityId}`,
      tags: ["Activity"],
      summary: "Delete a personal watch event owned by the authenticated user",
      request: {
        params: z.object({ activityId: z.string().uuid() }),
      },
      responses: {
        204: { description: "Activity entry deleted" },
        404: {
          description: "Activity entry not found",
          content: { "application/json": { schema: apiErrorSchema } },
        },
      },
    });

    app.openapi(deleteActivityRoute, async (c) => {
      const auth = getAuthContext(c);
      const { activityId } = c.req.valid("param");

      const deleted = await withUserContext(deps.db, auth.user.id, async (tx) => {
        const rows = await tx
          .delete(mediaActivity)
          .where(and(eq(mediaActivity.id, activityId), eq(mediaActivity.userId, auth.user.id)))
          .returning({
            id: mediaActivity.id,
            mediaItemId: mediaActivity.mediaItemId,
          });
        const deletedRow = rows[0];
        if (!deletedRow) return false;

        const [cat] = await tx
          .select({ mediaType: mediaItems.mediaType })
          .from(mediaItems)
          .where(eq(mediaItems.id, deletedRow.mediaItemId))
          .limit(1);

        if (cat?.mediaType === "tv_show") {
          await syncTvLibraryStatusAfterWatch(tx, auth.user.id, deletedRow.mediaItemId, {
            createIfMissing: false,
            preserveDropped: true,
            downgradeIfEmpty: true,
          });
        } else {
          const [remaining] = await tx
            .select({ value: count() })
            .from(mediaActivity)
            .where(
              and(
                eq(mediaActivity.userId, auth.user.id),
                eq(mediaActivity.mediaItemId, deletedRow.mediaItemId),
              ),
            );
          if (Number(remaining?.value ?? 0) === 0) {
            await tx
              .update(userMedia)
              .set({ status: "planned", updatedAt: new Date() })
              .where(
                and(
                  eq(userMedia.userId, auth.user.id),
                  eq(userMedia.mediaItemId, deletedRow.mediaItemId),
                  eq(userMedia.status, "completed"),
                ),
              );
          }
        }
        return true;
      });

      if (!deleted) {
        return c.json(
          {
            error: {
              code: "NOT_FOUND" as const,
              message: "Activity entry not found",
              requestId: c.get("requestId"),
            },
          },
          404,
        );
      }

      return c.body(null, 204);
    });

    const batchLogActivityRoute = createRoute({
      method: "post",
      path: `${basePath}/batch`,
      tags: ["Activity"],
      summary: "Batch-log up to 200 idempotent watch/rewatch entries in a single request",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: batchLogActivitySchema,
            },
          },
        },
      },
      responses: {
        200: {
          description: "Batch watch logging summary",
          content: {
            "application/json": {
              schema: z.object({
                inserted: z.number().int().nonnegative(),
                skipped: z.number().int().nonnegative(),
              }),
            },
          },
        },
      },
    });

    app.openapi(batchLogActivityRoute, async (c) => {
      const auth = getAuthContext(c);
      const { items } = c.req.valid("json");

      const result = await withUserContext(deps.db, auth.user.id, async (tx) => {
        let insertedCount = 0;
        let skippedCount = 0;
        const tvShowIdsToSync = new Set<string>();
        const movieIdsToComplete = new Set<string>();

        const mediaTypeCache = new Map<string, string>();
        const episodeOwnerCache = new Map<string, string | null>();

        for (const item of items) {
          let mediaType = mediaTypeCache.get(item.mediaItemId);
          if (!mediaType) {
            const [cat] = await tx
              .select({ mediaType: mediaItems.mediaType })
              .from(mediaItems)
              .where(eq(mediaItems.id, item.mediaItemId))
              .limit(1);
            if (!cat) {
              skippedCount += 1;
              continue;
            }
            mediaType = cat.mediaType;
            mediaTypeCache.set(item.mediaItemId, mediaType);
          }

          if (item.tvEpisodeId) {
            if (mediaType !== "tv_show") {
              skippedCount += 1;
              continue;
            }
            let epMediaItemId = episodeOwnerCache.get(item.tvEpisodeId);
            if (epMediaItemId === undefined) {
              const [ep] = await tx
                .select({ mediaItemId: tvEpisodes.mediaItemId })
                .from(tvEpisodes)
                .where(eq(tvEpisodes.id, item.tvEpisodeId))
                .limit(1);
              epMediaItemId = ep?.mediaItemId ?? null;
              episodeOwnerCache.set(item.tvEpisodeId, epMediaItemId);
            }
            if (epMediaItemId !== item.mediaItemId) {
              skippedCount += 1;
              continue;
            }
          }

          const resolvedWatchedAt =
            item.dateUnknown === true || item.watchedAt === null ? null : new Date(item.watchedAt);

          let resolvedIsRewatch = item.isRewatch;
          if (resolvedIsRewatch === undefined) {
            const priorRows = await tx
              .select({ value: count() })
              .from(mediaActivity)
              .where(
                item.tvEpisodeId
                  ? and(
                      eq(mediaActivity.userId, auth.user.id),
                      eq(mediaActivity.mediaItemId, item.mediaItemId),
                      eq(mediaActivity.tvEpisodeId, item.tvEpisodeId),
                    )
                  : and(
                      eq(mediaActivity.userId, auth.user.id),
                      eq(mediaActivity.mediaItemId, item.mediaItemId),
                      isNull(mediaActivity.tvEpisodeId),
                    ),
              );
            resolvedIsRewatch = Number(priorRows[0]?.value ?? 0) > 0;
          }

          const inserted = await tx
            .insert(mediaActivity)
            .values({
              userId: auth.user.id,
              mediaItemId: item.mediaItemId,
              tvEpisodeId: item.tvEpisodeId ?? null,
              watchedAt: resolvedWatchedAt,
              watchedTimeKnown:
                resolvedWatchedAt === null ? false : (item.watchedTimeKnown ?? true),
              isRewatch: resolvedIsRewatch,
              source: item.source ?? null,
              notes: item.notes ?? null,
              idempotencyKey: item.idempotencyKey ?? null,
            })
            .onConflictDoNothing()
            .returning({ id: mediaActivity.id });

          if (inserted.length > 0) {
            insertedCount += 1;
            const clearProgressFilter = item.tvEpisodeId
              ? and(
                  eq(userPlaybackProgress.userId, auth.user.id),
                  eq(userPlaybackProgress.mediaItemId, item.mediaItemId),
                  eq(userPlaybackProgress.tvEpisodeId, item.tvEpisodeId),
                )
              : and(
                  eq(userPlaybackProgress.userId, auth.user.id),
                  eq(userPlaybackProgress.mediaItemId, item.mediaItemId),
                  isNull(userPlaybackProgress.tvEpisodeId),
                );
            await tx.delete(userPlaybackProgress).where(clearProgressFilter);

            if (item.markCompleted) {
              if (mediaType === "tv_show") {
                tvShowIdsToSync.add(item.mediaItemId);
              } else {
                movieIdsToComplete.add(item.mediaItemId);
              }
            }
          } else {
            skippedCount += 1;
          }
        }

        for (const showId of tvShowIdsToSync) {
          await syncTvLibraryStatusAfterWatch(tx, auth.user.id, showId);
        }

        for (const movieId of movieIdsToComplete) {
          await tx
            .insert(userMedia)
            .values({
              userId: auth.user.id,
              mediaItemId: movieId,
              status: "completed",
              inWatchlist: false,
            })
            .onConflictDoUpdate({
              target: [userMedia.userId, userMedia.mediaItemId],
              set: { status: "completed", inWatchlist: false, updatedAt: new Date() },
            });
        }

        return { inserted: insertedCount, skipped: skippedCount };
      });

      return c.json(result, 200);
    });
  };

  mountRoutes("/api/v1/watches");
  mountRoutes("/api/v1/activity");
}
