import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  collectionItems,
  collections,
  mediaActivity,
  mediaExternalIds,
  mediaItems,
  type OryvenDatabase,
  reviews,
  tvEpisodes,
  userGoals,
  userMedia,
  userPlaybackProgress,
  userTvIgnores,
  withUserContext,
} from "@oryven/database";
import { apiErrorSchema, portableExportResponseSchema } from "@oryven/shared";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext } from "../authorization/middleware.ts";

export function normalizeRestoreCollectionVisibility(
  visibility: string,
): "private" | "friends" | "followers" | "community" {
  switch (visibility) {
    case "friends":
    case "followers":
    case "community":
      return visibility;
    case "shared":
    case "collaborative":
      return "friends";
    default:
      return "private";
  }
}

const externalIdRefSchema = z.object({
  provider: z.string(),
  namespace: z.string(),
  externalId: z.string(),
});

export const restoreBackupSchema = z.object({
  dryRun: z.boolean().optional().default(false),
  backup: z.object({
    schemaVersion: z.literal("1.0"),
    library: z
      .array(
        z.object({
          mediaType: z.string(),
          title: z.string(),
          externalIds: z.array(externalIdRefSchema).optional().default([]),
          status: z
            .enum(["planned", "in_progress", "completed", "paused", "dropped"])
            .optional()
            .default("planned"),
          inWatchlist: z.boolean().optional().default(false),
          rating: z.number().min(0).max(10).nullable().optional(),
          notes: z.string().nullable().optional(),
        }),
      )
      .optional()
      .default([]),
    activity: z
      .array(
        z.object({
          mediaType: z.string().optional(),
          title: z.string().optional(),
          externalIds: z.array(externalIdRefSchema).optional().default([]),
          episode: z
            .object({
              seasonNumber: z.number().int().nonnegative(),
              episodeNumber: z.number().int().positive(),
              name: z.string().optional(),
            })
            .nullable()
            .optional(),
          watchedAt: z.string().nullable().optional(),
          watchedTimeKnown: z.boolean().optional(),
          isRewatch: z.boolean().optional().default(false),
          source: z.string().nullable().optional(),
          notes: z.string().nullable().optional(),
          idempotencyKey: z.string().nullable().optional(),
        }),
      )
      .optional()
      .default([]),
    collections: z
      .array(
        z.object({
          name: z.string().min(1).max(128),
          description: z.string().nullable().optional(),
          visibility: z
            .enum(["private", "friends", "followers", "community", "shared", "collaborative"])
            .optional()
            .default("private"),
          items: z
            .array(
              z.object({
                position: z.number().int().nonnegative().optional().default(0),
                notes: z.string().nullable().optional(),
                externalIds: z.array(externalIdRefSchema).optional().default([]),
              }),
            )
            .optional()
            .default([]),
        }),
      )
      .optional()
      .default([]),
    goals: z
      .array(
        z.object({
          title: z.string().min(1).max(128),
          metric: z.enum(["movies_watched", "episodes_watched", "hours_watched"]),
          period: z.enum(["monthly", "yearly"]),
          targetValue: z.number().int().positive(),
          periodYear: z.number().int().min(2000).max(2100),
          periodMonth: z.number().int().min(1).max(12).nullable().optional(),
        }),
      )
      .optional()
      .default([]),
    tvIgnores: z
      .array(
        z.object({
          externalIds: z.array(externalIdRefSchema).optional().default([]),
          seasonNumber: z.number().int().nonnegative(),
          episodeNumber: z.number().int().positive().nullable().optional(),
        }),
      )
      .optional()
      .default([]),
    playbackProgress: z
      .array(
        z.object({
          externalIds: z.array(externalIdRefSchema).optional().default([]),
          episode: z
            .object({
              seasonNumber: z.number().int().nonnegative(),
              episodeNumber: z.number().int().positive(),
            })
            .nullable()
            .optional(),
          positionSeconds: z.number().int().nonnegative(),
          durationSeconds: z.number().int().positive().nullable().optional(),
          progressPercent: z.number().int().min(0).max(100),
        }),
      )
      .optional()
      .default([]),
    reviews: z
      .array(
        z.object({
          mediaType: z.string().optional(),
          title: z.string().optional(),
          externalIds: z.array(externalIdRefSchema).optional().default([]),
          rating: z.number().min(0).max(10).nullable().optional(),
          body: z.string().nullable().optional(),
          containsSpoilers: z.boolean().optional().default(false),
          visibility: z
            .enum(["private", "friends", "followers", "community"])
            .optional()
            .default("community"),
        }),
      )
      .optional()
      .default([]),
  }),
});

