import { type OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import {
  type MediaActivityRow,
  type OryvenDatabase,
  mediaActivity,
  mediaItems,
  tvEpisodes,
  userMedia,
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
  updateActivitySchema,
} from "@oryven/shared";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext } from "../authorization/middleware.ts";
import { loadMediaLocalizationMap, resolveRequestLocale } from "../movies/localization.ts";
import { computeUserTvProgress, syncTvLibraryStatusAfterWatch } from "../tv/service.ts";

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
    isRewatch: row.isRewatch,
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

        const totalItems = Number(totalRow[0]?.value ?? 0);
        return {
          items: rows.map((row) =>
            toActivityDto(row.activity, row.media, row.episode?.id ? row.episode : null),
          ),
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

      const { items, upcoming } = await withUserContext(deps.db, auth.user.id, async (tx) => {
        const showRows = await tx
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
              eq(userMedia.status, "in_progress"),
            ),
          )
          .orderBy(desc(userMedia.updatedAt))
          .limit(20);

        const locMap = await loadMediaLocalizationMap(
          deps.db,
          showRows.map((s) => s.mediaItemId),
          locale,
        );

        const readyResults = [];
        const upcomingResults = [];
        for (const show of showRows) {
          const loc = locMap.get(show.mediaItemId);
          const localizedTitle = loc?.title ?? show.title;
          const localizedPoster = loc?.posterUrl ?? show.posterUrl;
          const localizedBackdrop = loc?.backdropUrl ?? show.backdropUrl;
          const { progress } = await computeUserTvProgress(tx, auth.user.id, show.mediaItemId);
          if (progress.nextEpisode?.id) {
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
              },
            });
          } else if (progress.upcomingEpisode?.id) {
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
              },
            });
          }
        }
        return { items: readyResults, upcoming: upcomingResults };
      });

      return c.json({ items, upcoming }, 200);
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
            let existingEpSummary = null;
            if (existingIdempotent[0].tvEpisodeId) {
              const epRows = await tx
                .select({
                  id: tvEpisodes.id,
                  seasonNumber: tvEpisodes.seasonNumber,
                  episodeNumber: tvEpisodes.episodeNumber,
                  name: tvEpisodes.name,
                })
                .from(tvEpisodes)
                .where(eq(tvEpisodes.id, existingIdempotent[0].tvEpisodeId))
                .limit(1);
              existingEpSummary = epRows[0] ?? null;
            }
            return {
              kind: "ok" as const,
              entry: toActivityDto(existingIdempotent[0], catalogItem, existingEpSummary),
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
            isRewatch,
            notes: input.notes ?? null,
            idempotencyKey: idempotencyKey ?? null,
          })
          .returning();

        const activityRow = inserted[0];
        if (!activityRow) {
          throw new Error("Failed to insert activity record");
        }

        if (input.markCompleted) {
          if (catalogItem.mediaType === "tv_show") {
            await syncTvLibraryStatusAfterWatch(tx, auth.user.id, input.mediaItemId);
          } else {
            const existingLib = await tx
              .select({ id: userMedia.id })
              .from(userMedia)
              .where(
                and(
                  eq(userMedia.userId, auth.user.id),
                  eq(userMedia.mediaItemId, input.mediaItemId),
                ),
              )
              .limit(1);

            if (existingLib[0]) {
              await tx
                .update(userMedia)
                .set({ status: "completed", inWatchlist: false, updatedAt: new Date() })
                .where(
                  and(eq(userMedia.id, existingLib[0].id), eq(userMedia.userId, auth.user.id)),
                );
            } else {
              await tx.insert(userMedia).values({
                userId: auth.user.id,
                mediaItemId: input.mediaItemId,
                status: "completed",
                inWatchlist: false,
              });
            }
          }
        }

        return {
          kind: "ok" as const,
          entry: toActivityDto(activityRow, catalogItem, episodeSummary),
        };
      });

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

      const updated = await withUserContext(deps.db, auth.user.id, async (tx) => {
        const rows = await tx
          .update(mediaActivity)
          .set({
            ...(input.watchedAt !== undefined
              ? { watchedAt: input.watchedAt === null ? null : new Date(input.watchedAt) }
              : {}),
            ...(input.isRewatch !== undefined ? { isRewatch: input.isRewatch } : {}),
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
          .returning({ id: mediaActivity.id });
        return rows.length > 0;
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
              isRewatch: resolvedIsRewatch,
              notes: item.notes ?? null,
              idempotencyKey: item.idempotencyKey ?? null,
            })
            .onConflictDoNothing()
            .returning({ id: mediaActivity.id });

          if (inserted.length > 0) {
            insertedCount += 1;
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
            })
            .onConflictDoUpdate({
              target: [userMedia.userId, userMedia.mediaItemId],
              set: { status: "completed", updatedAt: new Date() },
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
