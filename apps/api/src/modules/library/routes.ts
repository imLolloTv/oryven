import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  mediaActivity,
  mediaItemLocalizations,
  mediaItems,
  movieDetails,
  type OryvenDatabase,
  type OryvenTransaction,
  tvEpisodes,
  type UserMediaRow,
  userMedia,
  userTvIgnores,
  withUserContext,
} from "@oryven/database";
import {
  addLibraryEntrySchema,
  apiErrorSchema,
  isDateInFuture,
  type LibraryMediaSummary,
  libraryEntrySchema,
  libraryListQuerySchema,
  paginatedLibraryResponseSchema,
  updateLibraryEntrySchema,
} from "@oryven/shared";
import { and, asc, count, desc, eq, exists, gte, ilike, isNotNull, isNull, or } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext } from "../authorization/middleware.ts";
import { loadMediaLocalizationMap, resolveRequestLocale } from "../movies/localization.ts";
import { computeUserTvProgressBatch } from "../tv/service.ts";

function toLibraryEntryDto(
  row: UserMediaRow,
  mediaItem?: LibraryMediaSummary,
  progress?: {
    watchedEpisodes: number;
    totalEpisodes: number;
    completionPercentage: number;
  } | null,
) {
  return {
    id: row.id,
    userId: row.userId,
    mediaItemId: row.mediaItemId,
    status: row.status,
    inWatchlist: row.inWatchlist,
    rating: row.rating !== null ? Number(row.rating) : null,
    notes: row.notes,
    ...(mediaItem ? { mediaItem } : {}),
    ...(progress !== undefined ? { progress } : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function markUnwatchedRegularEpisodesCompleted(
  tx: OryvenTransaction,
  userId: string,
  mediaItemId: string,
): Promise<void> {
  const regularEpisodes = await tx
    .select({
      id: tvEpisodes.id,
      seasonNumber: tvEpisodes.seasonNumber,
      airDate: tvEpisodes.airDate,
    })
    .from(tvEpisodes)
    .where(and(eq(tvEpisodes.mediaItemId, mediaItemId), gte(tvEpisodes.seasonNumber, 1)));

  if (regularEpisodes.length === 0) {
    return;
  }

  const [watchedRows, ignoreRows] = await Promise.all([
    tx
      .select({ tvEpisodeId: mediaActivity.tvEpisodeId })
      .from(mediaActivity)
      .where(
        and(
          eq(mediaActivity.userId, userId),
          eq(mediaActivity.mediaItemId, mediaItemId),
          isNotNull(mediaActivity.tvEpisodeId),
        ),
      ),
    tx
      .select({
        seasonNumber: userTvIgnores.seasonNumber,
        tvEpisodeId: userTvIgnores.tvEpisodeId,
      })
      .from(userTvIgnores)
      .where(and(eq(userTvIgnores.userId, userId), eq(userTvIgnores.mediaItemId, mediaItemId))),
  ]);

  const watchedIds = new Set(
    watchedRows.map((row) => row.tvEpisodeId).filter((id): id is string => Boolean(id)),
  );
  const ignoredSeasons = new Set<number>();
  const ignoredEpisodeIds = new Set<string>();
  for (const row of ignoreRows) {
    if (row.tvEpisodeId === null) {
      ignoredSeasons.add(row.seasonNumber);
    } else {
      ignoredEpisodeIds.add(row.tvEpisodeId);
    }
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const unwatched = regularEpisodes.filter(
    (ep) =>
      !watchedIds.has(ep.id) &&
      !ignoredSeasons.has(ep.seasonNumber) &&
      !ignoredEpisodeIds.has(ep.id) &&
      !isDateInFuture(ep.airDate, todayIso),
  );

  if (unwatched.length === 0) {
    return;
  }

  await tx.insert(mediaActivity).values(
    unwatched.map((ep) => ({
      userId,
      mediaItemId,
      tvEpisodeId: ep.id,
      watchedAt: null,
      watchedTimeKnown: false,
      isRewatch: false,
      notes: null,
    })),
  );
}

export interface LibraryRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
}

/**
 * Multi-user isolated library CRUD.
 * Ownership is ALWAYS derived from `getAuthContext(c).user.id` AND enforced via PostgreSQL RLS (`withUserContext`).
 */
export function registerLibraryRoutes(app: OpenAPIHono<AppEnv>, deps: LibraryRoutesDeps): void {
  app.use("/api/v1/library", deps.requireAuth);
  app.use("/api/v1/library/*", deps.requireAuth);

  const listLibraryRoute = createRoute({
    method: "get",
    path: "/api/v1/library",
    tags: ["Library"],
    summary: "List personal library entries for the authenticated user",
    request: {
      query: libraryListQuerySchema,
    },
    responses: {
      200: {
        description: "Authenticated user's library entries",
        content: { "application/json": { schema: paginatedLibraryResponseSchema } },
      },
    },
  });

  app.openapi(listLibraryRoute, async (c) => {
    const auth = getAuthContext(c);
    const {
      page,
      pageSize,
      mediaType,
      status,
      inWatchlist,
      q,
      minRating,
      unrated,
      releaseYear,
      sort,
    } = c.req.valid("query");
    const offset = (page - 1) * pageSize;

    const result = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const filters = [eq(userMedia.userId, auth.user.id)];
      if (mediaType) {
        filters.push(eq(mediaItems.mediaType, mediaType));
      }
      if (status) {
        filters.push(eq(userMedia.status, status));
      }
      if (inWatchlist !== undefined) {
        filters.push(eq(userMedia.inWatchlist, inWatchlist));
      }
      if (q && q.length > 0) {
        const pattern = `%${q}%`;
        const searchCondition = or(
          ilike(mediaItems.title, pattern),
          ilike(mediaItems.originalTitle, pattern),
          exists(
            tx
              .select({ one: mediaItemLocalizations.mediaItemId })
              .from(mediaItemLocalizations)
              .where(
                and(
                  eq(mediaItemLocalizations.mediaItemId, mediaItems.id),
                  ilike(mediaItemLocalizations.title, pattern),
                ),
              ),
          ),
        );
        if (searchCondition) {
          filters.push(searchCondition);
        }
      }
      if (unrated === true) {
        filters.push(isNull(userMedia.rating));
      } else if (minRating !== undefined) {
        filters.push(gte(userMedia.rating, String(minRating)));
      }
      if (releaseYear !== undefined) {
        filters.push(ilike(mediaItems.releaseDate, `${releaseYear}%`));
      }
      const whereClause = and(...filters);

      const orderClauses =
        sort === "title_asc"
          ? [asc(mediaItems.title), userMedia.id]
          : sort === "rating_desc"
            ? [desc(userMedia.rating), desc(userMedia.updatedAt), userMedia.id]
            : sort === "created_desc"
              ? [desc(userMedia.createdAt), userMedia.id]
              : [desc(userMedia.updatedAt), userMedia.id];

      const needsMediaJoinForCount = Boolean(
        mediaType || (q && q.length > 0) || releaseYear !== undefined,
      );
      const [totalRow, rows] = await Promise.all([
        needsMediaJoinForCount
          ? tx
              .select({ value: count() })
              .from(userMedia)
              .innerJoin(mediaItems, eq(userMedia.mediaItemId, mediaItems.id))
              .where(whereClause)
          : tx.select({ value: count() }).from(userMedia).where(whereClause),
        tx
          .select({
            entry: userMedia,
            media: {
              id: mediaItems.id,
              mediaType: mediaItems.mediaType,
              title: mediaItems.title,
              originalTitle: mediaItems.originalTitle,
              overview: mediaItems.overview,
              releaseDate: mediaItems.releaseDate,
              posterUrl: mediaItems.posterUrl,
              backdropUrl: mediaItems.backdropUrl,
              runtimeMinutes: movieDetails.runtimeMinutes,
            },
          })
          .from(userMedia)
          .innerJoin(mediaItems, eq(userMedia.mediaItemId, mediaItems.id))
          .leftJoin(movieDetails, eq(mediaItems.id, movieDetails.mediaItemId))
          .where(whereClause)
          .orderBy(...orderClauses)
          .limit(pageSize)
          .offset(offset),
      ]);

      const locale = resolveRequestLocale(c);
      const locMap = await loadMediaLocalizationMap(
        deps.db,
        rows.map((r) => r.media.id),
        locale,
      );

      const totalItems = Number(totalRow[0]?.value ?? 0);
      const tvShowIds = rows.filter((r) => r.media.mediaType === "tv_show").map((r) => r.media.id);
      const tvProgressMap = await computeUserTvProgressBatch(tx, auth.user.id, tvShowIds);

      const items = rows.map((row) => {
        const loc = locMap.get(row.media.id);
        const localizedMedia = loc
          ? {
              ...row.media,
              title: loc.title,
              overview: loc.overview ?? row.media.overview,
              posterUrl: loc.posterUrl ?? row.media.posterUrl,
              backdropUrl: loc.backdropUrl ?? row.media.backdropUrl,
            }
          : row.media;
        if (row.media.mediaType === "tv_show") {
          const entry = tvProgressMap.get(row.media.id);
          const progress = entry?.progress;
          return toLibraryEntryDto(
            row.entry,
            localizedMedia,
            progress
              ? {
                  watchedEpisodes: progress.watchedRegularEpisodes,
                  totalEpisodes: progress.totalRegularEpisodes,
                  completionPercentage: progress.completionPercentage,
                }
              : { watchedEpisodes: 0, totalEpisodes: 0, completionPercentage: 0 },
          );
        }
        return toLibraryEntryDto(row.entry, localizedMedia, null);
      });

      return {
        items,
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

  const addLibraryRoute = createRoute({
    method: "post",
    path: "/api/v1/library",
    tags: ["Library"],
    summary: "Add a catalog item to the authenticated user's personal library",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: addLibraryEntrySchema } },
      },
    },
    responses: {
      201: {
        description: "Library entry created",
        content: { "application/json": { schema: libraryEntrySchema } },
      },
      404: {
        description: "Referenced catalog item does not exist",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      409: {
        description: "Media item already exists in user's library",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(addLibraryRoute, async (c) => {
    const auth = getAuthContext(c);
    const input = c.req.valid("json");

    const outcome = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const catalogRows = await tx
        .select({
          id: mediaItems.id,
          mediaType: mediaItems.mediaType,
          title: mediaItems.title,
          originalTitle: mediaItems.originalTitle,
          overview: mediaItems.overview,
          releaseDate: mediaItems.releaseDate,
          posterUrl: mediaItems.posterUrl,
          backdropUrl: mediaItems.backdropUrl,
          runtimeMinutes: movieDetails.runtimeMinutes,
        })
        .from(mediaItems)
        .leftJoin(movieDetails, eq(mediaItems.id, movieDetails.mediaItemId))
        .where(eq(mediaItems.id, input.mediaItemId))
        .limit(1);

      const media = catalogRows[0];
      if (!media) {
        return { kind: "catalog_missing" as const };
      }

      const inserted = await tx
        .insert(userMedia)
        .values({
          userId: auth.user.id,
          mediaItemId: input.mediaItemId,
          status: input.status,
          inWatchlist: input.inWatchlist,
          rating:
            input.rating !== undefined && input.rating !== null ? input.rating.toFixed(1) : null,
          notes: input.notes ?? null,
        })
        .onConflictDoNothing({
          target: [userMedia.userId, userMedia.mediaItemId],
        })
        .returning();

      const row = inserted[0];
      if (!row) {
        return { kind: "duplicate" as const };
      }

      if (input.status === "completed") {
        await markUnwatchedRegularEpisodesCompleted(tx, auth.user.id, input.mediaItemId);
      }

      return { kind: "created" as const, entry: toLibraryEntryDto(row, media) };
    });

    if (outcome.kind === "catalog_missing") {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            messageCode: "LIBRARY_MEDIA_NOT_FOUND",
            message: "Catalog item not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    if (outcome.kind === "duplicate") {
      return c.json(
        {
          error: {
            code: "CONFLICT" as const,
            messageCode: "LIBRARY_ALREADY_TRACKED",
            message: "Catalog item is already present in your personal library",
            requestId: c.get("requestId"),
          },
        },
        409,
      );
    }

    return c.json(outcome.entry, 201);
  });

  const getLibraryEntryRoute = createRoute({
    method: "get",
    path: "/api/v1/library/{entryId}",
    tags: ["Library"],
    summary: "Fetch a single personal library entry owned by the authenticated user",
    request: {
      params: z.object({ entryId: z.string().uuid() }),
    },
    responses: {
      200: {
        description: "Library entry",
        content: { "application/json": { schema: libraryEntrySchema } },
      },
      404: {
        description: "Library entry not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(getLibraryEntryRoute, async (c) => {
    const auth = getAuthContext(c);
    const { entryId } = c.req.valid("param");

    const row = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const rows = await tx
        .select({
          entry: userMedia,
          media: {
            id: mediaItems.id,
            mediaType: mediaItems.mediaType,
            title: mediaItems.title,
            originalTitle: mediaItems.originalTitle,
            overview: mediaItems.overview,
            releaseDate: mediaItems.releaseDate,
            posterUrl: mediaItems.posterUrl,
            backdropUrl: mediaItems.backdropUrl,
            runtimeMinutes: movieDetails.runtimeMinutes,
          },
        })
        .from(userMedia)
        .innerJoin(mediaItems, eq(userMedia.mediaItemId, mediaItems.id))
        .leftJoin(movieDetails, eq(mediaItems.id, movieDetails.mediaItemId))
        .where(and(eq(userMedia.id, entryId), eq(userMedia.userId, auth.user.id)))
        .limit(1);
      return rows[0] ?? null;
    });

    if (!row) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            messageCode: "LIBRARY_ENTRY_NOT_FOUND",
            message: "Library entry not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.json(toLibraryEntryDto(row.entry, row.media), 200);
  });

  const updateLibraryEntryRoute = createRoute({
    method: "patch",
    path: "/api/v1/library/{entryId}",
    tags: ["Library"],
    summary: "Update a personal library entry owned by the authenticated user",
    request: {
      params: z.object({ entryId: z.string().uuid() }),
      body: {
        required: true,
        content: { "application/json": { schema: updateLibraryEntrySchema } },
      },
    },
    responses: {
      200: {
        description: "Updated library entry",
        content: { "application/json": { schema: libraryEntrySchema } },
      },
      404: {
        description: "Library entry not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(updateLibraryEntryRoute, async (c) => {
    const auth = getAuthContext(c);
    const { entryId } = c.req.valid("param");
    const input = c.req.valid("json");

    const updated = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const resolvedInWatchlist =
        input.inWatchlist !== undefined
          ? input.inWatchlist
          : input.status === "dropped" || input.status === "completed"
            ? false
            : undefined;
      const rows = await tx
        .update(userMedia)
        .set({
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(resolvedInWatchlist !== undefined ? { inWatchlist: resolvedInWatchlist } : {}),
          ...(input.rating !== undefined
            ? { rating: input.rating !== null ? input.rating.toFixed(1) : null }
            : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(userMedia.id, entryId), eq(userMedia.userId, auth.user.id)))
        .returning();
      const updatedRow = rows[0] ?? null;
      if (updatedRow && input.status === "completed") {
        await markUnwatchedRegularEpisodesCompleted(tx, auth.user.id, updatedRow.mediaItemId);
      }
      return updatedRow;
    });

    if (!updated) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            messageCode: "LIBRARY_ENTRY_NOT_FOUND",
            message: "Library entry not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.json(toLibraryEntryDto(updated), 200);
  });

  const deleteLibraryEntryRoute = createRoute({
    method: "delete",
    path: "/api/v1/library/{entryId}",
    tags: ["Library"],
    summary: "Delete a personal library entry owned by the authenticated user",
    request: {
      params: z.object({ entryId: z.string().uuid() }),
    },
    responses: {
      204: { description: "Library entry deleted" },
      404: {
        description: "Library entry not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(deleteLibraryEntryRoute, async (c) => {
    const auth = getAuthContext(c);
    const { entryId } = c.req.valid("param");

    const deleted = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const rows = await tx
        .delete(userMedia)
        .where(and(eq(userMedia.id, entryId), eq(userMedia.userId, auth.user.id)))
        .returning({ id: userMedia.id });
      return rows.length > 0;
    });

    if (!deleted) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            messageCode: "LIBRARY_ENTRY_NOT_FOUND",
            message: "Library entry not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.body(null, 204);
  });
}