export interface ExportRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
}

/**
 * Portable user-owned personal data export (PRD §9.2).
 * Exports strictly the authenticated user's personal records, referencing global catalog items
 * through canonical external identifiers (TMDB/IMDB/etc.) without duplicating shared metadata blobs.
 */
export function registerExportRoutes(app: OpenAPIHono<AppEnv>, deps: ExportRoutesDeps): void {
  app.use("/api/v1/export", deps.requireAuth);
  app.use("/api/v1/export/*", deps.requireAuth);

  const exportRoute = createRoute({
    method: "get",
    path: "/api/v1/export",
    tags: ["Export"],
    summary: "Export authenticated user's personal library, watch history, collections, and goals",
    request: {
      query: z.object({
        download: z.enum(["1", "true"]).optional(),
      }),
    },
    responses: {
      200: {
        description: "Portable JSON export of personal user data",
        content: { "application/json": { schema: portableExportResponseSchema } },
      },
      401: {
        description: "Authentication required",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(exportRoute, async (c) => {
    const auth = getAuthContext(c);
    const { download } = c.req.valid("query");

    const payload = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [
        libraryRows,
        activityRows,
        collectionRows,
        collectionItemRows,
        goalRows,
        tvIgnoreRows,
        playbackRows,
        reviewRows,
      ] = await Promise.all([
        tx
          .select({
            entry: userMedia,
            media: {
              id: mediaItems.id,
              mediaType: mediaItems.mediaType,
              title: mediaItems.title,
              releaseDate: mediaItems.releaseDate,
            },
          })
          .from(userMedia)
          .innerJoin(mediaItems, eq(userMedia.mediaItemId, mediaItems.id))
          .where(eq(userMedia.userId, auth.user.id))
          .orderBy(desc(userMedia.updatedAt)),
        tx
          .select({
            activity: mediaActivity,
            media: {
              id: mediaItems.id,
              mediaType: mediaItems.mediaType,
              title: mediaItems.title,
            },
            episode: {
              seasonNumber: tvEpisodes.seasonNumber,
              episodeNumber: tvEpisodes.episodeNumber,
              name: tvEpisodes.name,
            },
          })
          .from(mediaActivity)
          .innerJoin(mediaItems, eq(mediaActivity.mediaItemId, mediaItems.id))
          .leftJoin(tvEpisodes, eq(mediaActivity.tvEpisodeId, tvEpisodes.id))
          .where(eq(mediaActivity.userId, auth.user.id))
          .orderBy(desc(mediaActivity.watchedAt)),
        tx
          .select()
          .from(collections)
          .where(eq(collections.userId, auth.user.id))
          .orderBy(asc(collections.createdAt)),
        tx
          .select({
            item: collectionItems,
            media: {
              id: mediaItems.id,
              mediaType: mediaItems.mediaType,
              title: mediaItems.title,
            },
          })
          .from(collectionItems)
          .innerJoin(mediaItems, eq(collectionItems.mediaItemId, mediaItems.id))
          .where(eq(collectionItems.userId, auth.user.id))
          .orderBy(asc(collectionItems.position)),
        tx
          .select()
          .from(userGoals)
          .where(eq(userGoals.userId, auth.user.id))
          .orderBy(desc(userGoals.periodYear)),
        tx
          .select({
            ignore: userTvIgnores,
            media: {
              id: mediaItems.id,
              mediaType: mediaItems.mediaType,
              title: mediaItems.title,
            },
            episodeNumber: tvEpisodes.episodeNumber,
          })
          .from(userTvIgnores)
          .innerJoin(mediaItems, eq(userTvIgnores.mediaItemId, mediaItems.id))
          .leftJoin(tvEpisodes, eq(userTvIgnores.tvEpisodeId, tvEpisodes.id))
          .where(eq(userTvIgnores.userId, auth.user.id)),
        tx
          .select({
            progress: userPlaybackProgress,
            media: {
              id: mediaItems.id,
              mediaType: mediaItems.mediaType,
              title: mediaItems.title,
            },
            episode: {
              seasonNumber: tvEpisodes.seasonNumber,
              episodeNumber: tvEpisodes.episodeNumber,
            },
          })
          .from(userPlaybackProgress)
          .innerJoin(mediaItems, eq(userPlaybackProgress.mediaItemId, mediaItems.id))
          .leftJoin(tvEpisodes, eq(userPlaybackProgress.tvEpisodeId, tvEpisodes.id))
          .where(eq(userPlaybackProgress.userId, auth.user.id)),
        tx
          .select({
            review: reviews,
            media: {
              id: mediaItems.id,
              mediaType: mediaItems.mediaType,
              title: mediaItems.title,
            },
          })
          .from(reviews)
          .innerJoin(mediaItems, eq(reviews.mediaItemId, mediaItems.id))
          .where(eq(reviews.userId, auth.user.id))
          .orderBy(desc(reviews.updatedAt)),
      ]);

      const referencedMediaIds = Array.from(
        new Set([
          ...libraryRows.map((r) => r.media.id),
          ...activityRows.map((r) => r.media.id),
          ...collectionItemRows.map((r) => r.media.id),
          ...tvIgnoreRows.map((r) => r.media.id),
          ...playbackRows.map((r) => r.media.id),
          ...reviewRows.map((r) => r.media.id),
        ]),
      );

      const extIdMap = new Map<
        string,
        Array<{ provider: string; namespace: string; externalId: string }>
      >();
      if (referencedMediaIds.length > 0) {
        const extRows = await tx
          .select({
            mediaItemId: mediaExternalIds.mediaItemId,
            provider: mediaExternalIds.provider,
            namespace: mediaExternalIds.namespace,
            externalId: mediaExternalIds.externalId,
          })
          .from(mediaExternalIds)
          .where(inArray(mediaExternalIds.mediaItemId, referencedMediaIds));

        for (const ext of extRows) {
          const list = extIdMap.get(ext.mediaItemId) ?? [];
          list.push({
            provider: ext.provider,
            namespace: ext.namespace,
            externalId: ext.externalId,
          });
          extIdMap.set(ext.mediaItemId, list);
        }
      }

      const itemsByCollection = new Map<string, typeof collectionItemRows>();
      for (const row of collectionItemRows) {
        const list = itemsByCollection.get(row.item.collectionId) ?? [];
        list.push(row);
        itemsByCollection.set(row.item.collectionId, list);
      }

      return {
        schemaVersion: "1.0" as const,
        exportedAt: new Date().toISOString(),
        user: {
          id: auth.user.id,
          username: auth.user.username,
          displayName: auth.user.displayName,
        },
        library: libraryRows.map((r) => ({
          mediaType: r.media.mediaType,
          title: r.media.title,
          releaseDate: r.media.releaseDate,
          externalIds: extIdMap.get(r.media.id) ?? [],
          status: r.entry.status,
          inWatchlist: r.entry.inWatchlist,
          rating: r.entry.rating !== null ? Number(r.entry.rating) : null,
          notes: r.entry.notes,
          createdAt: r.entry.createdAt.toISOString(),
          updatedAt: r.entry.updatedAt.toISOString(),
        })),
        activity: activityRows.map((r) => ({
          mediaType: r.media.mediaType,
          title: r.media.title,
          externalIds: extIdMap.get(r.media.id) ?? [],
          episode:
            r.activity.tvEpisodeId && r.episode?.name
              ? {
                  seasonNumber: r.episode.seasonNumber,
                  episodeNumber: r.episode.episodeNumber,
                  name: r.episode.name,
                }
              : null,
          watchedAt: r.activity.watchedAt ? r.activity.watchedAt.toISOString() : null,
          watchedTimeKnown: r.activity.watchedTimeKnown ?? true,
          isRewatch: r.activity.isRewatch,
          source: r.activity.source ?? null,
          notes: r.activity.notes,
          idempotencyKey: r.activity.idempotencyKey,
        })),
        collections: collectionRows.map((coll) => ({
          name: coll.name,
          description: coll.description,
          visibility: coll.visibility,
          items: (itemsByCollection.get(coll.id) ?? []).map((ci) => ({
            position: ci.item.position,
            mediaType: ci.media.mediaType,
            title: ci.media.title,
            notes: ci.item.notes,
            externalIds: extIdMap.get(ci.media.id) ?? [],
          })),
        })),
        goals: goalRows.map((g) => ({
          title: g.title,
          metric:
            g.metric === "episodes_watched" || g.metric === "hours_watched"
              ? (g.metric as "episodes_watched" | "hours_watched")
              : ("movies_watched" as const),
          period: g.period === "monthly" ? ("monthly" as const) : ("yearly" as const),
          targetValue: g.targetValue,
          periodYear: g.periodYear,
          periodMonth: g.periodMonth,
        })),
        tvIgnores: tvIgnoreRows.map((r) => ({
          mediaType: r.media.mediaType,
          title: r.media.title,
          externalIds: extIdMap.get(r.media.id) ?? [],
          seasonNumber: r.ignore.seasonNumber,
          episodeNumber: r.ignore.tvEpisodeId ? (r.episodeNumber ?? null) : null,
        })),
        playbackProgress: playbackRows.map((r) => ({
          mediaType: r.media.mediaType,
          title: r.media.title,
          externalIds: extIdMap.get(r.media.id) ?? [],
          episode:
            r.progress.tvEpisodeId &&
            r.episode?.seasonNumber !== null &&
            r.episode?.seasonNumber !== undefined &&
            r.episode?.episodeNumber !== null &&
            r.episode?.episodeNumber !== undefined
              ? {
                  seasonNumber: r.episode.seasonNumber,
                  episodeNumber: r.episode.episodeNumber,
                }
              : null,
          positionSeconds: r.progress.positionSeconds,
          durationSeconds: r.progress.durationSeconds ?? null,
          progressPercent: r.progress.progressPercent,
        })),
        reviews: reviewRows.map((r) => ({
          mediaType: r.media.mediaType,
          title: r.media.title,
          externalIds: extIdMap.get(r.media.id) ?? [],
          rating: r.review.rating !== null ? Number(r.review.rating) : null,
          body: r.review.body,
          containsSpoilers: r.review.containsSpoilers,
          visibility: normalizeRestoreCollectionVisibility(r.review.visibility),
          createdAt: r.review.createdAt.toISOString(),
          updatedAt: r.review.updatedAt.toISOString(),
        })),
      };
    });

    if (download) {
      c.header(
        "Content-Disposition",
        `attachment; filename="oryven-export-${auth.user.username}.json"`,
      );
    }

    return c.json(payload, 200);
  });

  // ── Portable Account Backup Restore (#11) ──────────────────────────────────
  app.post("/api/v1/export/restore", async (c) => {
    const auth = getAuthContext(c);
    const raw = await c.req.json().catch(() => ({}));
    const parsed = restoreBackupSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "Invalid Oryven portable backup JSON (expected schemaVersion 1.0)",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const { dryRun, backup } = parsed.data;

    const summary = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const resolveMediaId = async (
        extIds: Array<{ provider: string; namespace: string; externalId: string }>,
      ): Promise<string | null> => {
        for (const ext of extIds) {
          const [match] = await tx
            .select({ mediaItemId: mediaExternalIds.mediaItemId })
            .from(mediaExternalIds)
            .where(
              and(
                eq(mediaExternalIds.provider, ext.provider),
                eq(mediaExternalIds.namespace, ext.namespace),
                eq(mediaExternalIds.externalId, ext.externalId),
              ),
            )
            .limit(1);
          if (match) return match.mediaItemId;
        }
        return null;
      };

      const resolveEpisodeId = async (
        mediaItemId: string,
        seasonNumber: number,
        episodeNumber: number,
      ): Promise<string | null> => {
        const [ep] = await tx
          .select({ id: tvEpisodes.id })
          .from(tvEpisodes)
          .where(
            and(
              eq(tvEpisodes.mediaItemId, mediaItemId),
              eq(tvEpisodes.seasonNumber, seasonNumber),
              eq(tvEpisodes.episodeNumber, episodeNumber),
            ),
          )
          .limit(1);
        return ep?.id ?? null;
      };

      let libraryMatched = 0;
      let libraryUnmatched = 0;
      let activityRestored = 0;
      let activityUnmatched = 0;
      let collectionsRestored = 0;
      let goalsRestored = 0;
      let tvIgnoresRestored = 0;
      let playbackProgressRestored = 0;
      let reviewsRestored = 0;
      let reviewsUnmatched = 0;

      for (const entry of backup.library) {
        const mediaItemId = await resolveMediaId(entry.externalIds);
        if (!mediaItemId) {
          libraryUnmatched += 1;
          continue;
        }
        libraryMatched += 1;
        if (!dryRun) {
          await tx
            .insert(userMedia)
            .values({
              userId: auth.user.id,
              mediaItemId,
              status: entry.status,
              inWatchlist: entry.inWatchlist,
              rating:
                entry.rating !== null && entry.rating !== undefined ? String(entry.rating) : null,
              notes: entry.notes ?? null,
            })
            .onConflictDoNothing({
              target: [userMedia.userId, userMedia.mediaItemId],
            });
        }
      }

      for (const act of backup.activity) {
        const mediaItemId = await resolveMediaId(act.externalIds);
        if (!mediaItemId) {
          activityUnmatched += 1;
          continue;
        }
        let tvEpisodeId: string | null = null;
        if (act.episode) {
          tvEpisodeId = await resolveEpisodeId(
            mediaItemId,
            act.episode.seasonNumber,
            act.episode.episodeNumber,
          );
          if (!tvEpisodeId) {
            activityUnmatched += 1;
            continue;
          }
        }
        const watchedAt =
          act.watchedAt !== undefined && act.watchedAt !== null ? new Date(act.watchedAt) : null;
        if (watchedAt && Number.isNaN(watchedAt.getTime())) {
          activityUnmatched += 1;
          continue;
        }
        activityRestored += 1;
        if (!dryRun) {
          if (act.idempotencyKey) {
            await tx
              .insert(mediaActivity)
              .values({
                userId: auth.user.id,
                mediaItemId,
                tvEpisodeId,
                watchedAt,
                watchedTimeKnown: watchedAt === null ? false : (act.watchedTimeKnown ?? true),
                isRewatch: act.isRewatch,
                source: act.source ?? null,
                notes: act.notes ?? null,
                idempotencyKey: act.idempotencyKey,
              })
              .onConflictDoNothing({
                target: [mediaActivity.userId, mediaActivity.idempotencyKey],
              });
          } else {
            const existingFilter = and(
              eq(mediaActivity.userId, auth.user.id),
              eq(mediaActivity.mediaItemId, mediaItemId),
              tvEpisodeId
                ? eq(mediaActivity.tvEpisodeId, tvEpisodeId)
                : isNull(mediaActivity.tvEpisodeId),
              watchedAt ? eq(mediaActivity.watchedAt, watchedAt) : isNull(mediaActivity.watchedAt),
            );
            const [existing] = await tx
              .select({ id: mediaActivity.id })
              .from(mediaActivity)
              .where(existingFilter)
              .limit(1);
            if (!existing) {
              await tx.insert(mediaActivity).values({
                userId: auth.user.id,
                mediaItemId,
                tvEpisodeId,
                watchedAt,
                watchedTimeKnown: watchedAt === null ? false : (act.watchedTimeKnown ?? true),
                isRewatch: act.isRewatch,
                source: act.source ?? null,
                notes: act.notes ?? null,
                idempotencyKey: null,
              });
            }
          }
        }
      }

      for (const coll of backup.collections) {
        collectionsRestored += 1;
        if (!dryRun) {
          const [existingColl] = await tx
            .select({ id: collections.id })
            .from(collections)
            .where(and(eq(collections.userId, auth.user.id), eq(collections.name, coll.name)))
            .limit(1);

          let collectionId = existingColl?.id;
          if (!collectionId) {
            const [createdColl] = await tx
              .insert(collections)
              .values({
                userId: auth.user.id,
                name: coll.name,
                description: coll.description ?? null,
                visibility: normalizeRestoreCollectionVisibility(coll.visibility),
              })
              .returning({ id: collections.id });
            collectionId = createdColl?.id;
          }

          if (collectionId) {
            for (const item of coll.items) {
              const mediaItemId = await resolveMediaId(item.externalIds);
              if (!mediaItemId) continue;
              const [existingItem] = await tx
                .select({ id: collectionItems.id })
                .from(collectionItems)
                .where(
                  and(
                    eq(collectionItems.collectionId, collectionId),
                    eq(collectionItems.mediaItemId, mediaItemId),
                  ),
                )
                .limit(1);
              if (!existingItem) {
                await tx.insert(collectionItems).values({
                  userId: auth.user.id,
                  collectionId,
                  mediaItemId,
                  position: item.position,
                  notes: item.notes ?? null,
                });
              }
            }
          }
        }
      }

      for (const goal of backup.goals) {
        goalsRestored += 1;
        if (!dryRun) {
          const [existingGoal] = await tx
            .select({ id: userGoals.id })
            .from(userGoals)
            .where(
              and(
                eq(userGoals.userId, auth.user.id),
                eq(userGoals.title, goal.title),
                eq(userGoals.periodYear, goal.periodYear),
              ),
            )
            .limit(1);
          if (!existingGoal) {
            await tx.insert(userGoals).values({
              userId: auth.user.id,
              title: goal.title,
              metric: goal.metric,
              period: goal.period,
              targetValue: goal.targetValue,
              periodYear: goal.periodYear,
              periodMonth: goal.periodMonth ?? null,
            });
          }
        }
      }

      for (const ig of backup.tvIgnores) {
        const mediaItemId = await resolveMediaId(ig.externalIds);
        if (!mediaItemId) continue;
        let tvEpisodeId: string | null = null;
        if (ig.episodeNumber !== null && ig.episodeNumber !== undefined) {
          tvEpisodeId = await resolveEpisodeId(mediaItemId, ig.seasonNumber, ig.episodeNumber);
          if (!tvEpisodeId) continue;
        }
        tvIgnoresRestored += 1;
        if (!dryRun) {
          const [existing] = await tx
            .select({ id: userTvIgnores.id })
            .from(userTvIgnores)
            .where(
              and(
                eq(userTvIgnores.userId, auth.user.id),
                eq(userTvIgnores.mediaItemId, mediaItemId),
                eq(userTvIgnores.seasonNumber, ig.seasonNumber),
                tvEpisodeId
                  ? eq(userTvIgnores.tvEpisodeId, tvEpisodeId)
                  : isNull(userTvIgnores.tvEpisodeId),
              ),
            )
            .limit(1);
          if (!existing) {
            await tx.insert(userTvIgnores).values({
              userId: auth.user.id,
              mediaItemId,
              seasonNumber: ig.seasonNumber,
              tvEpisodeId,
            });
          }
        }
      }

      for (const prog of backup.playbackProgress) {
        const mediaItemId = await resolveMediaId(prog.externalIds);
        if (!mediaItemId) continue;
        let tvEpisodeId: string | null = null;
        if (prog.episode) {
          tvEpisodeId = await resolveEpisodeId(
            mediaItemId,
            prog.episode.seasonNumber,
            prog.episode.episodeNumber,
          );
          if (!tvEpisodeId) continue;
        }
        playbackProgressRestored += 1;
        if (!dryRun) {
          const [existing] = await tx
            .select({ id: userPlaybackProgress.id })
            .from(userPlaybackProgress)
            .where(
              and(
                eq(userPlaybackProgress.userId, auth.user.id),
                eq(userPlaybackProgress.mediaItemId, mediaItemId),
                tvEpisodeId
                  ? eq(userPlaybackProgress.tvEpisodeId, tvEpisodeId)
                  : isNull(userPlaybackProgress.tvEpisodeId),
              ),
            )
            .limit(1);
          if (!existing) {
            await tx.insert(userPlaybackProgress).values({
              userId: auth.user.id,
              mediaItemId,
              tvEpisodeId,
              positionSeconds: prog.positionSeconds,
              durationSeconds: prog.durationSeconds ?? null,
              progressPercent: prog.progressPercent,
            });
          }
        }
      }

      for (const rev of backup.reviews) {
        const mediaItemId = await resolveMediaId(rev.externalIds);
        if (!mediaItemId) {
          reviewsUnmatched += 1;
          continue;
        }
        reviewsRestored += 1;
        if (!dryRun) {
          await tx
            .insert(reviews)
            .values({
              userId: auth.user.id,
              mediaItemId,
              rating: rev.rating !== null && rev.rating !== undefined ? String(rev.rating) : null,
              body: rev.body ?? null,
              containsSpoilers: rev.containsSpoilers,
              visibility: normalizeRestoreCollectionVisibility(rev.visibility),
            })
            .onConflictDoNothing({
              target: [reviews.userId, reviews.mediaItemId],
            });
        }
      }

      return {
        dryRun,
        libraryRestored: libraryMatched,
        libraryUnmatched,
        activityRestored,
        activityUnmatched,
        collectionsRestored,
        goalsRestored,
        tvIgnoresRestored,
        playbackProgressRestored,
        reviewsRestored,
        reviewsUnmatched,
      };
    });

    return c.json(summary, 200);
  });
}
